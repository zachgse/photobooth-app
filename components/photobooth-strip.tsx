import { CapturedPair } from "../app/room/[roomId]/_components/room-content";

export type StripDesignId = "classic" | "mint" | "strawberry" | "chick" | "lavender" | "peach";

export const STRIP_DESIGNS: { id: StripDesignId; name: string }[] = [
    { id: "classic", name: "Baby Blue" },
    { id: "mint", name: "Mint Friends" },
    { id: "strawberry", name: "Strawberry Cake" },
    { id: "chick", name: "Little Chicks" },
    { id: "lavender", name: "Lavender Dreams" },
    { id: "peach", name: "Peach Blossom" },
];

export const STRIP_DESIGN_STORAGE_KEY = "photobooth-strip-design";

export function readStoredStripDesign(): StripDesignId {
    const stored = localStorage.getItem(STRIP_DESIGN_STORAGE_KEY);
    const match = STRIP_DESIGNS.find((design) => design.id === stored);
    return match ? match.id : "classic";
}

interface PhotoboothOptions {
    photos: CapturedPair[];
    width?: number;
    height?: number;
    design?: StripDesignId;
}

interface Palette {
    background: string;
    pattern: "stripes" | "dots";
    patternColor: string;
    inner: string;
    border: string;
    borderSoft: string;
    frame: string;
    frameBorder: string;
    shadow: string;
    placeholder: string;
    text: string;
    subText: string;
    dateText: string;
    accent: string;
}

type Sticker = (c: CanvasRenderingContext2D, x: number, y: number, s: number) => void;

interface StickerSet {
    chars: [Sticker, Sticker];
    accents: [Sticker, Sticker];
    edge: [Sticker, Sticker];
}

const PALETTES: Record<StripDesignId, Palette> = {
    classic: {
        background: "#EAF7FC",
        pattern: "stripes",
        patternColor: "#D5EDF5",
        inner: "#F8FCFD",
        border: "#A9D6E4",
        borderSoft: "#D1EAF1",
        frame: "#FFFFFF",
        frameBorder: "#C5E3EC",
        shadow: "rgba(93, 151, 171, 0.25)",
        placeholder: "#E3EAEE",
        text: "#527F91",
        subText: "#86B7C8",
        dateText: "#83AAB9",
        accent: "#A8D8E8",
    },
    mint: {
        background: "#DDF5E9",
        pattern: "dots",
        patternColor: "#FFF3B8",
        inner: "#DDF5E9",
        border: "#9FD9BC",
        borderSoft: "#C4EBD7",
        frame: "#FFFFFF",
        frameBorder: "#B5E3CC",
        shadow: "rgba(90, 160, 125, 0.25)",
        placeholder: "#E2EBE6",
        text: "#4F8C6E",
        subText: "#76B093",
        dateText: "#6FA68A",
        accent: "#A5DEC3",
    },
    strawberry: {
        background: "#FFE1E8",
        pattern: "dots",
        patternColor: "#FFFFFF",
        inner: "#FFE1E8",
        border: "#F5A9BD",
        borderSoft: "#FAC9D6",
        frame: "#FFFFFF",
        frameBorder: "#F8BDCB",
        shadow: "rgba(210, 110, 140, 0.25)",
        placeholder: "#EBE2E4",
        text: "#C2587A",
        subText: "#E088A4",
        dateText: "#D2748F",
        accent: "#FF9EB5",
    },
    chick: {
        background: "#FFF4C2",
        pattern: "dots",
        patternColor: "#FFFFFF",
        inner: "#FFF4C2",
        border: "#F2D56B",
        borderSoft: "#F8E595",
        frame: "#FFFFFF",
        frameBorder: "#F5DE85",
        shadow: "rgba(200, 160, 40, 0.25)",
        placeholder: "#EBE8DA",
        text: "#A8821E",
        subText: "#CBA748",
        dateText: "#BD9A3A",
        accent: "#FFD84D",
    },
    lavender: {
        background: "#E7DDF6",
        pattern: "dots",
        patternColor: "#F4EEFC",
        inner: "#E7DDF6",
        border: "#B9A3E0",
        borderSoft: "#D3C5EC",
        frame: "#FFFFFF",
        frameBorder: "#CBBAE9",
        shadow: "rgba(130, 100, 180, 0.25)",
        placeholder: "#E6E2EB",
        text: "#7459A8",
        subText: "#9B84C9",
        dateText: "#8D75BD",
        accent: "#C6B2EA",
    },
    peach: {
        background: "#FFE2D0",
        pattern: "dots",
        patternColor: "#FFF1E6",
        inner: "#FFE2D0",
        border: "#F5B391",
        borderSoft: "#FAD0B8",
        frame: "#FFFFFF",
        frameBorder: "#F8C6A8",
        shadow: "rgba(200, 120, 80, 0.25)",
        placeholder: "#EBE3DE",
        text: "#B8623F",
        subText: "#DB8E6C",
        dateText: "#CC7C58",
        accent: "#FFB08A",
    },
};

