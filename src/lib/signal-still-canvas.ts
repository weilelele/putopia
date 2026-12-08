export type SignalStillTreatment = 'light' | 'medium' | 'strong'

const SETTINGS = {
  light: { pixels: 112, bars: 2, shift: 2, alpha: .10 },
  medium: { pixels: 72, bars: 4, shift: 4, alpha: .18 },
  strong: { pixels: 43, bars: 6, shift: 6, alpha: .26 },
}

/** Sample one frame. This only changes the displayed copy of the image. */
export function paintSignalStill(canvas: HTMLCanvasElement, image: HTMLImageElement, treatment: SignalStillTreatment, aspectRatio = 1) {
  if (!image.naturalWidth || !image.naturalHeight) return
  const { pixels, bars, shift, alpha } = SETTINGS[treatment]
  const height = Math.max(1, Math.round(pixels / aspectRatio))
  const sample = document.createElement('canvas')
  sample.width = pixels
  sample.height = height
  const source = sample.getContext('2d')
  const target = canvas.getContext('2d')
  if (!source || !target) return
  const cropWidth = Math.min(image.naturalWidth, image.naturalHeight * aspectRatio)
  const cropHeight = cropWidth / aspectRatio
  source.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2, cropWidth, cropHeight, 0, 0, pixels, height)
  canvas.width = pixels
  canvas.height = height
  target.drawImage(sample, 0, 0)
  for (let i = 0; i < bars; i++) {
    const y = Math.floor(height * (.13 + i * .73 / bars))
    const x = Math.floor(pixels * (.09 + (i * 19 % 42) / 100))
    const width = Math.floor(pixels * (.36 + (i * 13 % 18) / 100))
    const offset = (i % 2 ? -1 : 1) * shift
    target.drawImage(sample, x, y, width, i % 3 === 0 ? 2 : 1, x + offset, y, width, i % 3 === 0 ? 2 : 1)
    target.fillStyle = i % 3 === 0 ? `rgba(227,82,5,${alpha})` : `rgba(8,12,32,${alpha})`
    target.fillRect(x + offset, y, width, 1)
  }
}
