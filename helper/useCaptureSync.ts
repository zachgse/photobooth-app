"use client";

import { useEffect, useRef } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";

type Role = "host" | "guest";

interface CaptureEvent {
    id: string;
    captureAt: number;
}

interface CaptureEntry {
    host?: boolean;
    guest?: boolean;
    result?: "ok" | "failed" | "retaken";
}

interface Props {
    roomId: string;
    role: Role | null;
    getServerTime: () => number | null;
    capture: (captureId: string) => void | Promise<void>;
    onCountdownChange: (time: number | null) => void;
    onLoading: (value:boolean) => void;
    onCaptureResult: (captureId: string, result: "ok" | "failed" | "retaken", initial: boolean) => void;
}

export function useCaptureSync({
    roomId,
    role,
    getServerTime,
    capture,
    onCountdownChange,
    onLoading,
    onCaptureResult
}: Props) {
    const lastCaptureId = useRef<string | null>(null);
    const reportedResults = useRef<Map<string, string>>(new Map());

    const captureRef = useRef(capture);
    const serverTimeRef = useRef(getServerTime);
    const onCountdownRef = useRef(onCountdownChange);
    const onLoadingRef = useRef(onLoading);
    const onCaptureResultRef = useRef(onCaptureResult);

    useEffect(() => {
        onCountdownRef.current = onCountdownChange;
    }, [onCountdownChange]);

    useEffect(() => {
        captureRef.current = capture;
    }, [capture]);

    useEffect(() => {
        serverTimeRef.current = getServerTime;
    }, [getServerTime]);

    useEffect(() => {
        onLoadingRef.current = onLoading;
    }, [onLoading]);

    useEffect(() => {
        onCaptureResultRef.current = onCaptureResult;
    }, [onCaptureResult]);

    useEffect(() => {
        if (!role) return;

        const roomRef = doc(db, "rooms", roomId);

        reportedResults.current.clear();

        let initialSnapshot = true;
        let timeout: ReturnType<typeof setTimeout> | null = null;
        let cancelSchedule: (() => void) | null = null;

        const unsubscribe = onSnapshot(
            roomRef,
            {includeMetadataChanges:true},
            (snapshot) => {
                const data = snapshot.data();

                const event = data?.captureEvent as
                    | CaptureEvent
                    | undefined;

                const captures = (data?.captures ?? {}) as Record<
                    string,
                    CaptureEntry
                >;

                Object.entries(captures).forEach(([captureId, entry]) => {
                    if (!entry?.result) return;

                    if (reportedResults.current.get(captureId) === entry.result) return;

                    reportedResults.current.set(captureId, entry.result);

                    onCaptureResultRef.current(
                        captureId,
                        entry.result,
                        initialSnapshot
                    );
                });

                if (initialSnapshot) {
                    if (event?.id) {
                        lastCaptureId.current = event.id;
                    }

                    initialSnapshot = false;

                    return;
                }

                if (!event?.id || !event.captureAt) return;

                if (event.id === lastCaptureId.current) return;

                lastCaptureId.current = event.id;

                cancelSchedule?.();

                let cancelled = false;
                let captureStarted = false;
                let firstSchedule = true;

                onLoadingRef.current(true);

                cancelSchedule = () => {
                    cancelled = true;

                    if (timeout) {
                        clearTimeout(timeout);
                        timeout = null;
                    }
                };

                const scheduleCapture = () => {
                    if (cancelled || captureStarted) return;

                    const serverNow = serverTimeRef.current();

                    if (serverNow === null) {
                        timeout = setTimeout(scheduleCapture, 100);
                        return;
                    }

                    const remaining = event.captureAt - serverNow;

                    if (firstSchedule) {
                        firstSchedule = false;
                    }

                    if (remaining <= 0) {
                        captureStarted = true;

                        onCountdownRef.current(null);

                        void Promise.resolve(
                            captureRef.current(event.id)
                        ).catch(console.error);
                        onLoadingRef.current(false);
                        return;
                    }

                    onCountdownRef.current(
                        Math.ceil(remaining / 1000)
                    );

                    const nextCheck = Math.min(
                        remaining,
                        remaining % 1000 || 1000
                    );

                    timeout = setTimeout(
                        scheduleCapture,
                        nextCheck
                    );
                };

                scheduleCapture();
            },
            (error) => {
                console.error("CAPTURE SNAPSHOT ERROR", error);
            }
        );

        return () => {
            cancelSchedule?.();

            if (timeout) {
                clearTimeout(timeout);
            }

            unsubscribe();
        };
    }, [roomId, role]);
}
