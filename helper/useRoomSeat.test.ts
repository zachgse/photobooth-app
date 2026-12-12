import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";

const replace = vi.fn();
const remove = vi.fn(() => Promise.resolve());
const cancel = vi.fn(() => Promise.resolve());
const runTransaction = vi.fn();
const ref = vi.fn((_db: unknown, path: string) => ({ path }));
const authState = vi.hoisted(() => ({
    authStateReady: vi.fn(() => Promise.resolve()),
    currentUser: null as null | { uid: string },
}));
const signInAnonymously = vi.fn();
let seatValueHandler: ((snapshot: { exists: () => boolean }) => void) | null = null;

const router = { replace };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/firebase", () => ({ rtdb: {}, auth: authState }));
vi.mock("firebase/auth", () => ({ signInAnonymously: (...args: unknown[]) => signInAnonymously(...args) }));
vi.mock("firebase/database", () => ({
    ref: (...args: [unknown, string]) => ref(...args),
    runTransaction: (...args: unknown[]) => runTransaction(...args),
    onValue: (_ref: unknown, handler: (snapshot: { exists: () => boolean }) => void) => {
        seatValueHandler = handler;
        return () => {};
    },
    onDisconnect: () => ({ remove, cancel }),
}));

import { useRoomSeat } from "./useRoomSeat";

const claimedPaths = () => runTransaction.mock.calls.map((c) => (c[0] as { path: string }).path);

const takenSeats = (...taken: string[]) =>
    runTransaction.mockImplementation((seatRef: { path: string }) =>
        Promise.resolve({ committed: !taken.includes(seatRef.path) })
    );

beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    authState.authStateReady.mockImplementation(() => Promise.resolve());
    authState.currentUser = { uid: "u1" };
    signInAnonymously.mockImplementation(() => Promise.resolve({ user: { uid: "anon" } }));
    seatValueHandler = null;
    takenSeats();
});
afterEach(cleanup);

test("claims the host seat first, saves it and sets onDisconnect remove", async () => {
    const { result } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(result.current).toBe("host"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/host"]);
    expect(sessionStorage.getItem("photobooth-seat-ROOM1")).toBe("host");
    expect(remove).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});

test("taken host seat falls through to guest", async () => {
    takenSeats("rooms/ROOM1/host");
    const { result } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(result.current).toBe("guest"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/host", "rooms/ROOM1/guest"]);
    expect(sessionStorage.getItem("photobooth-seat-ROOM1")).toBe("guest");
});

test("stored guest seat is tried first", async () => {
    sessionStorage.setItem("photobooth-seat-ROOM1", "guest");
    const { result } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(result.current).toBe("guest"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/guest"]);
});

test("both seats taken redirects to room-full", async () => {
    takenSeats("rooms/ROOM1/host", "rooms/ROOM1/guest");
    const { result } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/?error=room-full"));
    expect(result.current).toBeNull();
    expect(remove).not.toHaveBeenCalled();
});

test("claim writes the client id and uid, and only the same client can re-claim", async () => {
    sessionStorage.setItem("photobooth-client-ROOM1", "me");
    renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(runTransaction).toHaveBeenCalled());
    const update = runTransaction.mock.calls[0][1] as (c: unknown) => unknown;
    expect(update(null)).toEqual({ clientId: "me", uid: "u1" });
    expect(update({ clientId: "me", uid: "x" })).toEqual({ clientId: "me", uid: "u1" });
    expect(update({ clientId: "other", uid: "x" })).toBeUndefined();
});

test("creates and stores a client id when none exists", async () => {
    renderHook(() => useRoomSeat("ROOM2"));
    await waitFor(() => expect(runTransaction).toHaveBeenCalled());
    const stored = sessionStorage.getItem("photobooth-client-ROOM2");
    expect(stored).toBeTruthy();
    const update = runTransaction.mock.calls[0][1] as (c: unknown) => { clientId: string };
    expect(update(null).clientId).toBe(stored);
});

test("waits for auth to be ready before claiming", async () => {
    let resolveReady: () => void = () => {};
    authState.authStateReady.mockImplementation(() => new Promise<void>((r) => (resolveReady = r)));
    renderHook(() => useRoomSeat("ROOM1"));
    await new Promise((r) => setTimeout(r, 10));
    expect(runTransaction).not.toHaveBeenCalled();
    resolveReady();
    await waitFor(() => expect(runTransaction).toHaveBeenCalled());
});

test("signs in anonymously only when there is no current user", async () => {
    authState.currentUser = null;
    const { result } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(result.current).toBe("host"));
    expect(signInAnonymously).toHaveBeenCalledTimes(1);
    const update = runTransaction.mock.calls[0][1] as (c: unknown) => unknown;
    expect(update(null)).toMatchObject({ uid: "anon" });
});

test("does not sign in when a user already exists", async () => {
    const { result } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(result.current).toBe("host"));
    expect(signInAnonymously).not.toHaveBeenCalled();
});

test("re-claims the seat when it empties", async () => {
    const { result } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(result.current).toBe("host"));
    runTransaction.mockClear();
    remove.mockClear();
    seatValueHandler?.({ exists: () => true });
    expect(runTransaction).not.toHaveBeenCalled();
    seatValueHandler?.({ exists: () => false });
    await waitFor(() => expect(runTransaction).toHaveBeenCalledTimes(1));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/host"]);
    await waitFor(() => expect(remove).toHaveBeenCalled());
});

test("unmount releases the seat only when it is still ours", async () => {
    sessionStorage.setItem("photobooth-client-ROOM1", "me");
    const { result, unmount } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(result.current).toBe("host"));
    runTransaction.mockClear();
    unmount();
    expect(cancel).toHaveBeenCalled();
    expect(claimedPaths()).toEqual(["rooms/ROOM1/host"]);
    const release = runTransaction.mock.calls[0][1] as (c: unknown) => unknown;
    expect(release({ clientId: "me", uid: "u" })).toBeNull();
    expect(release({ clientId: "other", uid: "u" })).toBeUndefined();
    expect(release(null)).toBeUndefined();
});

test("unmount without a held seat does not release anything", async () => {
    takenSeats("rooms/ROOM1/host", "rooms/ROOM1/guest");
    const { unmount } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(replace).toHaveBeenCalled());
    runTransaction.mockClear();
    unmount();
    expect(cancel).not.toHaveBeenCalled();
    expect(runTransaction).not.toHaveBeenCalled();
});

test("unmount while claiming releases the claimed seat", async () => {
    sessionStorage.setItem("photobooth-client-ROOM1", "me");
    let resolveTx: (v: { committed: boolean }) => void = () => {};
    runTransaction.mockImplementationOnce(() => new Promise((r) => (resolveTx = r)));
    const { result, unmount } = renderHook(() => useRoomSeat("ROOM1"));
    await waitFor(() => expect(runTransaction).toHaveBeenCalledTimes(1));
    unmount();
    runTransaction.mockImplementation(() => Promise.resolve({ committed: true }));
    resolveTx({ committed: true });
    await waitFor(() => expect(runTransaction).toHaveBeenCalledTimes(2));
    expect(cancel).toHaveBeenCalled();
    const release = runTransaction.mock.calls[1][1] as (c: unknown) => unknown;
    expect(release({ clientId: "me", uid: "u" })).toBeNull();
    expect(result.current).toBeNull();
    expect(remove).not.toHaveBeenCalled();
});
