import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";

const h = vi.hoisted(() => ({
    ctx: null as unknown,
    seat: vi.fn((): "host" | "guest" | null => null),
    updateDoc: vi.fn(() => Promise.resolve()),
    getDoc: vi.fn(),
    runTransaction: vi.fn(),
    txUpdate: vi.fn(),
    replace: vi.fn(),
    router: null as unknown,
    seatCb: null as null | ((s: { exists: () => boolean }) => void),
    snapCb: null as null | ((s: { exists: () => boolean; data: () => unknown }) => void),
    synced: true,
    toast: {
        update: vi.fn(),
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
            return <div data-testid="webcam" />;
        }),
    };
});
vi.mock("@/context/RTCContext", () => ({ useRTC: () => h.ctx }));
vi.mock("@/components/toast", () => ({
    customToast: h.toast,
    TOAST_IDS: {
        JOIN: "join",
        WAITING: "waiting",
        RECONNECT: "reconnect",
        TRANSFER: "transfer",
    },
}));
vi.mock("@/lib/firebase", () => ({ db: {}, rtdb: {}, auth: {} }));
vi.mock("firebase/firestore", () => ({
    doc: () => ({}),
    getDoc: (...args: unknown[]) => h.getDoc(...args),
    onSnapshot: (_ref: unknown, cb: (s: { exists: () => boolean; data: () => unknown }) => void) => {
        h.snapCb = cb;
        return () => {};
    },
    updateDoc: h.updateDoc,
    runTransaction: (...args: unknown[]) => h.runTransaction(...args),
}));
vi.mock("firebase/database", () => ({
    ref: (_db: unknown, path: string) => ({ path }),
    onValue: (_ref: unknown, cb: (s: { exists: () => boolean }) => void) => {
        h.seatCb = cb;
        return () => {};
    },
}));
vi.mock("@/helper/useServerClock", () => ({
    useServerClock: () => ({ isSynced: h.synced, getServerTime: () => 0 }),
}));
vi.mock("@/helper/useCaptureSync", () => ({ useCaptureSync: () => {} }));
vi.mock("@/helper/useRoomSeat", () => ({ useRoomSeat: h.seat }));
vi.mock("@/helper/utils", () => ({ captureScreenshot: () => null }));
vi.mock("../../../../components/timer", () => ({ Timer: () => null }));
vi.mock("../../../../components/photobooth-strip", () => ({ generatePhotoboothStrip: vi.fn(), readStoredStripDesign: vi.fn(() => "classic") }));
vi.mock("../../../../components/strip-design-picker", () => ({ StripDesignPicker: () => null }));
vi.mock("./generated-photo", () => ({ default: () => null }));

import RoomContent from "./room-content";

const clickContinue = () => fireEvent.click(screen.getByText("Continue"));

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
    h.runTransaction.mockReset();
    h.txUpdate.mockReset();
    h.replace.mockClear();
    Object.values(h.toast).forEach((f) => f.mockClear());
    h.ctx = makeCtx();
    h.seatCb = null;
    h.snapCb = null;
    h.synced = true;
});

afterEach(cleanup);

test("role comes from useRoomSeat with the room id", () => {
    h.seat.mockReturnValue("host");
    render(<RoomContent roomId="abc" />);
    expect(h.seat).toHaveBeenCalledWith("abc");
});

test("does not start or write clock sync while no seat is claimed", () => {
    const ctx = makeCtx();
    h.ctx = ctx;
    render(<RoomContent roomId="abc" />);
    expect(ctx.start).not.toHaveBeenCalled();
    expect(ctx.setRole).not.toHaveBeenCalled();
    expect(h.updateDoc).not.toHaveBeenCalled();
});

test("host param in the URL is ignored", () => {
    window.history.replaceState({}, "", "/room/abc?host=secret");
    h.seat.mockReturnValue("guest");
    render(<RoomContent roomId="abc" />);
    expect(h.replace).not.toHaveBeenCalled();
    expect(localStorage.getItem("photobooth-host-token-abc")).toBeNull();
});

