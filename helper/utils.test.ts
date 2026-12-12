import { expect, test } from "vitest";
import { captureScreenshot } from "./utils";

test("captureScreenshot returns undefined for null video", () => {
    expect(captureScreenshot(null)).toBeUndefined();
});

test("captureScreenshot returns undefined for a video with no dimensions", () => {
    const video = document.createElement("video");
    expect(captureScreenshot(video)).toBeUndefined();
});
