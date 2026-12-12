"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onDisconnect, onValue, ref, runTransaction, type DatabaseReference } from "firebase/database";
import { rtdb } from "@/lib/firebase";

type SeatRole = "host" | "guest";

const getClientId = (roomId: string) => {
    const key = `photobooth-client-${roomId}`;
    const stored = sessionStorage.getItem(key);

    if (stored) return stored;

    const created = crypto.randomUUID();
    sessionStorage.setItem(key, created);
    return created;
};

export function useRoomSeat(roomId: string, role: SeatRole | null, hostToken: string | null) {
    const router = useRouter();
    const [claimedRole, setClaimedRole] = useState<SeatRole | null>(null);

    useEffect(() => {
        if (!role) return;

        const clientId = getClientId(roomId);
        let cancelled = false;
        let held: DatabaseReference | null = null;
        let unsubscribe = () => {};

        const claim = async (seatRef: DatabaseReference) => {
            if (role === "host") {
                const response = await fetch(`/api/rooms/${roomId}/host`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ token: hostToken, clientId }),
                });

                return response.ok;
            }

            const result = await runTransaction(seatRef, (current) => {
                if (current === null || current === clientId) return clientId;
                return undefined;
            });

            return result.committed;
        };

        const release = (seatRef: DatabaseReference) => {
            onDisconnect(seatRef).cancel().catch(console.error);
            runTransaction(seatRef, (current) =>
                current === clientId ? null : undefined
            ).catch(console.error);
        };

        const run = async () => {
            const seatRef = ref(rtdb, `rooms/${roomId}/${role}`);

            if (!(await claim(seatRef))) {
                if (!cancelled) router.replace("/?error=room-full");
                return;
            }

            if (cancelled) {
                release(seatRef);
                return;
            }

            held = seatRef;

            await onDisconnect(seatRef).remove();

            if (cancelled) return;

            unsubscribe = onValue(seatRef, (snapshot) => {
                if (cancelled || snapshot.exists()) return;

                claim(seatRef)
                    .then((committed) => {
                        if (committed && !cancelled) return onDisconnect(seatRef).remove();
                    })
                    .catch((error) => {
                        console.error("ROOM SEAT CLAIM ERROR", error);
                    });
            });

            setClaimedRole(role);
        };

        run().catch((error) => {
            console.error("ROOM SEAT CLAIM ERROR", error);
        });

        return () => {
            cancelled = true;
            unsubscribe();

            if (held) release(held);
        };
    }, [roomId, role, hostToken, router]);

    return claimedRole;
}
