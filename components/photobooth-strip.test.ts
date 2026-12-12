import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readStoredStripDesign, STRIP_DESIGN_STORAGE_KEY, STRIP_DESIGNS } from "./photobooth-strip";

let store: Record<string, string>;

beforeEach(() => {
    store = {};
    vi.stubGlobal("localStorage", {
        getItem: (key: string) => (key in store ? store[key] : null),
        setItem: (key: string, value: string) => {
            store[key] = value;
        },
    });
});

afterEach(() => vi.unstubAllGlobals());

test("defaults to classic when nothing is stored", () => {
    expect(readStoredStripDesign()).toBe("classic");
});

test("falls back to classic for an invalid stored value", () => {
    localStorage.setItem(STRIP_DESIGN_STORAGE_KEY, "nope");
    expect(readStoredStripDesign()).toBe("classic");
});

test("returns every valid stored design", () => {
    for (const { id } of STRIP_DESIGNS) {
        localStorage.setItem(STRIP_DESIGN_STORAGE_KEY, id);
        expect(readStoredStripDesign()).toBe(id);
    }
});
