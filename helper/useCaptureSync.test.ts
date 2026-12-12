import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderHook, cleanup } from "@testing-library/react";

type Handler = (snap: { data: () => Record<string, unknown> }) => void;
let handler: Handler;
const subscribe = vi.fn();

vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
    doc: () => ({}),
    onSnapshot: (_ref: unknown, _opts: unknown, cb: Handler) => {
        handler = cb;
        subscribe();
        return () => {};
    },
}));

import { useCaptureSync } from "./useCaptureSync";

type Role = "host" | "guest" | null;

const makeProps = () => ({
    roomId: "R",
    getServerTime: () => 1000,
    capture: vi.fn(),
    onCountdownChange: vi.fn(),
    onLoading: vi.fn(),
    onCaptureResult: vi.fn(),
});

const setup = (role: Role = "host") => {
    const props = makeProps();
    const utils = renderHook(
        ({ r }: { r: Role }) => useCaptureSync({ ...props, role: r }),
        { initialProps: { r: role } }
    );
    return { props, ...utils };
};

const snap = (data: Record<string, unknown>) => ({ data: () => data });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

test("reports results on the initial snapshot with initial=true", () => {
    const { props } = setup();
    handler(snap({ captures: { c1: { result: "ok" }, c2: { result: "failed" } } }));
    expect(props.onCaptureResult).toHaveBeenCalledTimes(2);
    expect(props.onCaptureResult).toHaveBeenCalledWith("c1", "ok", true);
    expect(props.onCaptureResult).toHaveBeenCalledWith("c2", "failed", true);
});

test("reports later new results with initial=false", () => {
    const { props } = setup();
    handler(snap({}));
    handler(snap({ captures: { c1: { host: true, guest: true, result: "ok" } } }));
    expect(props.onCaptureResult).toHaveBeenCalledTimes(1);
    expect(props.onCaptureResult).toHaveBeenCalledWith("c1", "ok", false);
});

test("does not report the same result again", () => {
    const { props } = setup();
    handler(snap({ captures: { c1: { result: "ok" } } }));
    handler(snap({ captures: { c1: { result: "ok" } } }));
    handler(snap({ captures: { c1: { result: "ok" }, c2: { result: "failed" } } }));
    expect(props.onCaptureResult).toHaveBeenCalledTimes(2);
    expect(props.onCaptureResult).toHaveBeenNthCalledWith(2, "c2", "failed", false);
});

test("ignores entries without a result", () => {
    const { props } = setup();
    handler(snap({ captures: { c1: { host: true }, c2: { host: true, guest: true } } }));
    handler(snap({ captures: { c1: { host: true, guest: true } } }));
    expect(props.onCaptureResult).not.toHaveBeenCalled();
});

test("a result change from ok to retaken is reported exactly once", () => {
    const { props } = setup();
    handler(snap({}));
    handler(snap({ captures: { c1: { result: "ok" } } }));
    handler(snap({ captures: { c1: { result: "retaken" } } }));
    handler(snap({ captures: { c1: { result: "retaken", seen: { host: true } } } }));
    expect(props.onCaptureResult).toHaveBeenCalledTimes(2);
    expect(props.onCaptureResult).toHaveBeenNthCalledWith(1, "c1", "ok", false);
    expect(props.onCaptureResult).toHaveBeenNthCalledWith(2, "c1", "retaken", false);
});

test("an initial retaken result is reported with initial=true", () => {
    const { props } = setup();
    handler(snap({ captures: { c1: { result: "retaken" } } }));
    expect(props.onCaptureResult).toHaveBeenCalledTimes(1);
    expect(props.onCaptureResult).toHaveBeenCalledWith("c1", "retaken", true);
});

test("every retaken entry in the initial snapshot is reported", () => {
    const { props } = setup();
    handler(snap({ captures: { c1: { result: "retaken" }, c2: { result: "retaken" }, c3: { result: "ok" } } }));
    expect(props.onCaptureResult).toHaveBeenCalledTimes(3);
    expect(props.onCaptureResult).toHaveBeenCalledWith("c1", "retaken", true);
    expect(props.onCaptureResult).toHaveBeenCalledWith("c2", "retaken", true);
    expect(props.onCaptureResult).toHaveBeenCalledWith("c3", "ok", true);
});

test("resubscribing reports the current results again", () => {
    const { props, rerender } = setup("host");
    handler(snap({ captures: { c1: { result: "ok" } } }));
    expect(props.onCaptureResult).toHaveBeenCalledTimes(1);
    rerender({ r: "guest" });
    expect(subscribe).toHaveBeenCalledTimes(2);
    handler(snap({ captures: { c1: { result: "ok" } } }));
    expect(props.onCaptureResult).toHaveBeenCalledTimes(2);
    expect(props.onCaptureResult).toHaveBeenLastCalledWith("c1", "ok", true);
});

test("does not subscribe while the role is null", () => {
    setup(null);
    expect(subscribe).not.toHaveBeenCalled();
});

test("subscribes once when the role resolves", () => {
    const { props, rerender } = setup(null);
    expect(subscribe).not.toHaveBeenCalled();
    rerender({ r: "host" });
    expect(subscribe).toHaveBeenCalledTimes(1);
    handler(snap({ captures: { c1: { result: "ok" } } }));
    expect(props.onCaptureResult).toHaveBeenCalledWith("c1", "ok", true);
});

test("ignores the capture event present on the first snapshot", () => {
    const { props } = setup();
    const data = { captureEvent: { id: "e1", captureAt: 500 } };
    handler(snap(data));
    handler(snap(data));
    expect(props.capture).not.toHaveBeenCalled();
});

test("passes the capture event id to capture", () => {
    const { props } = setup();
    handler(snap({}));
    handler(snap({ captureEvent: { id: "evt1", captureAt: 500 } }));
    expect(props.capture).toHaveBeenCalledWith("evt1");
});

test("shows the countdown before the capture time and captures once", () => {
    vi.useFakeTimers();
    let now = 0;
    const props = { ...makeProps(), getServerTime: () => now };
    renderHook(() => useCaptureSync({ ...props, role: "host" }));
    handler(snap({}));
    handler(snap({ captureEvent: { id: "e2", captureAt: 3000 } }));
    expect(props.onCountdownChange).toHaveBeenLastCalledWith(3);
    expect(props.capture).not.toHaveBeenCalled();
    now = 3000;
    vi.advanceTimersByTime(3000);
    expect(props.onCountdownChange).toHaveBeenLastCalledWith(null);
    expect(props.capture).toHaveBeenCalledTimes(1);
    expect(props.capture).toHaveBeenCalledWith("e2");
    vi.useRealTimers();
});
