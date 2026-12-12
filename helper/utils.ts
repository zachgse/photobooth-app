export function generateRoomId() {
    return Math.random().toString(36).substring(2,8).toUpperCase();
}

export const captureScreenshot = (video: HTMLVideoElement | null) => {
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement("canvas");

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");

    if (!ctx) throw new Error("Canvas context unavailable");
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);

    ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);

    canvas.width = 0;
    canvas.height = 0;

    if (!dataUrl.startsWith("data:image/jpeg")) return;

    return dataUrl;
}