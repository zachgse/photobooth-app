import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";

vi.mock("./photobooth-strip", async () => {
    const actual = await vi.importActual<typeof import("./photobooth-strip")>("./photobooth-strip");
    return { ...actual, generatePhotoboothStrip: vi.fn(() => Promise.resolve("data:image/png;base64,AAAA")) };
});

import { StripDesignPicker } from "./strip-design-picker";
import { STRIP_DESIGNS, STRIP_DESIGN_STORAGE_KEY } from "./photobooth-strip";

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

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

const isHighlighted = (name: string) => screen.getByText(name).className.includes("font-bold");

test("renders all design names", () => {
    render(<StripDesignPicker />);
    expect(STRIP_DESIGNS).toHaveLength(6);
    for (const { name } of STRIP_DESIGNS) expect(screen.getByText(name)).toBeTruthy();
});

test("highlights the stored design", () => {
    store[STRIP_DESIGN_STORAGE_KEY] = "lavender";
    render(<StripDesignPicker />);
    for (const { id, name } of STRIP_DESIGNS) expect(isHighlighted(name)).toBe(id === "lavender");
});

test("clicking a design stores it and highlights it", () => {
    render(<StripDesignPicker />);
    fireEvent.click(screen.getByText("Lavender Dreams"));
    expect(store[STRIP_DESIGN_STORAGE_KEY]).toBe("lavender");
    expect(isHighlighted("Lavender Dreams")).toBe(true);
    expect(isHighlighted("Baby Blue")).toBe(false);
});
