import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
    const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
    const token = process.env.CLOUDFLARE_TURN_API_TOKEN;

    if (!keyId || !token) {
        console.error("TURN CONFIG ERROR: missing Cloudflare TURN environment variables");
        return NextResponse.json({ error: "TURN is not configured" }, { status: 500 });
    }

    try {
        const response = await fetch(
            `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ ttl: 86400 }),
                cache: "no-store"
            }
        );

        if (!response.ok) {
            console.error("TURN CREDENTIALS ERROR", response.status);
            return NextResponse.json({ error: "Failed to generate TURN credentials" }, { status: 502 });
        }

        const data = await response.json();
        const iceServers = (Array.isArray(data?.iceServers) ? data.iceServers : [])
            .map((server: { urls?: string | string[] }) => ({
                ...server,
                urls: [server.urls ?? []].flat().filter((url: string) => !/:53(\?|$)/.test(url))
            }))
            .filter((server: { urls: string[] }) => server.urls.length > 0);

        return NextResponse.json({ iceServers }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
        console.error("TURN CREDENTIALS ERROR", error instanceof Error ? error.message : "unknown error");
        return NextResponse.json({ error: "Failed to generate TURN credentials" }, { status: 502 });
    }
}
