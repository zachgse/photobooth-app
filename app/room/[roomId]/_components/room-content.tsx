"use client";

import React from "react";
import Image from "next/image";
import Webcam from "react-webcam";
import { useRTC, type PeerStatus } from "@/context/RTCContext";
import { Timer } from "../../../../components/timer";
import { generatePhotoboothStrip, readStoredStripDesign } from "../../../../components/photobooth-strip";
import { captureScreenshot } from "@/helper/utils";
import { deleteField, doc, onSnapshot, runTransaction, serverTimestamp, Timestamp, updateDoc } from "firebase/firestore";
import { useServerClock } from "@/helper/useServerClock";
import { onValue, ref } from "firebase/database";
import { db, rtdb } from "@/lib/firebase";
import { useCaptureSync } from "@/helper/useCaptureSync";
import clsx from "clsx";
import { LiaUndoAltSolid } from "react-icons/lia";
import { FaCamera,FaMicrophone, FaMicrophoneSlash } from "react-icons/fa";
import { customToast, TOAST_IDS } from "@/components/toast";
import GeneratedPhoto from "./generated-photo";
import { useRoomSeat } from "@/helper/useRoomSeat";
import { StripDesignPicker } from "@/components/strip-design-picker";

interface RoomContentProps {
    roomId: string;
}

export interface CapturedPair {
    localPic: string;
    remotePic: string;
    captureId?: string;
}

interface ClockSync {
    host: boolean;
    guest: boolean;
}

const PHOTO_TIME = 3000;
const FLASH_TIME = 600;
const CONFIRM_TIMEOUT = 5000;
const CAPTURE_PRUNE_AGE = 10 * 60 * 1000;

const SESSION_TTL = 24 * 60 * 60 * 1000;

const subscribe = () => () => {};

const isSessionExpired = (roomId: string) => {
    const stored = sessionStorage.getItem(`photobooth-saved-at-${roomId}`);

    if (stored === null) return false;

    const savedAt = Number(stored);

    return !Number.isFinite(savedAt) || savedAt < Date.now() - SESSION_TTL;
};

