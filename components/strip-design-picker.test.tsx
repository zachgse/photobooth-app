import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("./photobooth-strip", async (importOriginal) => ({
    ...(await importOriginal<typeof import("./photobooth-strip")>()),
    generatePhotoboothStrip: vi.fn().mockResolvedValue("data:image/png;base64,AAAA"),
}));

import { StripDesignPicker } from "./strip-design-picker";
import { STRIP_DESIGNS, STRIP_DESIGN_STORAGE_KEY } from "./photobooth-strip";

const stored = () => localStorage.getItem(STRIP_DESIGN_STORAGE_KEY);

beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
        removeItem: (k: string) => void data.delete(k),
        clear: () => data.clear(),
    });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

test("Next design and ArrowRight advance the selection", async () => {
    render(<StripDesignPicker />);
    fireEvent.click(screen.getByLabelText("Next design"));
    await waitFor(() => expect(stored()).toBe(STRIP_DESIGNS[1].id));
    const root = (await screen.findByLabelText("Next design")).closest("[tabindex]")!;
    fireEvent.keyDown(root, { key: "ArrowRight" });
    await waitFor(() => expect(stored()).toBe(STRIP_DESIGNS[2].id));
});

test("Previous from the first design wraps to the last", async () => {
    render(<StripDesignPicker />);
    fireEvent.click(screen.getByLabelText("Previous design"));
    await waitFor(() => expect(stored()).toBe(STRIP_DESIGNS[STRIP_DESIGNS.length - 1].id));
});

test("ArrowLeft from the first design wraps and ArrowRight wraps back", async () => {
    render(<StripDesignPicker />);
    const root = screen.getByLabelText("Next design").closest("[tabindex]")!;
    fireEvent.keyDown(root, { key: "ArrowLeft" });
    await waitFor(() => expect(stored()).toBe(STRIP_DESIGNS[STRIP_DESIGNS.length - 1].id));
    const root2 = (await screen.findByLabelText("Next design")).closest("[tabindex]")!;
    fireEvent.keyDown(root2, { key: "ArrowRight" });
    await waitFor(() => expect(stored()).toBe(STRIP_DESIGNS[0].id));
});

test("all design names remain in the DOM", async () => {
    render(<StripDesignPicker />);
    for (const { name } of STRIP_DESIGNS) {
        expect((await screen.findAllByText(name)).length).toBeGreaterThan(0);
    }
    fireEvent.click(screen.getByLabelText("Next design"));
    await waitFor(() => expect(stored()).toBe(STRIP_DESIGNS[1].id));
    for (const { name } of STRIP_DESIGNS) {
        expect((await screen.findAllByText(name)).length).toBeGreaterThan(0);
    }
});
