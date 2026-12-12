import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";

const h = vi.hoisted(() => ({
    ctx: null as unknown,
    seat: vi.fn((): "host" | "guest" | null => null),
    updateDoc: vi.fn(() => Promise.resolve()),
    getDoc: vi.fn(),
    replace: vi.fn(),
    router: null as unknown,
    toast: {
        success: vi.fn(),
        warning: vi.fn(),
        info: vi.fn(),
        error: vi.fn(),
        dismiss: vi.fn(),
    },
}));

h.router = { replace: h.replace };

vi.mock("next/navigation", () => ({ useRouter: () => h.router }));
vi.mock("react-webcam", async () => {
    const R = await import("react");
    return {
        default: R.forwardRef<unknown, { onUserMedia?: (s: MediaStream) => void }>(function Webcam(props) {
            R.useEffect(() => {
                props.onUserMedia?.({} as MediaStream);
            }, []);
            return null;
        }),
    };
});
vi.mock("@/context/RTCContext", () => ({ useRTC: () => h.ctx }));
vi.mock("@/components/toast", () => ({
    customToast: h.toast,
    TOAST_IDS: {
        JOIN: "join",
        WAITING: "waiting",
        CONNECTION: "connection",
        RECONNECT: "reconnect",
        TRANSFER: "transfer",
    },
}));
vi.mock("@/lib/firebase", () => ({ db: {}, rtdb: {} }));
vi.mock("firebase/firestore", () => ({
    doc: () => ({}),
    getDoc: (...args: unknown[]) => h.getDoc(...args),
    onSnapshot: () => () => {},
    updateDoc: h.updateDoc,
}));
vi.mock("@/helper/useServerClock", () => ({
    useServerClock: () => ({ isSynced: true, getServerTime: () => 0 }),
}));
vi.mock("@/helper/useCaptureSync", () => ({ useCaptureSync: () => {} }));
vi.mock("@/helper/useRoomSeat", () => ({ useRoomSeat: h.seat }));
vi.mock("@/helper/utils", () => ({
    captureScreenshot: () => null,
    hashToken: (t: string) => Promise.resolve(`hash:${t}`),
}));
vi.mock("../../../../components/timer", () => ({ Timer: () => null }));
vi.mock("../../../../components/photobooth-strip", () => ({ generatePhotoboothStrip: vi.fn() }));
vi.mock("./generated-photo", () => ({ default: () => null }));

import RoomContent from "./room-content";

type Ctx = {
    role: "host" | "guest" | null;
    peerStatus: "waiting" | "connected" | "disconnected";
    remoteStream: null;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    setRole: ReturnType<typeof vi.fn>;
};

const makeCtx = (over: Partial<Ctx> = {}): Ctx => ({
    role: null,
    peerStatus: "waiting",
    remoteStream: null,
    start: vi.fn(),
    stop: vi.fn(),
    setRole: vi.fn(),
    ...over,
});

const roomDoc = (data: Record<string, unknown> | undefined) =>
    h.getDoc.mockResolvedValue({ data: () => data });

const seatRoles = () => (h.seat.mock.calls as unknown as [string, string | null][]).map((c) => c[1]);
const lastSeatRole = () => seatRoles().at(-1);

const memoryStorage = () => {
    const map = new Map<string, string>();
    return {
        getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
        setItem: (k: string, v: string) => void map.set(k, String(v)),
        removeItem: (k: string) => void map.delete(k),
        clear: () => map.clear(),
    };
};

beforeEach(() => {
    vi.stubGlobal("localStorage", memoryStorage());
    sessionStorage.clear();
    window.history.replaceState({}, "", "/room/abc");
    h.seat.mockReset();
    h.seat.mockReturnValue(null);
    h.updateDoc.mockClear();
    h.getDoc.mockReset();
    roomDoc({ hostTokenHash: "hash:secret" });
    h.replace.mockClear();
    Object.values(h.toast).forEach((f) => f.mockClear());
    h.ctx = makeCtx();
});

afterEach(cleanup);

test("stored matching token resolves the host role", async () => {
    localStorage.setItem("photobooth-host-token-abc", "secret");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("host"));
    expect(seatRoles()).not.toContain("guest");
});

test("passes a null role to the seat hook until the room is resolved", async () => {
    h.getDoc.mockReturnValue(new Promise(() => {}));
    localStorage.setItem("photobooth-host-token-abc", "secret");
    render(<RoomContent roomId="abc" />);
    await Promise.resolve();
    expect(seatRoles().every((r) => r === null)).toBe(true);
});

test("no token resolves the guest role", async () => {
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("guest"));
});

test("wrong token resolves the guest role", async () => {
    localStorage.setItem("photobooth-host-token-abc", "nope");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("guest"));
});

test("room without hostTokenHash resolves the guest role", async () => {
    roomDoc({});
    localStorage.setItem("photobooth-host-token-abc", "secret");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("guest"));
});

