import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET } from "./route";

const TOKEN = "secret-token-value";

const cloudflareReply = (iceServers: unknown) =>
    ({ ok: true, status: 200, json: async () => ({ iceServers }) }) as Response;

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
    process.env.CLOUDFLARE_TURN_KEY_ID = "key123";
    process.env.CLOUDFLARE_TURN_API_TOKEN = TOKEN;
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.CLOUDFLARE_TURN_KEY_ID;
    delete process.env.CLOUDFLARE_TURN_API_TOKEN;
});

test("returns 500 when env vars are missing", async () => {
    delete process.env.CLOUDFLARE_TURN_API_TOKEN;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const res = await GET();

    expect(res.status).toBe(500);
    expect(fetchMock).not.toHaveBeenCalled();
});

test("returns 502 when Cloudflare responds with an error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 401 }));

    const res = await GET();

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Failed to generate TURN credentials" });
});

test("returns 502 and never leaks the token when fetch throws", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

    const res = await GET();
    const body = await res.text();

    expect(res.status).toBe(502);
    expect(body).not.toContain(TOKEN);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(TOKEN);
});

test("calls Cloudflare with bearer token and ttl", async () => {
    const fetchMock = vi.fn().mockResolvedValue(cloudflareReply([]));
    vi.stubGlobal("fetch", fetchMock);

    await GET();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/key123/credentials/generate-ice-servers");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(init.body)).toEqual({ ttl: 86400 });
});

test("filters port 53 urls only and keeps credentials", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(cloudflareReply([
        { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] },
        {
            urls: [
                "turn:turn.cloudflare.com:3478?transport=udp",
                "turn:turn.cloudflare.com:53",
                "turn:turn.cloudflare.com:53?transport=udp",
                "turns:turn.cloudflare.com:5349?transport=tcp",
                "turns:turn.cloudflare.com:443?transport=tcp"
            ],
            username: "user1",
            credential: "cred1"
        }
    ])));

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(body.iceServers).toEqual([
        { urls: ["stun:stun.cloudflare.com:3478"] },
        {
            urls: [
                "turn:turn.cloudflare.com:3478?transport=udp",
                "turns:turn.cloudflare.com:5349?transport=tcp",
                "turns:turn.cloudflare.com:443?transport=tcp"
            ],
            username: "user1",
            credential: "cred1"
        }
    ]);
});

test("drops entries left with no urls and accepts a string url", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(cloudflareReply([
        { urls: ["stun:stun.cloudflare.com:53"] },
        { urls: "stun:stun.cloudflare.com:53?transport=udp" },
        { urls: "stun:stun.cloudflare.com:3478" },
        {}
    ])));

    const res = await GET();
    const body = await res.json();

    expect(body.iceServers).toEqual([{ urls: ["stun:stun.cloudflare.com:3478"] }]);
});
