import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";

const replace = vi.fn();
const remove = vi.fn(() => Promise.resolve());
const cancel = vi.fn(() => Promise.resolve());
const runTransaction = vi.fn();
const ref = vi.fn((_db: unknown, path: string) => ({ path }));

const router = { replace };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/firebase", () => ({ rtdb: {} }));
vi.mock("firebase/database", () => ({
    ref: (...args: [unknown, string]) => ref(...args),
    runTransaction: (...args: unknown[]) => runTransaction(...args),
    onValue: () => () => {},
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
});
afterEach(cleanup);

test("preferred host claims only the host seat and registers onDisconnect remove", async () => {
    takenSeats();
    const { result } = renderHook(() => useRoomSeat("ROOM1", "host"));
    await waitFor(() => expect(result.current).toBe("host"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/host"]);
    expect(remove).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});

test("preferred guest claims only the guest seat", async () => {
    takenSeats();
    const { result } = renderHook(() => useRoomSeat("ROOM1", "guest"));
    await waitFor(() => expect(result.current).toBe("guest"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/guest"]);
    expect(remove).toHaveBeenCalled();
});

test("taken preferred seat redirects to room-full without falling back", async () => {
    takenSeats("rooms/ROOM1/host");
    const { result } = renderHook(() => useRoomSeat("ROOM1", "host"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/?error=room-full"));
    expect(result.current).toBeNull();
    expect(claimedPaths()).toEqual(["rooms/ROOM1/host"]);
    expect(remove).not.toHaveBeenCalled();
});

test("null role does nothing", async () => {
    takenSeats();
    const { result } = renderHook(() => useRoomSeat("ROOM1", null));
    await new Promise((r) => setTimeout(r, 10));
    expect(result.current).toBeNull();
    expect(runTransaction).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});

test("claims the seat once the role changes from null to guest", async () => {
    takenSeats();
    const { result, rerender } = renderHook(
        ({ role }: { role: "host" | "guest" | null }) => useRoomSeat("ROOM1", role),
        { initialProps: { role: null as "host" | "guest" | null } }
    );
    expect(runTransaction).not.toHaveBeenCalled();
    rerender({ role: "guest" });
    await waitFor(() => expect(result.current).toBe("guest"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/guest"]);
});

test("taken guest seat redirects to room-full without trying host", async () => {
    takenSeats("rooms/ROOM1/guest");
    renderHook(() => useRoomSeat("ROOM1", "guest"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/?error=room-full"));
    expect(claimedPaths()).toEqual(["rooms/ROOM1/guest"]);
});

test("reuses the stored client id and only lets the same client re-claim", async () => {
    sessionStorage.setItem("photobooth-client-ROOM1", "me");
    takenSeats();
    renderHook(() => useRoomSeat("ROOM1", "host"));
    await waitFor(() => expect(runTransaction).toHaveBeenCalled());
    const update = runTransaction.mock.calls[0][1] as (c: unknown) => unknown;
    expect(update(null)).toBe("me");
    expect(update("me")).toBe("me");
    expect(update("other")).toBeUndefined();
    expect(sessionStorage.getItem("photobooth-client-ROOM1")).toBe("me");
});

test("creates and stores a client id when none exists", async () => {
    takenSeats();
    renderHook(() => useRoomSeat("ROOM2", "guest"));
    await waitFor(() => expect(runTransaction).toHaveBeenCalled());
    expect(sessionStorage.getItem("photobooth-client-ROOM2")).toBeTruthy();
});

test("unmount releases the held seat", async () => {
    sessionStorage.setItem("photobooth-client-ROOM1", "me");
    takenSeats();
    const { result, unmount } = renderHook(() => useRoomSeat("ROOM1", "host"));
    await waitFor(() => expect(result.current).toBe("host"));
    runTransaction.mockClear();
    unmount();
    expect(cancel).toHaveBeenCalled();
    expect(runTransaction).toHaveBeenCalledTimes(1);
    expect((runTransaction.mock.calls[0][0] as { path: string }).path).toBe("rooms/ROOM1/host");
    const release = runTransaction.mock.calls[0][1] as (c: unknown) => unknown;
    expect(release("me")).toBeNull();
    expect(release("other")).toBeUndefined();
});

test("unmount without a held seat does not release anything", async () => {
    takenSeats("rooms/ROOM1/host");
    const { unmount } = renderHook(() => useRoomSeat("ROOM1", "host"));
    await waitFor(() => expect(replace).toHaveBeenCalled());
    runTransaction.mockClear();
    unmount();
    expect(cancel).not.toHaveBeenCalled();
    expect(runTransaction).not.toHaveBeenCalled();
});
