import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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

const names = STRIP_DESIGNS.map(({ name }) => name);
const last = STRIP_DESIGNS.length - 1;
const stored = () => STRIP_DESIGNS.findIndex(({ id }) => id === store[STRIP_DESIGN_STORAGE_KEY]);
const selectedName = () => names.find(isHighlighted);
const sideCard = (label: string) => screen.getByLabelText(label).parentElement as HTMLElement;

test("each design name appears once and only one is highlighted", () => {
    render(<StripDesignPicker />);
    for (const name of names) expect(screen.getAllByText(name)).toHaveLength(1);
    expect(names.filter(isHighlighted)).toHaveLength(1);
});

test("first design has the last design on its left", () => {
    render(<StripDesignPicker />);
    expect(within(sideCard("Previous design")).getByText(names[last])).toBeTruthy();
    expect(within(sideCard("Next design")).getByText(names[1])).toBeTruthy();
});

test("last design has the first design on its right", () => {
    store[STRIP_DESIGN_STORAGE_KEY] = STRIP_DESIGNS[last].id;
    render(<StripDesignPicker />);
    expect(within(sideCard("Next design")).getByText(names[0])).toBeTruthy();
    expect(within(sideCard("Previous design")).getByText(names[last - 1])).toBeTruthy();
});

test("arrows select the next and previous design and wrap", () => {
    render(<StripDesignPicker />);
    fireEvent.click(screen.getByLabelText("Next design"));
    expect(stored()).toBe(1);
    expect(selectedName()).toBe(names[1]);
    fireEvent.click(screen.getByLabelText("Previous design"));
    expect(stored()).toBe(0);
    fireEvent.click(screen.getByLabelText("Previous design"));
    expect(stored()).toBe(last);
    expect(selectedName()).toBe(names[last]);
    fireEvent.click(screen.getByLabelText("Next design"));
    expect(stored()).toBe(0);
});

test("clicking a side card selects it", () => {
    render(<StripDesignPicker />);
    fireEvent.click(within(sideCard("Next design")).getByText(names[1]));
    expect(stored()).toBe(1);
    fireEvent.click(within(sideCard("Previous design")).getByText(names[0]));
    expect(stored()).toBe(0);
});

test("arrow keys select the previous and next design", () => {
    const { container } = render(<StripDesignPicker />);
    const root = container.firstElementChild as HTMLElement;
    fireEvent.keyDown(root, { key: "ArrowRight" });
    expect(stored()).toBe(1);
    fireEvent.keyDown(root, { key: "ArrowLeft" });
    fireEvent.keyDown(root, { key: "ArrowLeft" });
    expect(stored()).toBe(last);
    fireEvent.keyDown(root, { key: "Enter" });
    expect(stored()).toBe(last);
});

const swipe = (root: HTMLElement, delta: number) => {
    fireEvent.touchStart(root, { touches: [{ clientX: 200 }] });
    fireEvent.touchEnd(root, { changedTouches: [{ clientX: 200 + delta }] });
};

test("swiping more than 40px selects a neighbour", () => {
    const { container } = render(<StripDesignPicker />);
    const root = container.firstElementChild as HTMLElement;
    swipe(root, -80);
    expect(stored()).toBe(1);
    swipe(root, 80);
    expect(stored()).toBe(0);
    swipe(root, 80);
    expect(stored()).toBe(last);
});

test("swiping 40px or less changes nothing", () => {
    const { container } = render(<StripDesignPicker />);
    const root = container.firstElementChild as HTMLElement;
    swipe(root, 40);
    swipe(root, -40);
    swipe(root, 10);
    expect(store[STRIP_DESIGN_STORAGE_KEY]).toBeUndefined();
    expect(selectedName()).toBe(names[0]);
});