const INK = "#5A4A4A";

const drawHeart: Sticker = (c, x, y, s) => drawHeartRotated(c, x, y, s, "#FF9EB5");

function drawHeartRotated(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    color: string,
    rotation = 0
) {
    c.save();
    c.translate(x, y);
    c.rotate(rotation);
    c.scale(size / 30, size / 30);

    c.beginPath();
    c.moveTo(0, 10);
    c.bezierCurveTo(-35, -15, -25, -35, 0, -15);
    c.bezierCurveTo(25, -35, 35, -15, 0, 10);

    c.fillStyle = color;
    c.fill();

    c.restore();
}

function drawStar(c: CanvasRenderingContext2D, x: number, y: number, size: number, color = "#F4DFA9") {
    c.save();
    c.fillStyle = color;
    c.beginPath();

    for (let i = 0; i < 10; i++) {
        const radius = i % 2 === 0 ? size : size / 2;
        const angle = (Math.PI * i) / 5 - Math.PI / 2;

        const px = x + Math.cos(angle) * radius;
        const py = y + Math.sin(angle) * radius;

        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
    }

    c.closePath();
    c.fill();
    c.restore();
}

function blob(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    rx: number,
    ry: number,
    rotation: number,
    color: string,
    outline = true
) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
    if (outline) {
        c.lineWidth = 2;
        c.strokeStyle = "rgba(90, 74, 74, 0.2)";
        c.stroke();
    }
}

type FaceKind = "bunny" | "cat" | "puppy" | "chick" | "sleepy";

