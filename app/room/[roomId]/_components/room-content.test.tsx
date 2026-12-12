import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";

const h = vi.hoisted(() => ({
    ctx: null as unknown,
    seat: vi.fn(() => true),
    toast: {
        success: vi.fn(),
        warning: vi.fn(),
        info: vi.fn(),
        error: vi.fn(),
        dismiss: vi.fn(),
    },
}));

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
    onSnapshot: () => () => {},
    updateDoc: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/helper/useServerClock", () => ({
    useServerClock: () => ({ isSynced: true, getServerTime: () => 0 }),
}));
vi.mock("@/helper/useCaptureSync", () => ({ useCaptureSync: () => {} }));
vi.mock("@/helper/useGuestSeat", () => ({ useGuestSeat: h.seat }));
vi.mock("@/helper/utils", () => ({ captureScreenshot: () => null }));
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
};

const makeCtx = (over: Partial<Ctx> = {}): Ctx => ({
    role: null,
    peerStatus: "waiting",
    remoteStream: null,
    start: vi.fn(),
    stop: vi.fn(),
    ...over,
});

const memoryStorage = () => {
    const m = new Map<string, string>();
    return {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => void m.set(k, String(v)),
        removeItem: (k: string) => void m.delete(k),
        clear: () => m.clear(),
    };
};

beforeEach(() => {
    vi.stubGlobal("localStorage", memoryStorage());
    sessionStorage.clear();
    localStorage.clear();
    h.seat.mockClear();
    Object.values(h.toast).forEach((f) => f.mockClear());
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

test("saves the role to sessionStorage when set", () => {
    h.ctx = makeCtx({ role: "host" });
    render(<RoomContent roomId="abc" />);
    expect(sessionStorage.getItem("photobooth-role-abc")).toBe("host");
});

test("restores the stored role when context role is null and starts the connection with it", () => {
    sessionStorage.setItem("photobooth-role-abc", "host");
    const ctx = makeCtx();
    h.ctx = ctx;
    render(<RoomContent roomId="abc" />);
    expect(ctx.start).toHaveBeenCalledWith("abc", "host", expect.anything());
});

test("host marker in localStorage makes the user host when no session role exists", () => {
    localStorage.setItem("photobooth-host-abc", "true");
    const ctx = makeCtx();
    h.ctx = ctx;
    render(<RoomContent roomId="abc" />);
    expect(h.seat).toHaveBeenCalledWith("abc", false);
    expect(h.seat).not.toHaveBeenCalledWith("abc", true);
    expect(ctx.start).toHaveBeenCalledWith("abc", "host", expect.anything());
});

test("no stored role and no host marker makes the user guest", () => {
    const ctx = makeCtx();
    h.ctx = ctx;
    render(<RoomContent roomId="abc" />);
    expect(h.seat).toHaveBeenCalledWith("abc", true);
    expect(ctx.start).toHaveBeenCalledWith("abc", "guest", expect.anything());
});

test("session role guest wins over the host marker", () => {
    localStorage.setItem("photobooth-host-abc", "true");
    sessionStorage.setItem("photobooth-role-abc", "guest");
    const ctx = makeCtx();
    h.ctx = ctx;
    render(<RoomContent roomId="abc" />);
    expect(h.seat).toHaveBeenCalledWith("abc", true);
    expect(ctx.start).toHaveBeenCalledWith("abc", "guest", expect.anything());
});

test("context role guest wins over the host marker", () => {
    localStorage.setItem("photobooth-host-abc", "true");
    const ctx = makeCtx({ role: "guest" });
    h.ctx = ctx;
    render(<RoomContent roomId="abc" />);
    expect(h.seat).toHaveBeenCalledWith("abc", true);
    expect(ctx.start).toHaveBeenCalledWith("abc", "guest", expect.anything());
});

test("stop is called on unmount", () => {
    const ctx = makeCtx({ role: "guest" });
    h.ctx = ctx;
    const { unmount } = render(<RoomContent roomId="abc" />);
    unmount();
    expect(ctx.stop).toHaveBeenCalled();
});

test("warns on disconnect, then dismisses it and shows success on reconnect", () => {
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
    h.ctx = makeCtx({ role: "host", peerStatus: "waiting" });
    const { rerender } = render(<RoomContent roomId="abc" />);
    h.ctx = makeCtx({ role: "host", peerStatus: "connected" });
    rerender(<RoomContent roomId="abc" />);
    expect(h.toast.success).not.toHaveBeenCalledWith("Your partner reconnected", expect.anything());
});
