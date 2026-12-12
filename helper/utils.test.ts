import { expect, test } from "vitest";
import { captureScreenshot, hashToken } from "./utils";

test("hashToken returns the SHA-256 hex digest", async () => {
    expect(await hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("hashToken is deterministic and differs per input", async () => {
    expect(await hashToken("a")).toBe(await hashToken("a"));
    expect(await hashToken("a")).not.toBe(await hashToken("b"));
});

test("captureScreenshot returns undefined for null video", () => {
    expect(captureScreenshot(null)).toBeUndefined();
});

test("captureScreenshot returns undefined for a video with no dimensions", () => {
    const video = document.createElement("video");
    expect(captureScreenshot(video)).toBeUndefined();
});