test("starts with the claimed role and sets it on the context", () => {
    h.seat.mockReturnValue("guest");
    const ctx = makeCtx();
    h.ctx = ctx;
    render(<RoomContent roomId="abc" />);
    expect(ctx.start).not.toHaveBeenCalled();
    clickContinue();
    expect(ctx.start).toHaveBeenCalledWith("abc", "guest", expect.anything());
    expect(ctx.setRole).toHaveBeenCalledWith("guest");
});

test("starts once the seat hook returns a role after being null", () => {
    const ctx = makeCtx();
    h.ctx = ctx;
    const { rerender } = render(<RoomContent roomId="abc" />);
    clickContinue();
    expect(ctx.start).not.toHaveBeenCalled();
    h.seat.mockReturnValue("host");
    rerender(<RoomContent roomId="abc" />);
    expect(ctx.start).toHaveBeenCalledWith("abc", "host", expect.anything());
});

test("no copy host link button for either role", () => {
    for (const role of ["host", "guest"] as const) {
        h.seat.mockReturnValue(role);
        render(<RoomContent roomId="abc" />);
        expect(screen.queryByText("Copy host link")).toBeNull();
        cleanup();
    }
});

test.each(["host", "guest"] as const)("%s sees the join toast once a seat is claimed", async (role) => {
    render(<RoomContent roomId="abc" />);
    expect(h.toast.success).not.toHaveBeenCalledWith("You have joined the session", expect.anything());
    cleanup();
    h.seat.mockReturnValue(role);
    render(<RoomContent roomId="abc" />);
    await waitFor(() =>
        expect(h.toast.success).toHaveBeenCalledWith("You have joined the session", expect.anything())
    );
});

test("shows the Choose your strip heading when there are no photos", async () => {
    h.seat.mockReturnValue("host");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(screen.getByText("Choose your strip")).toBeTruthy());
});

test("stop is called on unmount", () => {
    h.seat.mockReturnValue("guest");
    const ctx = makeCtx({ role: "guest" });
    h.ctx = ctx;
    const { unmount } = render(<RoomContent roomId="abc" />);
    clickContinue();
    unmount();
    expect(ctx.stop).toHaveBeenCalled();
});

test("shows a reconnect toast only after a disconnect", () => {
    h.seat.mockReturnValue("host");
    h.ctx = makeCtx({ role: "host", peerStatus: "connected" });
    const { rerender } = render(<RoomContent roomId="abc" />);
    h.ctx = makeCtx({ role: "host", peerStatus: "disconnected" });
    rerender(<RoomContent roomId="abc" />);
    expect(h.toast.success).not.toHaveBeenCalledWith("Other user reconnected", expect.anything());
    h.ctx = makeCtx({ role: "host", peerStatus: "connected" });
    rerender(<RoomContent roomId="abc" />);
    expect(h.toast.success).toHaveBeenCalledWith("Other user reconnected", { toastId: "reconnect", autoClose: 3000 });
});

test("no reconnect toast when first connecting from waiting", () => {
    h.seat.mockReturnValue("host");
    h.ctx = makeCtx({ role: "host", peerStatus: "waiting" });
    const { rerender } = render(<RoomContent roomId="abc" />);
    h.ctx = makeCtx({ role: "host", peerStatus: "connected" });
    rerender(<RoomContent roomId="abc" />);
    expect(h.toast.success).not.toHaveBeenCalledWith("Other user reconnected", expect.anything());
});

const lastStatus = () => h.toast.update.mock.calls.at(-1)?.slice(0, 3);
const setSeated = (seated: boolean) => act(() => h.seatCb?.({ exists: () => seated }));
const setClock = (host: boolean, guest: boolean) =>
    act(() => h.snapCb?.({ exists: () => true, data: () => ({ clockSync: { host, guest } }) }));

test("status: no role is Preparing", () => {
    render(<RoomContent roomId="abc" />);
    expect(lastStatus()).toEqual(["waiting", "Preparing the photobooth", "info"]);
});

