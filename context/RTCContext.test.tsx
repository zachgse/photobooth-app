import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import React from "react";

type Listener = { target: { kind: string; name: string }; cb: (snap: unknown) => void; unsub: ReturnType<typeof vi.fn> };

const h = vi.hoisted(() => ({
    listeners: [] as Listener[],
    addDoc: vi.fn(),
    updateDoc: vi.fn(),
}));

vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
    doc: (_db: unknown, _c: string, id: string) => ({ kind: "doc", name: id }),
    collection: (_ref: unknown, name: string) => ({ kind: "col", name }),
    addDoc: (...args: unknown[]) => h.addDoc(...args),
    updateDoc: (...args: unknown[]) => h.updateDoc(...args),
    onSnapshot: (target: { kind: string; name: string }, cb: (snap: unknown) => void) => {
        const unsub = vi.fn();
        h.listeners.push({ target, cb, unsub });
        return unsub;
    },
}));

import { RTCContextProvider, useRTC } from "./RTCContext";

class FakeChannel {
    readyState = "connecting";
    sent: string[] = [];
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: string }) => void) | null = null;
    send(d: string) { this.sent.push(d); }
    close() { this.readyState = "closed"; }
    open() { this.readyState = "open"; this.onopen?.(); }
}

class FakePC {
    static instances: FakePC[] = [];
    channel = new FakeChannel();
    createDataChannel() { return this.channel; }
    connectionState = "new";
    closed = false;
    remote: RTCSessionDescriptionInit | null = null;
    added: unknown[] = [];
    onicecandidate: ((e: { candidate: unknown }) => void) | null = null;
    ontrack: ((e: unknown) => void) | null = null;
    onconnectionstatechange: (() => void) | null = null;
    constructor() {
        FakePC.instances.push(this);
    }
    addTrack() {}
    async createOffer() { return { type: "offer", sdp: "offer-sdp" }; }
    async createAnswer() { return { type: "answer", sdp: "answer-sdp" }; }
    async setLocalDescription() {}
    async setRemoteDescription(d: RTCSessionDescriptionInit) { this.remote = d; }
    async addIceCandidate(c: unknown) { this.added.push(c); }
    close() { this.closed = true; }
    setState(s: string) {
        this.connectionState = s;
        this.onconnectionstatechange?.();
    }
}

class FakeMediaStream {
    constructor(public tracks: unknown[] = []) {}
    getTracks() { return []; }
}

const snap = (data: unknown) => ({ data: () => data, exists: () => true });
const added = (data: unknown) => ({ docChanges: () => [{ type: "added", doc: { data: () => data } }] });
const live = (name: string, kind = "doc") =>
    h.listeners.filter((l) => l.target.name === name && l.target.kind === kind && l.unsub.mock.calls.length === 0);
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const emit = async (l: Listener, s: unknown) => { act(() => l.cb(s)); await flush(); };

const mount = () =>
    renderHook(() => useRTC()!, {
        wrapper: ({ children }) => <RTCContextProvider>{children}</RTCContextProvider>,
    });

const stream = new FakeMediaStream() as unknown as MediaStream;

