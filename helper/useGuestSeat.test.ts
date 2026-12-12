import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";

const replace = vi.fn();
const remove = vi.fn(() => Promise.resolve());
const cancel = vi.fn(() => Promise.resolve());
const runTransaction = vi.fn();
const ref = vi.fn((_db: unknown, path: string) => ({ path }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/firebase", () => ({ rtdb: {} }));
vi.mock("firebase/database", () => ({
    ref: (...args: [unknown, string]) => ref(...args),
    runTransaction: (...args: unknown[]) => runTransaction(...args),
    onValue: () => () => {},
    onDisconnect: () => ({ remove, cancel }),
}));

import { useGuestSeat } from "./useGuestSeat";

beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
});
afterEach(cleanup);

test("claims the seat and registers onDisconnect remove", async () => {
    runTransaction.mockResolvedValue({ committed: true });
    const { result } = renderHook(() => useGuestSeat("ROOM1", true));
    await waitFor(() => expect(result.current).toBe(true));
    expect(remove).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});

test("redirects to room-full when the transaction does not commit", async () => {
    runTransaction.mockResolvedValue({ committed: false });
    const { result } = renderHook(() => useGuestSeat("ROOM1", true));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/?error=room-full"));
    expect(result.current).toBe(false);
    expect(remove).not.toHaveBeenCalled();
});

test("reuses the stored client id and lets the same client re-claim", async () => {
    sessionStorage.setItem("photobooth-client-ROOM1", "me");
    runTransaction.mockResolvedValue({ committed: true });
    renderHook(() => useGuestSeat("ROOM1", true));
    await waitFor(() => expect(runTransaction).toHaveBeenCalled());
    const update = runTransaction.mock.calls[0][1] as (c: unknown) => unknown;
    expect(update(null)).toBe("me");
    expect(update("me")).toBe("me");
    expect(update("other")).toBeUndefined();
    expect(sessionStorage.getItem("photobooth-client-ROOM1")).toBe("me");
});

test("creates and stores a client id when none exists", async () => {
    runTransaction.mockResolvedValue({ committed: true });
    renderHook(() => useGuestSeat("ROOM2", true));
    await waitFor(() => expect(runTransaction).toHaveBeenCalled());
    expect(sessionStorage.getItem("photobooth-client-ROOM2")).toBeTruthy();
});

test("does nothing when disabled", () => {
    const { result } = renderHook(() => useGuestSeat("ROOM1", false));
    expect(result.current).toBe(false);
    expect(runTransaction).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});