test("status: host before Continue is Preparing", () => {
    h.seat.mockReturnValue("host");
    render(<RoomContent roomId="abc" />);
    expect(lastStatus()).toEqual(["waiting", "Preparing the photobooth", "info"]);
});

test("status: host with empty other seat waits for guest", () => {
    h.seat.mockReturnValue("host");
    render(<RoomContent roomId="abc" />);
    clickContinue();
    setSeated(false);
    expect(lastStatus()).toEqual(["waiting", "Waiting for guest", "info"]);
});

test("status: host with empty seat and disconnected peer warns", () => {
    h.seat.mockReturnValue("host");
    h.ctx = makeCtx({ role: "host", peerStatus: "disconnected" });
    render(<RoomContent roomId="abc" />);
    clickContinue();
    setSeated(false);
    expect(lastStatus()).toEqual([
        "waiting",
        "Other user has been disconnected. Waiting for the guest to join",
        "warning",
    ]);
});

test("status: host with seated guest not connected says guest is choosing", () => {
    h.seat.mockReturnValue("host");
    render(<RoomContent roomId="abc" />);
    clickContinue();
    setSeated(true);
    expect(lastStatus()).toEqual(["waiting", "Guest is choosing photobooth strip", "info"]);
});

test("status: host connected but clock not synced is Preparing", () => {
    h.seat.mockReturnValue("host");
    h.ctx = makeCtx({ role: "host", peerStatus: "connected" });
    render(<RoomContent roomId="abc" />);
    clickContinue();
    setSeated(true);
    expect(lastStatus()).toEqual(["waiting", "Preparing the photobooth", "info"]);
});

test("status: guest is Joining, or warns when disconnected", () => {
    h.seat.mockReturnValue("guest");
    h.ctx = makeCtx({ role: "guest", peerStatus: "waiting" });
    const { rerender } = render(<RoomContent roomId="abc" />);
    expect(lastStatus()).toEqual(["waiting", "Joining photobooth", "info"]);
    h.ctx = makeCtx({ role: "guest", peerStatus: "disconnected" });
    rerender(<RoomContent roomId="abc" />);
    expect(lastStatus()).toEqual([
        "waiting",
        "Other user has been disconnected. Waiting for them to reconnect",
        "warning",
    ]);
});

test("status toast is dismissed once capture is possible and on unmount", () => {
    h.seat.mockReturnValue("host");
    h.ctx = makeCtx({ role: "host", peerStatus: "connected" });
    const { unmount } = render(<RoomContent roomId="abc" />);
    clickContinue();
    h.toast.dismiss.mockClear();
    setClock(true, true);
    expect(h.toast.dismiss).toHaveBeenCalledWith("waiting");
    h.toast.dismiss.mockClear();
    unmount();
    expect(h.toast.dismiss).toHaveBeenCalledWith("waiting");
});

test("shows the strip picker first without mounting the webcam", async () => {
    h.seat.mockReturnValue("host");
    render(<RoomContent roomId="abc" />);
    await waitFor(() => expect(screen.getByText("Choose your strip")).toBeTruthy());
    expect(screen.getByText("Continue")).toBeTruthy();
    expect(screen.queryByTestId("webcam")).toBeNull();
});

test("Continue reveals the camera UI and hides the picker", () => {
    h.seat.mockReturnValue("host");
    render(<RoomContent roomId="abc" />);
    clickContinue();
    expect(screen.getByTestId("webcam")).toBeTruthy();
    expect(screen.queryByText("Choose your strip")).toBeNull();
    expect(screen.queryByText("Continue")).toBeNull();
});

test("restored photos skip the strip picker", async () => {
    sessionStorage.setItem("photobooth-photos-abc", JSON.stringify([{ captureId: "c1", local: "a", remote: "b" }]));
    sessionStorage.setItem("photobooth-saved-at-abc", String(Date.now()));
    h.seat.mockReturnValue("host");
    render(<RoomContent roomId="abc" />);
    expect(await screen.findByTestId("webcam")).toBeTruthy();
    expect(screen.queryByText("Choose your strip")).toBeNull();
});
