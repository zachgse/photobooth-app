import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";

const h = vi.hoisted(() => ({
    ctx: null as unknown,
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
vi.mock("@/helper/useGuestSeat", () => ({ useGuestSeat: () => true }));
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

beforeEach(() => {
    sessionStorage.clear();
    Object.values(h.toast).forEach((f) => f.mockClear());
});

afterEach(cleanup);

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
