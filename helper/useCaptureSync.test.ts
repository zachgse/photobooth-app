import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderHook, cleanup } from "@testing-library/react";

type Handler = (snap: { data: () => Record<string, unknown> }) => void;
let handler: Handler;

vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("@/components/toast", () => ({
    customToast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
    TOAST_IDS: { RETAKE: "r", CAPTURE: "c", CONNECTION: "n", CREATE: "x" },
}));
vi.mock("firebase/firestore", () => ({
    doc: () => ({}),
    onSnapshot: (_ref: unknown, _opts: unknown, cb: Handler) => {
        handler = cb;
        return () => {};
    },
}));

import { useCaptureSync } from "./useCaptureSync";

const setup = () => {
    const props = {
        roomId: "R",
        role: "host" as const,
        getServerTime: () => 1000,
        capture: vi.fn(),
        onCountdownChange: vi.fn(),
        onRetake: vi.fn(),
        onLoading: vi.fn(),
        onCaptureFail: vi.fn(),
    };
    renderHook(() => useCaptureSync(props));
    return props;
};
const snap = (data: Record<string, unknown>) => ({ data: () => data });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

test("ignores captureFailEvent present on the first snapshot", () => {
    const p = setup();
    handler(snap({ captureFailEvent: { id: "f1", captureId: "c1" } }));
    handler(snap({ captureFailEvent: { id: "f1", captureId: "c1" } }));
    expect(p.onCaptureFail).not.toHaveBeenCalled();
});

test("calls onCaptureFail once for a new captureFailEvent", () => {
    const p = setup();
    handler(snap({ captureFailEvent: { id: "f1", captureId: "c1" } }));
    handler(snap({ captureFailEvent: { id: "f2", captureId: "c2" } }));
    handler(snap({ captureFailEvent: { id: "f2", captureId: "c2" } }));
    expect(p.onCaptureFail).toHaveBeenCalledTimes(1);
    expect(p.onCaptureFail).toHaveBeenCalledWith("c2");
});

test("passes the capture event id to capture", () => {
    const p = setup();
    handler(snap({}));
    handler(snap({ captureEvent: { id: "evt1", captureAt: 500 } }));
    expect(p.capture).toHaveBeenCalledWith("evt1");
});