function drawFace(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    kind: FaceKind,
    body: string,
    inner: string
) {
    c.save();

    [-1, 1].forEach((sign) => {
        if (kind === "bunny") {
            blob(c, x + sign * r * 0.5, y - r * 1.1, r * 0.28, r * 0.7, sign * 0.15, body);
            blob(c, x + sign * r * 0.5, y - r * 1.1, r * 0.14, r * 0.45, sign * 0.15, inner, false);
        } else if (kind === "cat") {
            c.beginPath();
            c.moveTo(x + sign * r * 0.9, y - r * 0.2);
            c.lineTo(x + sign * r * 0.85, y - r * 1.1);
            c.lineTo(x + sign * r * 0.15, y - r * 0.8);
            c.closePath();
            c.fillStyle = body;
            c.fill();
            c.lineWidth = 2;
            c.strokeStyle = "rgba(90, 74, 74, 0.2)";
            c.stroke();

            c.beginPath();
            c.moveTo(x + sign * r * 0.75, y - r * 0.4);
            c.lineTo(x + sign * r * 0.72, y - r * 0.9);
            c.lineTo(x + sign * r * 0.3, y - r * 0.7);
            c.closePath();
            c.fillStyle = inner;
            c.fill();
        } else if (kind === "puppy") {
            blob(c, x + sign * r * 0.95, y - r * 0.05, r * 0.3, r * 0.6, sign * 0.3, inner);
        }
    });

    if (kind === "chick") {
        blob(c, x, y - r * 1.05, r * 0.12, r * 0.28, 0, body);
        blob(c, x - r * 0.25, y - r * 1, r * 0.1, r * 0.24, -0.5, body);
        blob(c, x + r * 0.25, y - r * 1, r * 0.1, r * 0.24, 0.5, body);
    }

    blob(c, x, y, r, r, 0, body);

    c.fillStyle = INK;
    c.strokeStyle = INK;
    c.lineWidth = 2;
    [-1, 1].forEach((sign) => {
        if (kind === "sleepy") {
            c.beginPath();
            c.arc(x + sign * r * 0.35, y + r * 0.05, r * 0.14, 0, Math.PI);
            c.stroke();
        } else {
            c.beginPath();
            c.arc(x + sign * r * 0.35, y + r * 0.1, r * 0.09, 0, Math.PI * 2);
            c.fill();
        }
    });

    [-1, 1].forEach((sign) => {
        c.beginPath();
        c.arc(x + sign * r * 0.58, y + r * 0.35, r * 0.16, 0, Math.PI * 2);
        c.fillStyle = "rgba(255, 150, 165, 0.55)";
        c.fill();
    });

    if (kind === "chick") {
        c.beginPath();
        c.moveTo(x - r * 0.15, y + r * 0.2);
        c.lineTo(x + r * 0.15, y + r * 0.2);
        c.lineTo(x, y + r * 0.42);
        c.closePath();
        c.fillStyle = "#FF9F43";
        c.fill();
    } else {
        c.beginPath();
        c.arc(x, y + r * 0.25, r * 0.12, 0, Math.PI);
        c.strokeStyle = INK;
        c.stroke();
    }

    c.restore();
}

function drawStrawberry(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
    c.save();

    c.beginPath();
    c.moveTo(x - s * 0.9, y - s * 0.5);
    c.bezierCurveTo(x - s * 1.1, y + s * 0.4, x - s * 0.3, y + s * 1.1, x, y + s * 1.2);
    c.bezierCurveTo(x + s * 0.3, y + s * 1.1, x + s * 1.1, y + s * 0.4, x + s * 0.9, y - s * 0.5);
    c.bezierCurveTo(x + s * 0.5, y - s * 0.8, x - s * 0.5, y - s * 0.8, x - s * 0.9, y - s * 0.5);
    c.fillStyle = "#FF6F91";
    c.fill();

    blob(c, x - s * 0.35, y - s * 0.65, s * 0.35, s * 0.18, -0.4, "#7CCB8B", false);
    blob(c, x + s * 0.35, y - s * 0.65, s * 0.35, s * 0.18, 0.4, "#7CCB8B", false);
    blob(c, x, y - s * 0.7, s * 0.18, s * 0.3, 0, "#5DB872", false);

    c.fillStyle = "#FFFFFF";
    [
        [-0.35, 0],
        [0.35, 0],
        [0, 0.35],
        [-0.3, 0.6],
        [0.3, 0.6],
    ].forEach(([dx, dy]) => {
        c.beginPath();
        c.arc(x + dx * s, y + dy * s, s * 0.07, 0, Math.PI * 2);
        c.fill();
    });

    c.restore();
}

function drawCloud(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
    c.save();
    c.fillStyle = "#FFFFFF";
    c.shadowColor = "rgba(0, 0, 0, 0.1)";
    c.shadowBlur = 4;

    [
        [-s, 0, 0.7],
        [0, -0.4, 0.9],
        [s, 0, 0.7],
    ].forEach(([dx, dy, k]) => {
        c.beginPath();
        c.arc(x + dx, y + dy * s, s * k, 0, Math.PI * 2);
        c.fill();
    });
    c.fillRect(x - s, y, s * 2, s * 0.7);

    c.restore();
}

