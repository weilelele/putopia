export type SignalStillTreatment = 'light' | 'medium' | 'vote' | 'thumbnail' | 'strong'
const samples = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
const SETTINGS: Record<SignalStillTreatment, { pixels: number; bars: number; shift: number; alpha: number; noise?: number }> = {
    light: { pixels: 112, bars: 2, shift: 2, alpha: .10 },
    medium: { pixels: 72, bars: 4, shift: 4, alpha: .18 },
    // Vote previews retain grain and four breaks while preserving candidate silhouettes.
    vote: { pixels: 104, bars: 4, shift: 3, alpha: .16 },
    thumbnail: { pixels: 32, bars: 4, shift: 1, alpha: .18, noise: 18 },
    strong: { pixels: 43, bars: 6, shift: 6, alpha: .26 },
};
/** Same centered aperture and treatment for a poster or a decoded video frame. */
export function paintSignalStill(canvas: HTMLCanvasElement, image: HTMLImageElement | HTMLVideoElement, treatment: SignalStillTreatment, aspectRatio = 1) {
    const sourceWidth = image instanceof HTMLVideoElement ? image.videoWidth : image.naturalWidth;
    const sourceHeight = image instanceof HTMLVideoElement ? image.videoHeight : image.naturalHeight;
    if (!sourceWidth || !sourceHeight)
        return;
    const { pixels, bars, shift, alpha } = SETTINGS[treatment];
    const height = Math.max(1, Math.round(pixels / aspectRatio));
    let sample = samples.get(canvas);
    if (!sample) { sample = document.createElement('canvas'); samples.set(canvas, sample); }
    if (sample.width !== pixels) sample.width = pixels;
    if (sample.height !== height) sample.height = height;
    const source = sample.getContext('2d');
    const target = canvas.getContext('2d');
    if (!source || !target)
        return;
    const cropWidth = Math.min(sourceWidth, sourceHeight * aspectRatio);
    const cropHeight = cropWidth / aspectRatio;
    source.drawImage(image, (sourceWidth - cropWidth) / 2, (sourceHeight - cropHeight) / 2, cropWidth, cropHeight, 0, 0, pixels, height);
    // Stable luminance grain belongs to the static thumbnail, never a flicker loop.
    const grain = SETTINGS[treatment].noise ?? 0;
    if (grain) {
        const pixels = source.getImageData(0, 0, sample.width, sample.height);
        let seed = 17;
        for (let i = 0; i < pixels.data.length; i += 4) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const noise = ((seed >>> 24) / 255 * 2 - 1) * grain;
            for (let c = 0; c < 3; c++) pixels.data[i + c] += noise;
        }
        source.putImageData(pixels, 0, 0);
    }
    if (canvas.width !== pixels) canvas.width = pixels;
    if (canvas.height !== height) canvas.height = height;
    target.drawImage(sample, 0, 0);
    for (let i = 0; i < bars; i++) {
        const y = Math.floor(height * (.13 + i * .73 / bars));
        const x = Math.floor(pixels * (.09 + (i * 19 % 42) / 100));
        const width = Math.floor(pixels * (.36 + (i * 13 % 18) / 100));
        const offset = (i % 2 ? -1 : 1) * shift;
        target.drawImage(sample, x, y, width, i % 3 === 0 ? 2 : 1, x + offset, y, width, i % 3 === 0 ? 2 : 1);
        target.fillStyle = i % 3 === 0 ? `rgba(227,82,5,${alpha})` : `rgba(8,12,32,${alpha})`;
        target.fillRect(x + offset, y, width, 1);
    }
}