test("token for another room does not make the user host", async () => {
    localStorage.setItem("photobooth-host-token-other", "secret");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("guest"));
});

test("host token in the URL is saved, the URL is cleaned and the user is host", async () => {
    window.history.replaceState({}, "", "/room/abc?host=secret");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("host"));
    expect(localStorage.getItem("photobooth-host-token-abc")).toBe("secret");
    expect(h.replace).toHaveBeenCalledWith("/room/abc");
});

test("wrong host token in the URL still cleans the URL and joins as guest", async () => {
    window.history.replaceState({}, "", "/room/abc?host=bad");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("guest"));
    expect(h.replace).toHaveBeenCalledWith("/room/abc");
});

test("no URL token does not call router.replace", async () => {
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("guest"));
    expect(h.replace).not.toHaveBeenCalled();
});

test("does not start or write clock sync while the seat role is null", async () => {
    const ctx = makeCtx();
    h.ctx = ctx;
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("guest"));
    expect(ctx.start).not.toHaveBeenCalled();
    expect(ctx.setRole).not.toHaveBeenCalled();
    expect(h.updateDoc).not.toHaveBeenCalled();
});

test("starts with the claimed role and sets it on the context", () => {
    h.seat.mockReturnValue("guest");
    const ctx = makeCtx();
    h.ctx = ctx;
    render(<RoomContent roomId="abc" />);
    expect(ctx.start).toHaveBeenCalledWith("abc", "guest", expect.anything());
    expect(ctx.setRole).toHaveBeenCalledWith("guest");
});

test("starts once the seat hook returns a role after being null", () => {
    const ctx = makeCtx();
    h.ctx = ctx;
    const { rerender } = render(<RoomContent roomId="abc" />);
    expect(ctx.start).not.toHaveBeenCalled();
    h.seat.mockReturnValue("host");
    rerender(<RoomContent roomId="abc" />);
    expect(ctx.start).toHaveBeenCalledWith("abc", "host", expect.anything());
});

test("copy host link button is shown for the host with a token and copies the host URL", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    h.seat.mockReturnValue("host");
    localStorage.setItem("photobooth-host-token-abc", "secret");
    render(<RoomContent roomId="abc" />);
    const button = await screen.findByText("Copy host link");
    fireEvent.click(button);
    await waitFor(() =>
        expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/room/abc?host=secret`)
    );
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Host link copied", expect.anything()));
});

test("copy host link button is hidden for a guest", async () => {
    h.seat.mockReturnValue("guest");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("guest"));
    expect(screen.queryByText("Copy host link")).toBeNull();
});

test("copy host link button is hidden when the host has no valid token", async () => {
    h.seat.mockReturnValue("host");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("guest"));
    expect(screen.queryByText("Copy host link")).toBeNull();
});

test("guest sees the join toast", async () => {
    render(<RoomContent roomId="abc" />);
    await waitFor(() =>
        expect(h.toast.success).toHaveBeenCalledWith("You have joined the session", expect.anything())
    );
});

test("host does not see the join toast", async () => {
    localStorage.setItem("photobooth-host-token-abc", "secret");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(lastSeatRole()).toBe("host"));
    expect(h.toast.success).not.toHaveBeenCalledWith("You have joined the session", expect.anything());
});

test("stop is called on unmount", () => {
    h.seat.mockReturnValue("guest");
    const ctx = makeCtx({ role: "guest" });
    h.ctx = ctx;
    const { unmount } = render(<RoomContent roomId="abc" />);
    unmount();
    expect(ctx.stop).toHaveBeenCalled();
});

test("warns on disconnect, then dismisses it and shows success on reconnect", () => {
    h.seat.mockReturnValue("host");
    h.ctx = makeCtx({ role: "host", peerStatus: "connected" });
    const { rerender } = render(<RoomContent roomId="abc" />);
    expect(h.toast.warning).not.toHaveBeenCalled();

    h.ctx = makeCtx({ role: "host", peerStatus: "disconnected" });
    rerender(<RoomContent roomId="abc" />);
    expect(h.toast.warning).toHaveBeenCalledWith(expect.any(String), { toastId: "connection", autoClose: false });

    h.toast.dismiss.mockClear();
    h.ctx = makeCtx({ role: "host", peerStatus: "connected" });
    rerender(<RoomContent roomId="abc" />);
    expect(h.toast.dismiss).toHaveBeenCalledWith("connection");
    expect(h.toast.success).toHaveBeenCalledWith("Your partner reconnected", { toastId: "reconnect", autoClose: 3000 });
});

test("no reconnect toast when first connecting from waiting", () => {
    h.seat.mockReturnValue("host");
    h.ctx = makeCtx({ role: "host", peerStatus: "waiting" });
    const { rerender } = render(<RoomContent roomId="abc" />);
    h.ctx = makeCtx({ role: "host", peerStatus: "connected" });
    rerender(<RoomContent roomId="abc" />);
    expect(h.toast.success).not.toHaveBeenCalledWith("Your partner reconnected", expect.anything());
});