function drawMoon(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
    c.save();
    c.beginPath();
    c.arc(x, y, s, 0, Math.PI * 2);
    c.clip();

    c.beginPath();
    c.rect(x - s * 2, y - s * 2, s * 4, s * 4);
    c.arc(x + s * 0.45, y - s * 0.1, s * 0.85, 0, Math.PI * 2);
    c.fillStyle = "#FFE8A3";
    c.fill("evenodd");
    c.restore();
}

function drawFlower(c: CanvasRenderingContext2D, x: number, y: number, s: number, petal = "#FFFFFF") {
    c.save();

    for (let i = 0; i < 5; i++) {
        const angle = (Math.PI * 2 * i) / 5 - Math.PI / 2;
        c.beginPath();
        c.arc(x + Math.cos(angle) * s * 0.7, y + Math.sin(angle) * s * 0.7, s * 0.55, 0, Math.PI * 2);
        c.fillStyle = petal;
        c.fill();
        c.lineWidth = 1.5;
        c.strokeStyle = "rgba(90, 74, 74, 0.15)";
        c.stroke();
    }

    c.beginPath();
    c.arc(x, y, s * 0.4, 0, Math.PI * 2);
    c.fillStyle = "#FFC857";
    c.fill();

    c.restore();
}

const STICKER_SETS: Record<Exclude<StripDesignId, "classic">, StickerSet> = {
    mint: {
        chars: [
            (c, x, y, s) => drawFace(c, x, y, s, "bunny", "#FFFFFF", "#FFC9D6"),
            (c, x, y, s) => drawFace(c, x, y, s, "cat", "#FFFFFF", "#FFC9D6"),
        ],
        accents: [
            (c, x, y, s) => drawStar(c, x, y, s, "#FFE08A"),
            (c, x, y, s) => drawStar(c, x, y, s, "#FFB6C9"),
        ],
        edge: [
            (c, x, y, s) => drawStar(c, x, y, s, "#FFE08A"),
            (c, x, y, s) => drawStar(c, x, y, s, "#BDE7D3"),
        ],
    },
    strawberry: {
        chars: [
            (c, x, y, s) => drawFace(c, x, y, s, "puppy", "#FFF1DC", "#E8C79B"),
            (c, x, y, s) => drawFace(c, x, y, s, "puppy", "#FFF1DC", "#E8C79B"),
        ],
        accents: [
            (c, x, y, s) => drawHeartRotated(c, x, y, s, "#FF9EB5"),
            (c, x, y, s) => drawHeartRotated(c, x, y, s, "#FFC2D1", 0.3),
        ],
        edge: [drawStrawberry, drawHeart],
    },
    chick: {
        chars: [
            (c, x, y, s) => drawFace(c, x, y, s, "chick", "#FFE066", "#FFE066"),
            (c, x, y, s) => drawFace(c, x, y, s, "chick", "#FFE066", "#FFE066"),
        ],
        accents: [drawCloud, drawCloud],
        edge: [
            drawCloud,
            (c, x, y, s) => drawFace(c, x, y, s, "chick", "#FFE066", "#FFE066"),
        ],
    },
    lavender: {
        chars: [
            (c, x, y, s) => drawFace(c, x, y, s, "sleepy", "#FFF5FB", "#E7DDF6"),
            (c, x, y, s) => drawFace(c, x, y, s, "sleepy", "#FFF5FB", "#E7DDF6"),
        ],
        accents: [
            drawMoon,
            (c, x, y, s) => drawStar(c, x, y, s, "#FFE8A3"),
        ],
        edge: [
            (c, x, y, s) => drawStar(c, x, y, s, "#FFE8A3"),
            drawMoon,
        ],
    },
    peach: {
        chars: [
            (c, x, y, s) => drawFace(c, x, y, s, "cat", "#FFF3E8", "#FF9E9E"),
            (c, x, y, s) => drawFace(c, x, y, s, "cat", "#FFF3E8", "#FF9E9E"),
        ],
        accents: [
            (c, x, y, s) => drawFlower(c, x, y, s),
            (c, x, y, s) => drawFlower(c, x, y, s, "#FFD3DC"),
        ],
        edge: [
            (c, x, y, s) => drawFlower(c, x, y, s),
            (c, x, y, s) => drawFlower(c, x, y, s, "#FFD3DC"),
        ],
    },
};