beforeEach(() => {
    h.listeners.length = 0;
    FakePC.instances.length = 0;
    h.addDoc.mockReset().mockResolvedValue({});
    h.updateDoc.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("RTCPeerConnection", FakePC);
    vi.stubGlobal("MediaStream", FakeMediaStream);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

async function hostWithGuest(result: { current: ReturnType<typeof useRTC> & object }, guestJoin = "g1") {
    act(() => result.current.start("room", "host", stream));
    await flush();
    await emit(live("room")[0], snap({ guestJoin }));
    return FakePC.instances[FakePC.instances.length - 1];
}

test("host creates an offer with sessionId and guestJoin, tags ICE candidates, applies matching answer once", async () => {
    const { result } = mount();
    const pc = await hostWithGuest(result);

    const offer = h.updateDoc.mock.calls[0][1].offer;
    expect(offer.guestJoin).toBe("g1");
    expect(offer.sessionId).toBeTruthy();

    pc.onicecandidate!({ candidate: { toJSON: () => ({ candidate: "c1" }) } });
    expect(h.addDoc.mock.calls[0][0]).toEqual({ kind: "col", name: "offerCandidates" });
    expect(h.addDoc.mock.calls[0][1]).toEqual({ candidate: "c1", sessionId: offer.sessionId });

    const answerListener = live("room").find((l) => l !== live("room")[0])!;
    await emit(answerListener, snap({ answer: { type: "answer", sdp: "x", sessionId: "other" } }));
    expect(pc.remote).toBeNull();
    await emit(answerListener, snap({ answer: { type: "answer", sdp: "x", sessionId: offer.sessionId } }));
    expect(pc.remote).toEqual({ type: "answer", sdp: "x" });
});

test("remote candidates are filtered by sessionId, buffered until remote description, then flushed", async () => {
    const { result } = mount();
    const pc = await hostWithGuest(result);
    const sessionId = h.updateDoc.mock.calls[0][1].offer.sessionId;
    const cands = live("answerCandidates", "col")[0];

    await emit(cands, added({ candidate: "stale", sessionId: "old" }));
    await emit(cands, added({ candidate: "early", sessionId }));
    expect(pc.added).toEqual([]);

    const answerListener = live("room")[1];
    await emit(answerListener, snap({ answer: { type: "answer", sdp: "x", sessionId } }));
    expect(pc.added).toHaveLength(1);
    expect((pc.added[0] as { candidate: string }).candidate).toBe("early");

    await emit(cands, added({ candidate: "late", sessionId }));
    expect(pc.added).toHaveLength(2);
});

test("host renegotiates with a new pc when guestJoin changes, and not for the same guestJoin", async () => {
    const { result } = mount();
    const first = await hostWithGuest(result, "g1");
    const roomListener = live("room")[0];

    await emit(roomListener, snap({ guestJoin: "g1" }));
    expect(FakePC.instances).toHaveLength(1);

    await emit(roomListener, snap({ guestJoin: "g2" }));
    expect(FakePC.instances).toHaveLength(2);
    expect(first.closed).toBe(true);
    const offers = h.updateDoc.mock.calls.map((c) => c[1].offer);
    expect(offers[1].guestJoin).toBe("g2");
    expect(offers[1].sessionId).not.toBe(offers[0].sessionId);
});

test("host renegotiates with the same guestJoin when connection fails", async () => {
    const { result } = mount();
    const first = await hostWithGuest(result, "g1");
    act(() => first.setState("failed"));
    await flush();
    expect(FakePC.instances).toHaveLength(2);
    expect(first.closed).toBe(true);
    expect(h.updateDoc.mock.calls[1][1].offer.guestJoin).toBe("g1");
});

test("guest writes guestJoin, answers only its own new offer, tagging answer and candidates with sessionId", async () => {
    const { result } = mount();
    act(() => result.current.start("room", "guest", stream));
    await flush();
    const guestJoin = h.updateDoc.mock.calls[0][1].guestJoin;
    expect(guestJoin).toBeTruthy();

    const roomListener = live("room")[0];
    await emit(roomListener, snap({ offer: { type: "offer", sdp: "o", sessionId: "s1", guestJoin: "someone-else" } }));
    expect(FakePC.instances).toHaveLength(0);

    const offer = { type: "offer", sdp: "o", sessionId: "s1", guestJoin };
    await emit(roomListener, snap({ offer }));
    expect(FakePC.instances).toHaveLength(1);
    expect(FakePC.instances[0].remote).toEqual({ type: "offer", sdp: "o" });
    expect(h.updateDoc.mock.calls[1][1].answer).toEqual({ type: "answer", sdp: "answer-sdp", sessionId: "s1" });

    FakePC.instances[0].onicecandidate!({ candidate: { toJSON: () => ({ candidate: "g" }) } });
    expect(h.addDoc.mock.calls[0][0]).toEqual({ kind: "col", name: "answerCandidates" });
    expect(h.addDoc.mock.calls[0][1]).toEqual({ candidate: "g", sessionId: "s1" });

    await emit(roomListener, snap({ offer }));
    expect(FakePC.instances).toHaveLength(1);

    await emit(roomListener, snap({ offer: { ...offer, sessionId: "s2" } }));
    expect(FakePC.instances).toHaveLength(2);
    expect(FakePC.instances[0].closed).toBe(true);
});

test("peerStatus: no disconnect before first connect, disconnected after, stream cleared and restored", async () => {
    const { result } = mount();
    const pc = await hostWithGuest(result);
    const remote = new FakeMediaStream() as unknown as MediaStream;

    act(() => pc.setState("disconnected"));
    expect(result.current.peerStatus).toBe("waiting");

    act(() => pc.ontrack!({ streams: [remote], track: {} }));
    act(() => pc.setState("connected"));
    expect(result.current.peerStatus).toBe("connected");
    expect(result.current.remoteStream).toBe(remote);

    act(() => pc.setState("disconnected"));
    expect(result.current.peerStatus).toBe("disconnected");
    expect(result.current.remoteStream).toBeNull();

    act(() => pc.setState("connected"));
    expect(result.current.peerStatus).toBe("connected");
    expect(result.current.remoteStream).toBe(remote);
});

test("replacing a connected pc reports disconnected and ignores stale pc events", async () => {
    const { result } = mount();
    const first = await hostWithGuest(result, "g1");
    act(() => first.setState("connected"));
    expect(result.current.peerStatus).toBe("connected");

    await emit(live("room")[0], snap({ guestJoin: "g2" }));
    expect(result.current.peerStatus).toBe("disconnected");

    act(() => { first.connectionState = "connected"; first.onconnectionstatechange?.(); });
    expect(result.current.peerStatus).toBe("disconnected");

    act(() => FakePC.instances[1].setState("connected"));
    expect(result.current.peerStatus).toBe("connected");
});

test("stop unsubscribes everything, closes the pc and resets to waiting", async () => {
    const { result } = mount();
    const pc = await hostWithGuest(result);
    act(() => pc.setState("connected"));

    act(() => result.current.stop());
    expect(h.listeners.every((l) => l.unsub.mock.calls.length > 0)).toBe(true);
    expect(pc.closed).toBe(true);
    expect(result.current.peerStatus).toBe("waiting");
    expect(result.current.remoteStream).toBeNull();
});

const iceReply = (iceServers: unknown) => ({ ok: true, json: async () => ({ iceServers }) });

test("peer connection uses the fetched ICE servers with a candidate pool", async () => {
    const servers = [{ urls: ["turn:t:3478"], username: "u", credential: "c" }];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(iceReply(servers)));
    const configs: RTCConfiguration[] = [];
    class ConfigPC extends FakePC {
        constructor(config: RTCConfiguration) {
            super();
            configs.push(config);
        }
    }
    vi.stubGlobal("RTCPeerConnection", ConfigPC);
    const { result } = mount();

    await hostWithGuest(result);

    expect(configs[0]).toEqual({ iceServers: servers, iceCandidatePoolSize: 10 });
});

test.each([
    ["fetch rejects", () => vi.fn().mockRejectedValue(new Error("offline"))],
    ["response not ok", () => vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) })],
    ["empty list", () => vi.fn().mockResolvedValue(iceReply([]))],
    ["invalid list", () => vi.fn().mockResolvedValue(iceReply("nope"))]
])("falls back to Google STUN when %s", async (_name, makeFetch) => {
    vi.stubGlobal("fetch", makeFetch());
    vi.spyOn(console, "error").mockImplementation(() => {});
    const configs: RTCConfiguration[] = [];
    class ConfigPC extends FakePC {
        constructor(config: RTCConfiguration) {
            super();
            configs.push(config);
        }
    }
    vi.stubGlobal("RTCPeerConnection", ConfigPC);
    const { result } = mount();

    await hostWithGuest(result);

    expect(configs[0].iceServers).toEqual([
        { urls: ["stun:stun.l.google.com:19302", "stun:stun2.l.google.com:19302"] }
    ]);
});

