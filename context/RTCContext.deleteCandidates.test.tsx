import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import React from "react";

type Listener = { target: { kind: string; name: string }; cb: (snap: unknown) => void };
type Batch = { deletes: unknown[]; commit: ReturnType<typeof vi.fn> };

const h = vi.hoisted(() => ({
    listeners: [] as Listener[],
    batches: [] as Batch[],
    docsByCollection: {} as Record<string, { ref: unknown; data: () => { sessionId?: string } }[]>,
    getDocsError: null as Error | null,
}));

vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
    doc: (_db: unknown, _c: string, id: string) => ({ kind: "doc", name: id }),
    collection: (_ref: unknown, name: string) => ({ kind: "col", name }),
    addDoc: vi.fn().mockResolvedValue({}),
    updateDoc: vi.fn().mockResolvedValue(undefined),
    getDocs: async (target: { name: string }) => {
        if (h.getDocsError) throw h.getDocsError;
        return { docs: h.docsByCollection[target.name] ?? [] };
    },
    writeBatch: () => {
        const batch: Batch = {
            deletes: [],
            commit: vi.fn().mockResolvedValue(undefined),
        };
        (batch as unknown as { delete: (ref: unknown) => void }).delete = (ref) => {
            batch.deletes.push(ref);
        };
        h.batches.push(batch);
        return batch;
    },
    onSnapshot: (target: { kind: string; name: string }, cb: (snap: unknown) => void) => {
        h.listeners.push({ target, cb });
        return vi.fn();
    },
}));

import { RTCContextProvider, useRTC } from "./RTCContext";

class FakePC {
    static instances: FakePC[] = [];
    onicecandidate: unknown = null;
    ontrack: unknown = null;
    onconnectionstatechange: (() => void) | null = null;
    connectionState = "new";
    constructor() {
        FakePC.instances.push(this);
    }
    addTrack() {}
    createDataChannel() { return { close() {}, send() {}, onopen: null, onmessage: null }; }
    async createOffer() { return { type: "offer", sdp: "o" }; }
    async setLocalDescription() {}
    close() {}
}

const makeDocs = (n: number, sessionOf: (i: number) => string | undefined = () => undefined) =>
    Array.from({ length: n }, (_, i) => ({ ref: { id: i }, data: () => ({ sessionId: sessionOf(i) }) }));

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

const stream = { getTracks: () => [] } as unknown as MediaStream;

async function startHost() {
    const { result } = renderHook(() => useRTC()!, {
        wrapper: ({ children }) => <RTCContextProvider>{children}</RTCContextProvider>,
    });
    act(() => result.current.start("room", "host", stream));
    await flush();
    act(() => h.listeners[0].cb({ data: () => ({ guestJoin: "g1" }) }));
    await flush();
    h.batches.length = 0;
    return FakePC.instances[0];
}

beforeEach(() => {
    h.listeners.length = 0;
    h.batches.length = 0;
    h.docsByCollection = {};
    h.getDocsError = null;
    FakePC.instances.length = 0;
    vi.stubGlobal("RTCPeerConnection", FakePC);
    vi.stubGlobal("crypto", { randomUUID: () => "session-1" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

test("no batch is committed when there are no candidate docs", async () => {
    const pc = await startHost();
    pc.connectionState = "failed";
    pc.onconnectionstatechange!();
    await flush();
    expect(h.batches).toHaveLength(0);
});

test("1201 matching docs are deleted in chunks of at most 500, all committed", async () => {
    const pc = await startHost();
    h.docsByCollection.offerCandidates = makeDocs(1201, () => "session-1");
    pc.connectionState = "disconnected";
    pc.onconnectionstatechange!();
    await flush();

    expect(h.batches.map((b) => b.deletes.length)).toEqual([500, 500, 201]);
    h.batches.forEach((b) => expect(b.commit).toHaveBeenCalledTimes(1));
    const ids = h.batches.flatMap((b) => b.deletes.map((r) => (r as { id: number }).id));
    expect(new Set(ids).size).toBe(1201);
});

test("with a sessionId only docs of that session are deleted", async () => {
    const pc = await startHost();
    h.docsByCollection.offerCandidates = makeDocs(5, (i) => (i % 2 === 0 ? "session-1" : "old"));
    pc.connectionState = "disconnected";
    pc.onconnectionstatechange!();
    await flush();

    const ids = h.batches.flatMap((b) => b.deletes.map((r) => (r as { id: number }).id));
    expect(ids).toEqual([0, 2, 4]);
});

test("a failing read is caught and logged", async () => {
    const pc = await startHost();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("boom");
    h.getDocsError = failure;
    pc.connectionState = "failed";
    pc.onconnectionstatechange!();
    await flush();

    expect(error).toHaveBeenCalledWith("ICE CANDIDATES DELETE ERROR", failure);
});

test("a failing commit is caught and logged", async () => {
    const pc = await startHost();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    h.docsByCollection.offerCandidates = makeDocs(3, () => "session-1");
    pc.connectionState = "failed";
    const failure = new Error("commit failed");
    const original = h.batches.push.bind(h.batches);
    h.batches.push = (...items: Batch[]) => {
        items.forEach((b) => b.commit.mockRejectedValue(failure));
        return original(...items);
    };
    pc.onconnectionstatechange!();
    await flush();

    expect(error).toHaveBeenCalledWith("ICE CANDIDATES DELETE ERROR", failure);
});