export async function generatePhotoboothStrip({
    photos,
    width = 600,
    height = 1800,
    design = "classic",
}: PhotoboothOptions): Promise<string> {

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    if (!ctx) throw new Error("Canvas context unavailable");

    canvas.width = width;
    canvas.height = height;

    const palette = PALETTES[design];

    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, width, height);

    if (palette.pattern === "stripes") {
        // Background vertical stripes
        ctx.fillStyle = palette.patternColor;

        for (let x = 0; x < width; x += 90) {
            ctx.fillRect(x, 0, 32, height);
        }

        // White inner background
        ctx.fillStyle = palette.inner;
        ctx.fillRect(42, 0, width - 84, height);
    } else {
        ctx.fillStyle = palette.patternColor;

        for (let row = 0, y = 20; y < height; row++, y += 46) {
            for (let x = row % 2 === 0 ? 20 : 43; x < width; x += 46) {
                ctx.beginPath();
                ctx.arc(x, y, 7, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    // Decorative border
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, width - 28, height - 28);

    ctx.strokeStyle = palette.borderSoft;
    ctx.lineWidth = 2;
    ctx.strokeRect(23, 23, width - 46, height - 46);

    if (design === "classic") {
        // Background decorative hearts and stars
        [
            [35, 120, 18],
            [555, 170, 15],
            [35, 410, 13],
            [560, 540, 17],
            [35, 780, 16],
            [560, 920, 13],
            [35, 1150, 17],
            [555, 1300, 15],
            [40, 1500, 14],
            [555, 1580, 17],
        ].forEach(([x, y, size]) => {
            drawHeartRotated(ctx, x, y, size, palette.accent);
        });

        [
            [80, 200, 9],
            [520, 350, 9],
            [65, 600, 8],
            [535, 750, 9],
            [75, 1050, 8],
            [525, 1200, 9],
            [80, 1450, 8],
            [520, 1550, 9],
        ].forEach(([x, y, size]) => {
            drawStar(ctx, x, y, size);
        });
    }

    // Load both local and remote photos
    const loadImage = (src: string): Promise<HTMLImageElement> => {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = async () => {
                if (typeof img.decode === "function") {
                    try {
                        await img.decode();
                    } catch {}
                }

                if (!img.naturalWidth || !img.naturalHeight) {
                    reject(new Error("Image failed to load"));
                    return;
                }

                resolve(img);
            };
            img.onerror = reject;
            img.src = src;
        });
    };

    const images = await Promise.all(
        photos.slice(0, 4).map(async (pair) => ({
            local: await loadImage(pair.localPic),
            remote: await loadImage(pair.remotePic),
        }))
    );

    // Header
    ctx.fillStyle = palette.text;
    ctx.font = "bold 36px Georgia";
    ctx.textAlign = "center";

    // Header decoration
    drawHeartRotated(ctx, width / 2 - 155, 62, 20, palette.accent);
    drawHeartRotated(ctx, width / 2 + 155, 62, 20, palette.accent);

    ctx.font = "italic 21px Georgia";
    ctx.fillStyle = palette.subText;
    ctx.fillText("♡ Sweet Memories ♡", width / 2, 108);

    // Layout - unchanged
    const photoWidth = 480;
    const photoHeight = 260;
    const photoX = (width - photoWidth) / 2;
    const photoStartY = 130;
    const photoGap = 30;
    const framePadding = 12;
    const imageGap = 8;

    // Helper: draw image using cover sizing
    const drawCover = (
        img: HTMLImageElement,
        x: number,
        y: number,
        w: number,
        h: number
    ) => {
        const scale = Math.max(w / img.width, h / img.height);

        const scaledWidth = img.width * scale;
        const scaledHeight = img.height * scale;

        const offsetX = (w - scaledWidth) / 2;
        const offsetY = (h - scaledHeight) / 2;

        ctx!.save();
        ctx!.beginPath();
        ctx!.rect(x, y, w, h);
        ctx!.clip();

        ctx!.drawImage(
            img,
            x + offsetX,
            y + offsetY,
            scaledWidth,
            scaledHeight
        );

        ctx!.restore();
    };

    [0, 1, 2, 3].forEach((index) => {
        const pair = images[index];
        const y = photoStartY + index * (photoHeight + photoGap);

        // White photo frame with soft blue shadow
        ctx!.save();

        ctx!.shadowColor = palette.shadow;
        ctx!.shadowBlur = 14;
        ctx!.shadowOffsetX = 0;
        ctx!.shadowOffsetY = 4;

        ctx!.fillStyle = palette.frame;
        ctx!.fillRect(
            photoX - framePadding,
            y - framePadding,
            photoWidth + framePadding * 2,
            photoHeight + framePadding * 2
        );

        ctx!.restore();

        // Subtle blue frame border
        ctx!.strokeStyle = palette.frameBorder;
        ctx!.lineWidth = 2;
        ctx!.strokeRect(
            photoX - framePadding,
            y - framePadding,
            photoWidth + framePadding * 2,
            photoHeight + framePadding * 2
        );

        // Split into two equal images - unchanged
        const singleWidth = (photoWidth - imageGap) / 2;

        if (pair) {
            // Local image - LEFT
            drawCover(
                pair.local,
                photoX,
                y,
                singleWidth,
                photoHeight
            );

            // Remote image - RIGHT
            drawCover(
                pair.remote,
                photoX + singleWidth + imageGap,
                y,
                singleWidth,
                photoHeight
            );
        } else {
            ctx!.fillStyle = palette.placeholder;
            ctx!.fillRect(photoX, y, singleWidth, photoHeight);
            ctx!.fillRect(photoX + singleWidth + imageGap, y, singleWidth, photoHeight);
        }

        // Small decorative heart between photo sections
        drawHeartRotated(
            ctx!,
            width / 2,
            y + photoHeight + 14,
            17,
            palette.accent
        );
    });

    if (design !== "classic") {
        const set = STICKER_SETS[design];
        const left = photoX - framePadding;
        const right = photoX + photoWidth + framePadding;

        [0, 1, 2, 3].forEach((index) => {
            const top = photoStartY - framePadding + index * (photoHeight + photoGap);
            const bottom = top + photoHeight + framePadding * 2;
            const flip = index % 2;

            set.chars[flip](ctx, left - 4, top + 34, 17);
            set.chars[1 - flip](ctx, right + 4, bottom - 24, 17);
            set.accents[flip](ctx, right + 2, top + 10, 10);
            set.accents[1 - flip](ctx, left - 2, bottom - 8, 10);
        });

        for (let k = 0; k < 7; k++) {
            set.edge[k % 2](ctx, 60 + k * 80, 30, 12);
            set.edge[k % 2](ctx, 60 + k * 80, height - 32, 12);
        }

        set.chars[0](ctx, width / 2 - 80, 1400, 24);
        set.accents[0](ctx, width / 2, 1392, 16);
        set.chars[1](ctx, width / 2 + 80, 1400, 24);
    }

    // Footer date - unchanged position
    ctx.fillStyle = palette.dateText;
    ctx.font = "18px Georgia";
    ctx.textAlign = "center";

    ctx.fillText(
        new Date().toLocaleDateString("en-US", {
            month: "long",
            day: "numeric",
            year: "numeric",
        }).toUpperCase(),
        width / 2,
        1530
    );

    // Bottom text
    ctx.fillStyle = palette.text;
    ctx.font = "bold 25px Georgia";

    ctx.fillText("MADE WITH LOVE ♡", width / 2, 1660);

    // Footer subtitle
    ctx.font = "italic 19px Georgia";
    ctx.fillStyle = palette.subText;
    ctx.fillText("Forever in our memories", width / 2, 1700);

    const dataUrl = canvas.toDataURL("image/png");

    canvas.width = 0;
    canvas.height = 0;

    return dataUrl;
}
