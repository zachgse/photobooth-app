import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";

const replace = vi.fn();
const remove = vi.fn(() => Promise.resolve());
const cancel = vi.fn(() => Promise.resolve());
const runTransaction = vi.fn();
const ref = vi.fn((_db: unknown, path: string) => ({ path }));
const fetchMock = vi.fn();
let seatValueHandler: ((snapshot: { exists: () => boolean }) => void) | null = null;

const router = { replace };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/firebase", () => ({ rtdb: {} }));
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

const hostResponse = (ok: boolean) => fetchMock.mockResolvedValue({ ok });

beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    seatValueHandler = null;
    vi.stubGlobal("fetch", fetchMock);
    hostResponse(true);
    takenSeats();
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

test("host claims through the server and never runs a client transaction", async () => {
    sessionStorage.setItem("photobooth-client-ROOM1", "me");
    const { result } = renderHook(() => useRoomSeat("ROOM1", "host", "tok"));
    await waitFor(() => expect(result.current).toBe("host"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/rooms/ROOM1/host");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ token: "tok", clientId: "me" });
    expect(runTransaction).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});

test("host rejected by the server redirects to room-full", async () => {
    hostResponse(false);
    const { result } = renderHook(() => useRoomSeat("ROOM1", "host", "tok"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/?error=room-full"));
    expect(result.current).toBeNull();
    expect(runTransaction).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
});

test("host re-claims through the server when the seat empties", async () => {
    const { result } = renderHook(() => useRoomSeat("ROOM1", "host", "tok"));
    await waitFor(() => expect(result.current).toBe("host"));
    seatValueHandler?.({ exists: () => true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    seatValueHandler?.({ exists: () => false });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(runTransaction).not.toHaveBeenCalled();
});

test("guest claims only the guest seat with a transaction", async () => {
    takenSeats();
    const { result } = renderHook(() => useRoomSeat("ROOM1", "guest", null));
    await waitFor(() => expect(result.current).toBe("guest"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/guest"]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalled();
});

test("taken guest seat redirects to room-full", async () => {
    takenSeats("rooms/ROOM1/guest");
    renderHook(() => useRoomSeat("ROOM1", "guest", null));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/?error=room-full"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/guest"]);
    expect(remove).not.toHaveBeenCalled();
});

test("null role does nothing", async () => {
    takenSeats();
    const { result } = renderHook(() => useRoomSeat("ROOM1", null, null));
    await new Promise((r) => setTimeout(r, 10));
    expect(result.current).toBeNull();
    expect(runTransaction).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});

test("claims the seat once the role changes from null to guest", async () => {
    takenSeats();
    const { result, rerender } = renderHook(
        ({ role }: { role: "host" | "guest" | null }) => useRoomSeat("ROOM1", role, null),
        { initialProps: { role: null as "host" | "guest" | null } }
    );
    expect(runTransaction).not.toHaveBeenCalled();
    rerender({ role: "guest" });
    await waitFor(() => expect(result.current).toBe("guest"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/guest"]);
});

test("guest reuses the stored client id and only lets the same client re-claim", async () => {
    sessionStorage.setItem("photobooth-client-ROOM1", "me");
    takenSeats();
    renderHook(() => useRoomSeat("ROOM1", "guest", null));
    await waitFor(() => expect(runTransaction).toHaveBeenCalled());
    const update = runTransaction.mock.calls[0][1] as (c: unknown) => unknown;
    expect(update(null)).toBe("me");
    expect(update("me")).toBe("me");
    expect(update("other")).toBeUndefined();
    expect(sessionStorage.getItem("photobooth-client-ROOM1")).toBe("me");
});

test("creates and stores a client id when none exists", async () => {
    renderHook(() => useRoomSeat("ROOM2", "host", "tok"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const stored = sessionStorage.getItem("photobooth-client-ROOM2");
    expect(stored).toBeTruthy();
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).clientId).toBe(stored);
});

test("unmount releases the held host seat", async () => {
    sessionStorage.setItem("photobooth-client-ROOM1", "me");
    takenSeats();
    const { result, unmount } = renderHook(() => useRoomSeat("ROOM1", "host", "tok"));
    await waitFor(() => expect(result.current).toBe("host"));
    unmount();
    expect(cancel).toHaveBeenCalled();
    expect(runTransaction).toHaveBeenCalledTimes(1);
    expect((runTransaction.mock.calls[0][0] as { path: string }).path).toBe("rooms/ROOM1/host");
    const release = runTransaction.mock.calls[0][1] as (c: unknown) => unknown;
    expect(release("me")).toBeNull();
    expect(release("other")).toBeUndefined();
});

test("unmount without a held seat does not release anything", async () => {
    hostResponse(false);
    const { unmount } = renderHook(() => useRoomSeat("ROOM1", "host", "tok"));
    await waitFor(() => expect(replace).toHaveBeenCalled());
    unmount();
    expect(cancel).not.toHaveBeenCalled();
    expect(runTransaction).not.toHaveBeenCalled();
});
