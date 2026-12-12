"use client";

import React from "react";
import Webcam from "react-webcam";
import { useRTC, type PeerStatus } from "@/context/RTCContext";
import { Timer } from "../../../../components/timer";
import { generatePhotoboothStrip } from "../../../../components/photobooth-strip";
import { captureScreenshot } from "@/helper/utils";
import { doc, onSnapshot, updateDoc } from "firebase/firestore";
import { useServerClock } from "@/helper/useServerClock";
import { db } from "@/lib/firebase";
import { useCaptureSync } from "@/helper/useCaptureSync";
import clsx from "clsx";
import { LiaUndoAltSolid } from "react-icons/lia";
import { FaCamera, FaMicrophone, FaMicrophoneSlash } from "react-icons/fa";
import { customToast, TOAST_IDS } from "@/components/toast";
import GeneratedPhoto from "./generated-photo";
import { useGuestSeat } from "@/helper/useGuestSeat";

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

const PHOTO_TIME = 4000;

export default function RoomContent({ roomId }: RoomContentProps) {
    const roomRef = doc(db, "rooms", roomId);
    const context = useRTC();

    const webcamRef = React.useRef<Webcam | null>(null);
    const videoRef = React.useRef<HTMLVideoElement>(null);

    const [isMuted,setIsMuted] = React.useState<boolean>(false);
    const [time, setTime] = React.useState<number | null>(null);
    const [loading, setLoading] = React.useState(false);
    const [images, setImages] = React.useState<CapturedPair[]>(() => {
        if (typeof window === "undefined") return [];

        try {
            const stored = sessionStorage.getItem(`photobooth-photos-${roomId}`);
            const parsed = stored ? JSON.parse(stored) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (error) {
            console.error("PHOTOS RESTORE ERROR", error);
            return [];
        }
    });
    const [generatedStrip, setGeneratedStrip] = React.useState<string | null>(null);
    const [clockSync, setClockSync] = React.useState<ClockSync | null>(null);

    const [localStream, setLocalStream] = React.useState<MediaStream | null>(null);
    const [storedRole] = React.useState<"host" | "guest" | null>(() => {
        if (typeof window === "undefined") return null;

        const stored = sessionStorage.getItem(`photobooth-role-${roomId}`);
        if (stored === "host" || stored === "guest") return stored;

        return localStorage.getItem(`photobooth-host-${roomId}`) === "true" ? "host" : null;
    });
    const previousPeerStatus = React.useRef<PeerStatus>("waiting");
    const failedCaptureIds = React.useRef<Set<string>>(new Set());

    const role = context?.role ?? storedRole ?? "guest";
    const peerStatus = context?.peerStatus ?? "waiting";
    const start = context?.start;
    const stop = context?.stop;

    const { isSynced, getServerTime } = useServerClock();
    const seatClaimed = useGuestSeat(roomId, role === "guest");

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

        await updateDoc(roomRef, {
            captureEvent: {
                id: crypto.randomUUID(),
                captureAt: serverNow + PHOTO_TIME
            }
        });
    };

    const capturePhoto = React.useCallback(async (captureId: string) => {
        const video = videoRef.current;
        const localPic = webcamRef.current?.getScreenshot();
        const remotePic = captureScreenshot(video);

        if (!localPic || !remotePic) {
            failedCaptureIds.current.add(captureId);

            await updateDoc(doc(db, "rooms", roomId), {
                captureFailEvent: {
                    id: crypto.randomUUID(),
                    captureId
                }
            });
            return;
        }

        if (failedCaptureIds.current.has(captureId)) return;

        setImages((prev) => [
            ...prev,
            {
                localPic,
                remotePic,
                captureId
            }
        ]);
    }, [roomId]);

    const applyCaptureFail = React.useCallback((captureId: string) => {
        failedCaptureIds.current.add(captureId);
        setImages((prev) => prev.filter((image) => image.captureId !== captureId));

        customToast.error("Capture failed, please try again", {
            toastId: TOAST_IDS.CAPTURE,
            autoClose: 3000
        });
    }, []);

    const applyRetake = React.useCallback(() => {
        setImages((prev) => prev.slice(0, -1));
    }, []);

    const handleRetake = async () => {
        if (images.length < 1 || loading) return;

        await updateDoc(roomRef, {
            retakeEvent: {
                id: crypto.randomUUID(),
                initiatedBy: role
            }
        });

        applyRetake();
    };

    const handleGenerate = async (photos: CapturedPair[]) => {
        customToast.success("Generating photobooth strip",{
            toastId:TOAST_IDS.TRANSFER,
            autoClose: 3000
        });
        
        const strip = await generatePhotoboothStrip({
            photos
        });

        setGeneratedStrip(strip);
    };

    React.useEffect(() => {
        if (context?.role != "host") {
            customToast.success("You have joined the session", {
                toastId: TOAST_IDS.JOIN,
                autoClose: 3000,
            });
        }

        return () => {
            customToast.dismiss(TOAST_IDS.JOIN);
        };
    }, []);

    React.useEffect(() => {
        if (context?.role) {
            sessionStorage.setItem(`photobooth-role-${roomId}`, context.role);
        }
    }, [roomId, context?.role]);

    React.useEffect(() => {
        if (!localStream || !start || !stop) return;
        if (role === "guest" && !seatClaimed) return;

        start(roomId, role, localStream);

        return () => {
            stop();
            customToast.dismiss(TOAST_IDS.CONNECTION);
        };
    }, [roomId, role, localStream, start, stop, seatClaimed]);

    React.useEffect(() => {
        const previous = previousPeerStatus.current;
        previousPeerStatus.current = peerStatus;

        if (peerStatus === "disconnected") {
            customToast.warning("Your partner got disconnected. Waiting for them to reconnect", {
                toastId: TOAST_IDS.CONNECTION,
                autoClose: false
            });
        } else if (peerStatus === "connected" && previous === "disconnected") {
            customToast.dismiss(TOAST_IDS.CONNECTION);
            customToast.success("Your partner reconnected", {
                toastId: TOAST_IDS.RECONNECT,
                autoClose: 3000
            });
        }
    }, [peerStatus]);

    React.useEffect(() => {
        if (!canCapture){
            customToast.info("Preparing the photobooth", {
                toastId:TOAST_IDS.WAITING,
                autoClose: false
            });
        } else {
            customToast.dismiss(TOAST_IDS.WAITING);
        }

    }, [canCapture]);

    React.useEffect(() => {
        const video = videoRef.current;

        if (!video || !context?.remoteStream) return;

        video.srcObject = context.remoteStream;

        video.play().catch((error) => {
            console.error("REMOTE VIDEO PLAY ERROR", error);
        });
    }, [context?.remoteStream]);

    React.useEffect(() => {
        const updateReadiness = async () => {
            await updateDoc(roomRef, {
                [`clockSync.${role}`]: isSynced
            });
        };

        updateReadiness().catch((error) => {
            console.error("CLOCK READINESS UPDATE ERROR", error);
        });
    }, [roomId, role, isSynced]);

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
    }, [roomId]);

    React.useEffect(() => {
        try {
            sessionStorage.setItem(`photobooth-photos-${roomId}`, JSON.stringify(images));
        } catch (error) {
            console.error("PHOTOS SAVE ERROR", error);
        }
    }, [roomId, images]);

    React.useEffect(() => {
        if (images.length === 4) {
            handleGenerate(images);
        }
    }, [images]);

    useCaptureSync({
        roomId,
        role,
        getServerTime,
        capture: capturePhoto,
        onCountdownChange: setTime,
        onRetake: applyRetake,
        onLoading: setLoading,
        onCaptureFail: applyCaptureFail
    });

    return (
        !generatedStrip ? (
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
                    </div>

                    {/* COUNTDOWN */}
                    {time !== null && <Timer time={time} />}
                </div>

                {images.length >= 1 && (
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
                        {images.map((image, i) => (
                            <div
                                key={i}
                                className="flex flex-col gap-1 items-center justify-center"
                            >
                                <div className="flex items-center justify-center gap-0 w-full">
                                    <img
                                        src={image.localPic}
                                        alt={`Local Picture preview ${i + 1}`}
                                        className="w-1/2 md:h-40 h-16 rounded-l-lg"
                                    />

                                    <img
                                        src={image.remotePic}
                                        alt={`Remote Picture preview ${i + 1}`}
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
                            disabled={images.length < 1 || loading}
                            className={clsx(
                                "md:order-1 order-2 bg-white border border-black px-12 py-4 rounded-lg flex items-center justify-center gap-2",
                                images.length < 1 || loading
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
