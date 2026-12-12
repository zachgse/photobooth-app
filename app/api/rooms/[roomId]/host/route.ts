import { createHash, timingSafeEqual } from "crypto";
import { getAdminDb, getAdminRtdb } from "@/lib/firebase-admin";

const ROOM_ID_PATTERN = /^[A-Z0-9]{1,6}$/;
const MAX_FIELD_LENGTH = 256;

const isValidField = (value: unknown): value is string =>
    typeof value === "string" && value.length > 0 && value.length <= MAX_FIELD_LENGTH;

export async function POST(
    request: Request,
    { params }: { params: Promise<{ roomId: string }> }
) {
    const { roomId } = await params;

    if (!ROOM_ID_PATTERN.test(roomId)) {
        return Response.json({ error: "invalid-room" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const token = body?.token;
    const clientId = body?.clientId;

    if (!isValidField(token) || !isValidField(clientId)) {
        return Response.json({ error: "invalid-body" }, { status: 400 });
    }

    try {
        const snapshot = await getAdminDb().doc(`rooms/${roomId}`).get();

        if (!snapshot.exists) {
            return Response.json({ error: "room-not-found" }, { status: 404 });
        }

        const storedHash = snapshot.data()?.hostTokenHash;

        if (typeof storedHash !== "string" || !storedHash) {
            return Response.json({ error: "forbidden" }, { status: 403 });
        }

        const tokenHash = Buffer.from(createHash("sha256").update(token).digest("hex"));
        const expected = Buffer.from(storedHash);

        if (tokenHash.length !== expected.length || !timingSafeEqual(tokenHash, expected)) {
            return Response.json({ error: "forbidden" }, { status: 403 });
        }

        const result = await getAdminRtdb().ref(`rooms/${roomId}/host`).transaction((current) => {
            if (current === null || current === clientId) return clientId;
            return undefined;
        });

        if (!result.committed) {
            return Response.json({ error: "seat-taken" }, { status: 409 });
        }

        return Response.json({ claimed: true });
    } catch (error) {
        console.error("HOST CLAIM ERROR", error);
        return Response.json({ error: "server-error" }, { status: 500 });
    }
}