test("stop during a pending fetch creates no listener or peer connection", async () => {
    let resolveFetch!: (value: unknown) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve) => { resolveFetch = resolve; })));
    const { result } = mount();

    act(() => result.current.start("room", "host", stream));
    act(() => result.current.stop());
    await act(async () => { resolveFetch(iceReply([{ urls: ["stun:a:3478"] }])); });
    await flush();

    expect(h.listeners).toHaveLength(0);
    expect(FakePC.instances).toHaveLength(0);
});

test("a newer start supersedes a pending one", async () => {
    const resolvers: ((value: unknown) => void)[] = [];
    vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve) => { resolvers.push(resolve); })));
    const { result } = mount();

    act(() => result.current.start("room", "host", stream));
    act(() => result.current.start("room", "host", stream));
    await act(async () => { resolvers.forEach((resolve) => resolve(iceReply([{ urls: ["stun:a:3478"] }]))); });
    await flush();

    expect(live("room")).toHaveLength(1);
});

test("local mute state is sent on open and on change, never before open", async () => {
    const { result } = mount();
    const pc = await hostWithGuest(result);
    act(() => result.current.setLocalMuted(true));
    expect(pc.channel.sent).toEqual([]);
    act(() => pc.channel.open());
    expect(pc.channel.sent).toEqual([JSON.stringify({ muted: true })]);
    act(() => result.current.setLocalMuted(false));
    expect(pc.channel.sent[1]).toBe(JSON.stringify({ muted: false }));
});

test("remoteMuted survives disconnected and reconnect on the same negotiation, reset only by failed", async () => {
    const { result } = mount();
    const pc = await hostWithGuest(result);
    act(() => pc.channel.onmessage?.({ data: JSON.stringify({ muted: true }) }));
    act(() => pc.setState("connected"));
    act(() => pc.setState("disconnected"));
    expect(result.current.remoteMuted).toBe(true);
    act(() => pc.setState("connected"));
    expect(result.current.remoteMuted).toBe(true);
    act(() => pc.setState("failed"));
    expect(result.current.remoteMuted).toBe(false);
});

test("remoteMuted follows valid messages, resets on failed, and ignores stale channels", async () => {
    const { result } = mount();
    const first = await hostWithGuest(result, "g1");
    act(() => first.channel.onmessage?.({ data: JSON.stringify({ muted: true }) }));
    expect(result.current.remoteMuted).toBe(true);
    act(() => first.channel.onmessage?.({ data: "not json" }));
    act(() => first.channel.onmessage?.({ data: JSON.stringify({ muted: "yes" }) }));
    expect(result.current.remoteMuted).toBe(true);
    act(() => first.setState("failed"));
    expect(result.current.remoteMuted).toBe(false);
    await emit(live("room")[0], snap({ guestJoin: "g2" }));
    act(() => first.channel.onmessage?.({ data: JSON.stringify({ muted: true }) }));
    expect(result.current.remoteMuted).toBe(false);
});
