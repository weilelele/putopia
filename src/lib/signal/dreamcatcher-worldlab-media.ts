import sharp from 'sharp'

const MEDIA_ORIGIN = 'https://cosmo-o1.oss-cn-hongkong.aliyuncs.com'
const ARCHIVE_LIMIT = 20 * 1024 * 1024

type MediaKind = 'video' | 'cover'
export type WorldLabMediaSource = { url: string; worldId: string; videoId: string; kind: MediaKind }

export function isWorldLabMediaUrl(value: string, worldId: string, videoId: string, kind: MediaKind) {
  try {
    const url = new URL(value)
    const parts = url.pathname.split('/')
    return url.origin === MEDIA_ORIGIN && !url.username && !url.password && !url.search
      && parts.length === 6 && parts[1] === 'putopia-explore' && parts[2] === encodeURIComponent(worldId)
      && parts[3] === videoId && /^att_[0-9a-f]{12}$/.test(parts[4])
      && (kind === 'video' ? parts[5] === 'video.mp4' : parts[5].length > 0)
  } catch {
    return false
  }
}

function mediaFormat(header: Buffer, kind: MediaKind) {
  if (kind === 'video') {
    return header.toString('latin1', 4, 8) === 'ftyp' ? { extension: 'mp4', contentType: 'video/mp4' } : null
  }
  if (header.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return { extension: 'png', contentType: 'image/png' }
  if (header.subarray(0, 3).toString('hex') === 'ffd8ff') return { extension: 'jpg', contentType: 'image/jpeg' }
  if (header.toString('latin1', 0, 4) === 'RIFF' && header.toString('latin1', 8, 12) === 'WEBP'
    && ['VP8 ', 'VP8L', 'VP8X'].includes(header.toString('latin1', 12, 16))) return { extension: 'webp', contentType: 'image/webp' }
  return null
}

export async function downloadWorldLabMedia({ url, worldId, videoId, kind }: WorldLabMediaSource) {
  if (!isWorldLabMediaUrl(url, worldId, videoId, kind)) throw new Error('WorldLab media URL is invalid')
  const response = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10_000) })
  if (!response.ok || Number(response.headers.get('content-length')) > ARCHIVE_LIMIT) throw new Error('WorldLab media download failed')
  const data = await response.blob()
  if (!data.size || data.size > ARCHIVE_LIMIT) throw new Error('WorldLab media size is invalid')
  const format = mediaFormat(Buffer.from(await data.slice(0, 16).arrayBuffer()), kind)
  if (!format) throw new Error('WorldLab media does not match its format')
  return { data: data.slice(0, data.size, format.contentType), ...format }
}

/** Keep one small frame for the public cover, including when the source is animated. */
export async function makeWorldLabStill(data: Blob) {
  const frame = await sharp(Buffer.from(await data.arrayBuffer()), { page: 0, pages: 1 })
    .autoOrient()
    .resize({ width: 320, height: 240, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 60 })
    .toBuffer()
  const contentType = 'image/webp'
  return { data: new Blob([new Uint8Array(frame)], { type: contentType }), contentType, extension: 'webp' }
}
