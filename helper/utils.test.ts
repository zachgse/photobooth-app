import { afterEach, expect, test, vi } from "vitest";
import { captureScreenshot } from "./utils";

afterEach(() => {
    vi.restoreAllMocks();
});

const makeVideo = (overrides: Partial<HTMLVideoElement> = {}) =>
    ({ readyState: 4, videoWidth: 640, videoHeight: 480, ...overrides }) as HTMLVideoElement;

const mockCanvas = (dataUrl: string) => {
    const ctx = { translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn() };
    const canvas = {
        width: 0,
        height: 0,
        getContext: vi.fn(() => ctx),
        toDataURL: vi.fn(() => dataUrl),
    };
    vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);
    return canvas;
};

test("returns undefined for a null video", () => {
    expect(captureScreenshot(null)).toBeUndefined();
});

test("returns undefined when the video is not ready", () => {
    expect(captureScreenshot(makeVideo({ readyState: 1 }))).toBeUndefined();
});

test("returns undefined when the video has no dimensions", () => {
    expect(captureScreenshot(makeVideo({ videoWidth: 0 }))).toBeUndefined();
    expect(captureScreenshot(makeVideo({ videoHeight: 0 }))).toBeUndefined();
});

test("returns the JPEG data URL and releases the canvas", () => {
    const canvas = mockCanvas("data:image/jpeg;base64,AAAA");
    expect(captureScreenshot(makeVideo())).toBe("data:image/jpeg;base64,AAAA");
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
});

test("returns undefined when the canvas yields an empty data URL", () => {
    const canvas = mockCanvas("data:,");
    expect(captureScreenshot(makeVideo())).toBeUndefined();
    expect(canvas.width).toBe(0);
});
