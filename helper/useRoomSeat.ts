"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onDisconnect, onValue, ref, runTransaction, type DatabaseReference } from "firebase/database";
import { signInAnonymously } from "firebase/auth";
import { auth, rtdb } from "@/lib/firebase";

type SeatRole = "host" | "guest";

const getClientId = (roomId: string) => {
    const key = `photobooth-client-${roomId}`;
    const stored = sessionStorage.getItem(key);

    if (stored) return stored;

    const created = crypto.randomUUID();
    sessionStorage.setItem(key, created);
    return created;
};

export function useRoomSeat(roomId: string) {
    const router = useRouter();
    const [claimedRole, setClaimedRole] = useState<SeatRole | null>(null);

    useEffect(() => {
        const clientId = getClientId(roomId);
        const seatKey = `photobooth-seat-${roomId}`;
        let cancelled = false;
        let held: DatabaseReference | null = null;
        let unsubscribe = () => {};

        const claim = async (seatRef: DatabaseReference) => {
            await auth.authStateReady();
            const user = auth.currentUser ?? (await signInAnonymously(auth)).user;

            const result = await runTransaction(seatRef, (current) => {
                if (current === null || current.clientId === clientId) return { clientId, uid: user.uid };
                return undefined;
            });

            return result.committed;
        };

        const release = (seatRef: DatabaseReference) => {
            onDisconnect(seatRef).cancel().catch(console.error);
            runTransaction(seatRef, (current) => {
                return current?.clientId === clientId ? null : undefined;
            }).catch(console.error);
        };

        const run = async () => {
            const order: SeatRole[] = sessionStorage.getItem(seatKey) === "guest" ? ["guest", "host"] : ["host", "guest"];
            let role: SeatRole | null = null;
            let seatRef: DatabaseReference | null = null;

            for (const candidate of order) {
                const candidateRef = ref(rtdb, `rooms/${roomId}/${candidate}`);

                if (await claim(candidateRef)) {
                    role = candidate;
                    seatRef = candidateRef;
                    break;
                }
            }

            if (!role || !seatRef) {
                if (!cancelled) router.replace("/?error=room-full");
                return;
            }

            sessionStorage.setItem(seatKey, role);

            if (cancelled) {
                release(seatRef);
                return;
            }

            const claimedRef = seatRef;
            held = claimedRef;

            await onDisconnect(claimedRef).remove();

            if (cancelled) return;

            unsubscribe = onValue(claimedRef, (snapshot) => {
                if (cancelled || snapshot.exists()) return;

                claim(claimedRef)
                    .then((committed) => {
                        if (committed && !cancelled) return onDisconnect(claimedRef).remove();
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
    }, [roomId, router]);

    return claimedRole;
}
