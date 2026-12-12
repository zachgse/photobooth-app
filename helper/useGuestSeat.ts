"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onDisconnect, onValue, ref, runTransaction } from "firebase/database";
import { rtdb } from "@/lib/firebase";

const getClientId = (roomId: string) => {
    const key = `photobooth-client-${roomId}`;
    const stored = sessionStorage.getItem(key);

    if (stored) return stored;

    const created = crypto.randomUUID();
    sessionStorage.setItem(key, created);
    return created;
};

export function useGuestSeat(roomId: string, enabled: boolean) {
    const router = useRouter();
    const [claimed, setClaimed] = useState(false);

    useEffect(() => {
        if (!enabled) return;

        const clientId = getClientId(roomId);
        const seatRef = ref(rtdb, `rooms/${roomId}/guest`);
        let cancelled = false;
        let held = false;

        const claim = async () => {
            const result = await runTransaction(seatRef, (current) => {
                if (current === null || current === clientId) return clientId;
                return undefined;
            });

            if (cancelled) return;

            if (!result.committed) {
                router.replace("/?error=room-full");
                return;
            }

            held = true;

            await onDisconnect(seatRef).remove();

            if (!cancelled) setClaimed(true);
        };

        claim().catch((error) => {
            console.error("GUEST SEAT CLAIM ERROR", error);
        });

        const unsubscribe = onValue(seatRef, (snapshot) => {
            if (cancelled || !held || snapshot.exists()) return;

            claim().catch((error) => {
                console.error("GUEST SEAT CLAIM ERROR", error);
            });
        });

        return () => {
            cancelled = true;
            unsubscribe();

            onDisconnect(seatRef).cancel().catch(console.error);
            runTransaction(seatRef, (current) =>
                current === clientId ? null : undefined
            ).catch(console.error);
        };
    }, [roomId, enabled, router]);

    return claimed;
}
