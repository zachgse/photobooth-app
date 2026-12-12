import { beforeEach, expect, test, vi } from "vitest";
import { createHash } from "crypto";

const get = vi.fn();
const transaction = vi.fn();
const doc = vi.fn(() => ({ get }));
const refFn = vi.fn(() => ({ transaction }));
const getAdminDb = vi.fn(() => ({ doc }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase-admin", () => ({
    getAdminDb: () => getAdminDb(),
    getAdminRtdb: () => ({ ref: refFn }),
}));

import { POST } from "./route";

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

const call = (roomId: string, body: unknown, raw = false) =>
    POST(
        new Request("http://localhost/api/rooms/x/host", {
            method: "POST",
            body: raw ? (body as string) : JSON.stringify(body),
        }),
        { params: Promise.resolve({ roomId }) }
    );

const room = (data: Record<string, unknown> | null) =>
    get.mockResolvedValue({ exists: data !== null, data: () => data });

const runTransactionWith = (current: unknown) =>
    transaction.mockImplementation((update: (c: unknown) => unknown) => {
        const value = update(current);
        return Promise.resolve({ committed: value !== undefined });
    });

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
});

test("rejects an invalid room id", async () => {
    for (const id of ["abc", "TOOLONG1", "AB-1"]) {
        const res = await call(id, { token: "t", clientId: "c" });
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: "invalid-room" });
    }
    expect(get).not.toHaveBeenCalled();
});

test("rejects bad json and invalid fields", async () => {
    const bodies: [unknown, boolean][] = [
        ["{not json", true],
        [{ clientId: "c" }, false],
        [{ token: "t" }, false],
        [{ token: "", clientId: "c" }, false],
        [{ token: 1, clientId: "c" }, false],
        [{ token: "t", clientId: "x".repeat(257) }, false],
        [{ token: "x".repeat(257), clientId: "c" }, false],
        ["null", true],
    ];
    for (const [b, raw] of bodies) {
        const res = await call("ABC123", b, raw);
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: "invalid-body" });
    }
});

test("accepts fields of exactly 256 characters", async () => {
    const t = "x".repeat(256);
    room({ hostTokenHash: hash(t) });
    runTransactionWith(null);
    const res = await call("ABC123", { token: t, clientId: "c".repeat(256) });
    expect(res.status).toBe(200);
});

test("404 when the room does not exist", async () => {
    room(null);
    const res = await call("ABC123", { token: "t", clientId: "c" });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "room-not-found" });
});

test("403 when the room has no hostTokenHash", async () => {
    room({});
    const res = await call("ABC123", { token: "t", clientId: "c" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(transaction).not.toHaveBeenCalled();
});

test("403 when the token does not match", async () => {
    room({ hostTokenHash: hash("right") });
    const res = await call("ABC123", { token: "wrong", clientId: "c" });
    expect(res.status).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
});

test("200 and claims an empty seat", async () => {
    room({ hostTokenHash: hash("right") });
    runTransactionWith(null);
    const res = await call("ABC123", { token: "right", clientId: "me" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ claimed: true });
    expect(refFn).toHaveBeenCalledWith("rooms/ABC123/host");
});

test("200 when the seat is already held by the same client", async () => {
    room({ hostTokenHash: hash("right") });
    runTransactionWith("me");
    const res = await call("ABC123", { token: "right", clientId: "me" });
    expect(res.status).toBe(200);
});

test("409 when another client holds the seat", async () => {
    room({ hostTokenHash: hash("right") });
    runTransactionWith("other");
    const res = await call("ABC123", { token: "right", clientId: "me" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "seat-taken" });
});

test("500 when something throws", async () => {
    get.mockRejectedValue(new Error("boom"));
    const res = await call("ABC123", { token: "t", clientId: "c" });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "server-error" });
});

test("500 when the admin db cannot be created", async () => {
    getAdminDb.mockImplementationOnce(() => {
        throw new Error("no credentials");
    });
    const res = await call("ABC123", { token: "t", clientId: "c" });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "server-error" });
});