export default function RoomContent({ roomId }: RoomContentProps) {
    const roomRef = React.useMemo(() => doc(db, "rooms", roomId), [roomId]);
    const context = useRTC();

    const webcamRef = React.useRef<Webcam | null>(null);
    const videoRef = React.useRef<HTMLVideoElement>(null);

    const [isMuted,setIsMuted] = React.useState<boolean>(false);
    const [time, setTime] = React.useState<number | null>(null);
    const [loading, setLoading] = React.useState(false);
    const [flash, setFlash] = React.useState(false);
    const flashTimeout = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const [images, setImages] = React.useState<CapturedPair[]>(() => {
        if (typeof window === "undefined") return [];

        try {
            const stored = sessionStorage.getItem(`photobooth-photos-${roomId}`);
            const parsed = stored && !isSessionExpired(roomId) ? JSON.parse(stored) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (error) {
            console.error("PHOTOS RESTORE ERROR", error);
            return [];
        }
    });
    const [stripConfirmed, setStripConfirmed] = React.useState<boolean>(images.length > 0);
    const [generatedStrip, setGeneratedStrip] = React.useState<string | null>(null);
    const [clockSync, setClockSync] = React.useState<ClockSync | null>(null);
    const [otherSeated, setOtherSeated] = React.useState<boolean>(false);

    const [localStream, setLocalStream] = React.useState<MediaStream | null>(null);
    const previousPeerStatus = React.useRef<PeerStatus>("waiting");
    const okCaptureIds = React.useRef<Set<string>>(new Set());
    const failedCaptureIds = React.useRef<Set<string>>(new Set());
    const pendingCaptures = React.useRef<Map<string, { pair: CapturedPair, timeout: ReturnType<typeof setTimeout>, since: number }>>(new Map());

    const isHydrated = React.useSyncExternalStore(subscribe, () => true, () => false);
    const visibleImages = isHydrated ? images : [];

    const role = useRoomSeat(roomId);
    const peerStatus = context?.peerStatus ?? "waiting";
    const start = context?.start;
    const stop = context?.stop;
    const setRole = context?.setRole;
    const setLocalMuted = context?.setLocalMuted;

    const { isSynced, getServerTime } = useServerClock();

    const canCapture =
        isSynced &&
        peerStatus === "connected" &&
        clockSync?.host === true &&
        clockSync?.guest === true;

    const toggleMute = () => {
        const audioTrack = webcamRef.current?.stream?.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !audioTrack.enabled;
            setIsMuted(!audioTrack.enabled);
        }
    };

    const handleUserMedia = (stream: MediaStream) => {
        setLocalStream(stream);
    };

    const handleCapture = async () => {
        if (!canCapture || loading) return;

        const serverNow = getServerTime();

        if (serverNow === null) return;

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(roomRef);
            const captures = snapshot.data()?.captures ?? {};
            const cutoff = serverNow - CAPTURE_PRUNE_AGE;
            const stale: Record<string, ReturnType<typeof deleteField>> = {};

            Object.entries(captures).forEach(([id, entry]) => {
                const value = entry as { updatedAt?: unknown; result?: unknown } | undefined;
                const updatedAt = value?.updatedAt;

                const decided = value?.result === "ok" || value?.result === "retaken";
                const limit = decided ? serverNow - SESSION_TTL : cutoff;

                if (!(updatedAt instanceof Timestamp) || updatedAt.toMillis() < limit) {
                    stale[`captures.${id}`] = deleteField();
                }
            });

            transaction.update(roomRef, {
                captureEvent: {
                    id: crypto.randomUUID(),
                    captureAt: serverNow + PHOTO_TIME
                },
                ...stale
            });
        });
    };

    const persistPending = React.useCallback(() => {
        try {
            const pairs = Array.from(pendingCaptures.current.values()).map((entry) => entry.pair);
            sessionStorage.setItem(`photobooth-pending-${roomId}`, JSON.stringify(pairs));
            sessionStorage.setItem(`photobooth-saved-at-${roomId}`, String(Date.now()));
        } catch (error) {
            console.error("PENDING SAVE ERROR", error);
        }
    }, [roomId]);

    const reportSuccess = React.useCallback(async (captureId: string) => {
        if (!role) return;

        const otherRole = role === "host" ? "guest" : "host";
        const captureRef = doc(db, "rooms", roomId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(captureRef);
            const entry = snapshot.data()?.captures?.[captureId];

            if (entry?.result) return;

            transaction.update(captureRef, {
                [`captures.${captureId}.${role}`]: true,
                ...(entry?.[otherRole] ? { [`captures.${captureId}.result`]: "ok" } : {}),
                [`captures.${captureId}.updatedAt`]: serverTimestamp()
            });
        });
    }, [roomId, role]);

    const reportFailure = React.useCallback(async (captureId: string) => {
        const captureRef = doc(db, "rooms", roomId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(captureRef);

            if (snapshot.data()?.captures?.[captureId]?.result) return;

            transaction.update(captureRef, {
                [`captures.${captureId}.result`]: "failed",
                [`captures.${captureId}.updatedAt`]: serverTimestamp()
            });
        });
    }, [roomId]);

    const retakeCapture = React.useCallback(async (captureId: string) => {
        const captureRef = doc(db, "rooms", roomId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(captureRef);
            const entry = snapshot.data()?.captures?.[captureId];

            if (!entry) {
                transaction.update(captureRef, {
                    [`captures.${captureId}`]: { result: "retaken", updatedAt: serverTimestamp() }
                });
                return;
            }

            if (entry.result !== "ok") return;

            transaction.update(captureRef, {
                [`captures.${captureId}.result`]: "retaken",
                [`captures.${captureId}.seen`]: deleteField(),
                [`captures.${captureId}.updatedAt`]: serverTimestamp()
            });
        });
    }, [roomId]);

    const acknowledgeResult = React.useCallback(async (captureId: string, result: "ok" | "failed" | "retaken") => {
        if (!role) return;

        const otherRole = role === "host" ? "guest" : "host";
        const captureRef = doc(db, "rooms", roomId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(captureRef);
            const entry = snapshot.data()?.captures?.[captureId];

            if (!entry || entry.result !== result) return;

            if (entry.seen?.[otherRole]) {
                transaction.update(captureRef, {
                    [`captures.${captureId}`]: deleteField()
                });
                return;
            }

            transaction.update(captureRef, {
                [`captures.${captureId}.seen.${role}`]: true,
                [`captures.${captureId}.updatedAt`]: serverTimestamp()
            });
        });
    }, [roomId, role]);

    const addPending = React.useCallback((captureId: string, pair: CapturedPair) => {
        const arm = () => setTimeout(async () => {
            const current = pendingCaptures.current.get(captureId);

            if (!current) return;

            if (Date.now() - current.since >= SESSION_TTL) {
                clearTimeout(current.timeout);
                pendingCaptures.current.delete(captureId);
                persistPending();
                return;
            }

            try {
                await reportFailure(captureId);
            } catch (error) {
                console.error("CAPTURE FAIL WRITE ERROR", error);

                const entry = pendingCaptures.current.get(captureId);

                if (entry) {
                    clearTimeout(entry.timeout);
                    entry.timeout = arm();
                }
            }
        }, CONFIRM_TIMEOUT);

        const existing = pendingCaptures.current.get(captureId);

        if (existing) {
            clearTimeout(existing.timeout);
        }

        pendingCaptures.current.set(captureId, { pair, timeout: arm(), since: existing?.since ?? Date.now() });
        persistPending();
    }, [reportFailure, persistPending]);

    const capturePhoto = React.useCallback(async (captureId: string) => {
        const video = videoRef.current;
        const screenshot = webcamRef.current?.getScreenshot();
        const localPic = screenshot && screenshot.startsWith("data:image/") ? screenshot : undefined;
        const remotePic = captureScreenshot(video);

        if (!localPic || !remotePic) {
            if (failedCaptureIds.current.has(captureId) || okCaptureIds.current.has(captureId)) return;

            try {
                await reportFailure(captureId);
            } catch (error) {
                console.error("CAPTURE FAIL WRITE ERROR", error);
            }
            return;
        }

        if (failedCaptureIds.current.has(captureId)) return;

        if (!role) return;

        if (flashTimeout.current) clearTimeout(flashTimeout.current);
        setFlash(true);
        flashTimeout.current = setTimeout(() => setFlash(false), FLASH_TIME);

        const pair: CapturedPair = {
            localPic,
            remotePic,
            captureId
        };

        if (okCaptureIds.current.has(captureId)) {
            setImages((prev) => [...prev, pair]);
            return;
        }

        addPending(captureId, pair);

        try {
            await reportSuccess(captureId);
        } catch (error) {
            console.error("CAPTURE CONFIRM WRITE ERROR", error);
        }
    }, [role, addPending, reportSuccess, reportFailure]);

    const applyCaptureResult = React.useCallback((captureId: string, result: "ok" | "failed" | "retaken", initial: boolean) => {
        const pending = pendingCaptures.current.get(captureId);

        if (pending) {
            clearTimeout(pending.timeout);
            pendingCaptures.current.delete(captureId);
            persistPending();
        }

        acknowledgeResult(captureId, result).catch((error) => {
            console.error("CAPTURE ACK WRITE ERROR", error);
        });

        if (result === "ok") {
            okCaptureIds.current.add(captureId);

            if (pending) {
                setImages((prev) => [...prev, pending.pair]);
            }

            return;
        }

        failedCaptureIds.current.add(captureId);
        okCaptureIds.current.delete(captureId);

        setImages((prev) => prev.filter((image) => image.captureId !== captureId));

        if (result === "retaken") {
            if (!initial) {
                customToast.success("Retake previous photo",{
                    toastId:TOAST_IDS.RETAKE,
                    autoClose:2000
                });
            }

            return;
        }

        if (!initial || pending) {
            customToast.error("Capture failed, please try again", {
                toastId: TOAST_IDS.CAPTURE,
                autoClose: 3000
            });
        }
    }, [persistPending, acknowledgeResult]);

    const handleRetake = async () => {
        if (!role || images.length < 1 || loading) return;

        const captureId = images[images.length - 1]?.captureId;

        if (!captureId) {
            setImages((prev) => prev.slice(0, -1));
            return;
        }

        try {
            await retakeCapture(captureId);
        } catch (error) {
            console.error("RETAKE WRITE ERROR", error);
            customToast.error("Could not retake, please try again", {
                toastId: TOAST_IDS.RETAKE,
                autoClose: 3000
            });
            return;
        }

        setImages((prev) => prev.filter((image) => image.captureId !== captureId));
    };

    React.useEffect(() => {
        if (!role) return;

        customToast.success("You have joined the session", {
            toastId: TOAST_IDS.JOIN,
            autoClose: 3000,
        });

        return () => {
            customToast.dismiss(TOAST_IDS.JOIN);
        };
    }, [role]);

    React.useEffect(() => {
        setLocalMuted?.(isMuted);
    }, [isMuted, setLocalMuted]);

    React.useEffect(() => {
        if (!role) return;

        setRole?.(role);
    }, [roomId, role, setRole]);

    React.useEffect(() => {
        if (!localStream || !start || !stop || !role) return;

        start(roomId, role, localStream);

        return () => {
            stop();
        };
    }, [roomId, role, localStream, start, stop]);

    React.useEffect(() => {
        if (!role) return;

        const otherRole = role === "host" ? "guest" : "host";
        const unsubscribe = onValue(
            ref(rtdb, `rooms/${roomId}/${otherRole}`),
            (snapshot) => setOtherSeated(snapshot.exists()),
            (error) => console.error("SEAT LISTENER ERROR", error)
        );

        return () => {
            unsubscribe();
            setOtherSeated(false);
        };
    }, [roomId, role]);

    React.useEffect(() => {
        const previous = previousPeerStatus.current;
        previousPeerStatus.current = peerStatus;

        if (peerStatus === "connected" && previous === "disconnected") {
            customToast.success("Other user reconnected", {
                toastId: TOAST_IDS.RECONNECT,
                autoClose: 3000
            });
        }
    }, [peerStatus]);

    const showStatus = !canCapture && !generatedStrip;
    let statusType: "info" | "warning" = "info";
    let statusMessage = "Preparing the photobooth";

    if (role === "guest") {
        if (peerStatus === "disconnected") {
            statusType = "warning";
            statusMessage = "Other user has been disconnected. Waiting for them to reconnect";
        } else {
            statusMessage = "Joining photobooth";
        }
    } else if (role === "host" && stripConfirmed) {
        if (!otherSeated) {
            if (peerStatus === "disconnected") {
                statusType = "warning";
                statusMessage = "Other user has been disconnected. Waiting for the guest to join";
            } else {
                statusMessage = "Waiting for guest";
            }
        } else if (peerStatus !== "connected") {
            statusMessage = "Guest is choosing photobooth strip";
        }
    }

    React.useEffect(() => {
        if (showStatus) {
            customToast.update(TOAST_IDS.WAITING, statusMessage, statusType, {
                autoClose: false
            });
        } else {
            customToast.dismiss(TOAST_IDS.WAITING);
        }
    }, [showStatus, statusMessage, statusType]);

    React.useEffect(() => {
        return () => {
            customToast.dismiss(TOAST_IDS.WAITING);
        };
    }, []);

    React.useEffect(() => {
        const video = videoRef.current;

        if (!video || !context?.remoteStream) return;

        video.srcObject = context.remoteStream;

        video.play().catch((error) => {
            console.error("REMOTE VIDEO PLAY ERROR", error);
        });
    }, [context?.remoteStream]);

    React.useEffect(() => {
        if (!role) return;

        const updateReadiness = async () => {
            await updateDoc(roomRef, {
                [`clockSync.${role}`]: isSynced
            });
        };

        updateReadiness().catch((error) => {
            console.error("CLOCK READINESS UPDATE ERROR", error);
        });
    }, [roomRef, role, isSynced]);

    React.useEffect(() => {
        const unsubscribe = onSnapshot(
            roomRef,
            (snapshot) => {
                if (!snapshot.exists()) return;

                const sync = snapshot.data().clockSync ?? null;

                setClockSync(sync);
            },
            (error) => {
                console.error("CLOCK READINESS SNAPSHOT ERROR", error);
            }
        );

        return () => {
            unsubscribe();
        };
    }, [roomRef]);

    React.useEffect(() => {
        try {
            sessionStorage.setItem(`photobooth-photos-${roomId}`, JSON.stringify(images));

            if (images.length > 0) {
                sessionStorage.setItem(`photobooth-saved-at-${roomId}`, String(Date.now()));
            }
        } catch (error) {
            console.error("PHOTOS SAVE ERROR", error);
        }
    }, [roomId, images]);

    React.useEffect(() => {
        try {
            const stored = sessionStorage.getItem(`photobooth-pending-${roomId}`);
            const expired = isSessionExpired(roomId);
            if (stored && expired) {
                sessionStorage.removeItem(`photobooth-pending-${roomId}`);
                sessionStorage.removeItem(`photobooth-saved-at-${roomId}`);
            }
            const parsed = stored && !expired ? JSON.parse(stored) : [];
            const pairs: CapturedPair[] = Array.isArray(parsed) ? parsed : [];

            pairs.forEach((pair) => {
                if (!pair?.captureId || failedCaptureIds.current.has(pair.captureId)) return;
                if (pendingCaptures.current.has(pair.captureId)) return;

                addPending(pair.captureId, pair);

                if (okCaptureIds.current.has(pair.captureId)) {
                    applyCaptureResult(pair.captureId, "ok", true);
                }
            });
        } catch (error) {
            console.error("PENDING RESTORE ERROR", error);
        }
    }, [roomId, addPending, applyCaptureResult]);

    React.useEffect(() => {
        return () => {
            if (flashTimeout.current) clearTimeout(flashTimeout.current);
        };
    }, []);

    React.useEffect(() => {
        const pending = pendingCaptures.current;

        return () => {
            pending.forEach((entry) => clearTimeout(entry.timeout));
            pending.clear();
        };
    }, []);

    React.useEffect(() => {
        if (images.length !== 4) return;

        let cancelled = false;

        customToast.success("Generating photobooth strip",{
            toastId:TOAST_IDS.TRANSFER,
            autoClose: 3000
        });

        generatePhotoboothStrip({
            photos: images,
            design: readStoredStripDesign()
        }).then((strip) => {
            if (!cancelled) setGeneratedStrip(strip);
        });

        return () => {
            cancelled = true;
        };
    }, [images]);

    useCaptureSync({
        roomId,
        role,
        getServerTime,
        capture: capturePhoto,
        onCountdownChange: setTime,
        onLoading: setLoading,
        onCaptureResult: applyCaptureResult
    });

    return (
        !generatedStrip && !(isHydrated && stripConfirmed) ? (
            <div className="w-full min-h-dvh flex flex-col items-center justify-center px-4 gap-8">
                <p className="text-3xl font-bold">Choose your strip</p>
                <StripDesignPicker />
                <button
                    onClick={() => setStripConfirmed(true)}
                    className="bg-black px-12 py-4 text-white rounded-lg cursor-pointer"
                >
                    Continue
                </button>
            </div>
        ) : !generatedStrip ? (
            <div className="relative w-full min-h-dvh flex flex-col items-center justify-center px-4 gap-8">
                <div className="w-full lg:w-3/5 md:w-4/5 grid grid-cols-2 relative">
                    <div className="relative aspect-[3/3]">
                        <Webcam mirrored
                                audio={true}
                                muted={true}
                                videoConstraints={{ facingMode: "user" }}
                                screenshotFormat="image/jpeg"
                                ref={webcamRef}
                                onUserMedia={handleUserMedia}
                                className="w-full h-full object-cover rounded-r-xl"/>
                        {isMuted && (
                            <div
                                title="Muted"
                                aria-label="Muted"
                                className="absolute bottom-2 left-2 bg-black/60 text-white rounded-full p-2"
                            >
                                <FaMicrophoneSlash />
                            </div>
                        )}
                    </div>

                    <div className="relative aspect-[3/3]">
                        {context?.remoteStream ? (
                            <video
                                ref={videoRef}
                                autoPlay
                                playsInline
                                className="w-full h-full object-cover -scale-x-100 rounded-l-xl"
                            />
                        ) : (
                            <div className="bg-black text-white w-full h-full flex items-center justify-center rounded-r-xl">
                                <p className="text-xs">Waiting for other user</p>
                            </div>
                        )}
                        {context?.remoteStream && context.remoteMuted && (
                            <div
                                title="Muted"
                                aria-label="Muted"
                                className="absolute bottom-2 left-2 bg-black/60 text-white rounded-full p-2"
                            >
                                <FaMicrophoneSlash />
                            </div>
                        )}
                    </div>

                    {/* COUNTDOWN */}
                    {time !== null && <Timer time={time} />}
                    <div
                        className={clsx(
                            "absolute inset-0 flex items-center justify-center bg-white text-black text-7xl bold pointer-events-none transition-opacity",
                            flash ? "opacity-70 duration-0" : "opacity-0 duration-500"
                        )}
                    >
                        {flash && "Smile! 📸"}
                    </div>
                </div>

                {visibleImages.length >= 1 && (
                    <div className="
                        relative
                        w-full
                        grid grid-cols-4
                        gap-2 px-2

                        md:grid-cols-1
                        md:absolute
                        md:-mt-0
                        md:px-0
                        md:w-64
                        md:right-8
                        md:top-1/2
                        md:-translate-y-1/2
                    ">
                        {visibleImages.map((image, i) => (
                            <div
                                key={i}
                                className="flex flex-col gap-1 items-center justify-center"
                            >
                                <div className="flex items-center justify-center gap-0 w-full">
                                    <Image
                                        src={image.localPic}
                                        alt={`Local Picture preview ${i + 1}`}
                                        width={640}
                                        height={480}
                                        className="w-1/2 md:h-40 h-16 rounded-l-lg"
                                    />

                                    <Image
                                        src={image.remotePic}
                                        alt={`Remote Picture preview ${i + 1}`}
                                        width={640}
                                        height={480}
                                        className="w-1/2 md:h-40 h-16 rounded-r-lg"
                                    />
                                </div>

                                <p className="w-6 h-6 rounded-full border border-black flex items-center justify-center text-xs">
                                    {i + 1}
                                </p>
                            </div>
                        ))}
                    </div>
                )}

                {canCapture && (
                    <div className="grid md:grid-cols-3 grid-cols-1 gap-4">
                        <button
                            onClick={handleRetake}
                            disabled={visibleImages.length < 1 || loading}
                            className={clsx(
                                "md:order-1 order-2 bg-white border border-black px-12 py-4 rounded-lg flex items-center justify-center gap-2",
                                visibleImages.length < 1 || loading
                                    ? "opacity-70 cursor-not-allowed"
                                    : "cursor-pointer"
                            )}
                        >
                            <LiaUndoAltSolid />
                            Retake last preview
                        </button>

                        <button
                            onClick={handleCapture}
                            disabled={loading}
                            className={clsx(
                                "md:order-2 order-1 bg-black px-12 py-4 text-white rounded-lg flex items-center justify-center gap-2",
                                loading
                                    ? "opacity-70 cursor-not-allowed"
                                    : "cursor-pointer"
                            )}
                        >
                            <FaCamera />
                            {loading ? "Capturing" : "Capture"}
                        </button>

                        <button
                            onClick={toggleMute}
                            className={clsx(
                                "order-3 bg-white border border-black px-12 py-4 rounded-lg flex items-center justify-center gap-2",
                            )}
                        >
                            {isMuted ? <FaMicrophoneSlash /> : <FaMicrophone />}
                            {isMuted ? "Unmute" : "Mute"}
                        </button>
                    </div>
                )}
            </div>
        ) : (
            <GeneratedPhoto photo={generatedStrip}/>
        )
    );
}
