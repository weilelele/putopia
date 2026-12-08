import 'server-only'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import ffmpeg from 'ffmpeg-static'
import { createAdminClient } from '@/lib/supabase/server'

const exec = promisify(execFile)
const MAX_SOURCE = 20 * 1024 * 1024
const MAX_PLAYBACK = 350 * 1024
// New path for every encoding profile. Never overwrite an original or old rendition.
const PROFILE = 'v1-320-12-4-crf24'
const pending = new Map<string, Promise<string>>()

async function boundedVideo(source: string) {
  const response = await fetch(source, { redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10_000) })
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_SOURCE) throw new Error('Source unavailable')
  const reader = response.body.getReader(), chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const part = await reader.read()
    if (part.done) break
    size += part.value.length
    if (size > MAX_SOURCE) { await reader.cancel(); throw new Error('Source too large') }
    chunks.push(part.value)
  }
  const data = Buffer.concat(chunks)
  if (data.toString('latin1', 4, 8) !== 'ftyp') throw new Error('Source must be MP4')
  return data
}

/** The browser receives only the derivative URL, never the multi-megabyte original. */
export async function getSignalPlayback(source: string) {
  const hash = createHash('sha256').update(source).digest('hex')
  const path = `playback/${PROFILE}/${hash}.mp4`
  const bucket = createAdminClient().storage.from('signal-assets')
  const url = bucket.getPublicUrl(path).data.publicUrl
  const cached = await fetch(url, { method: 'HEAD', redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(5_000) })
  if (cached.ok) {
    const size = Number(cached.headers.get('content-length'))
    if (size > 0 && size <= MAX_PLAYBACK) return url
    throw new Error('Invalid playback cache')
  }
  // Supabase public object reads can report missing keys as 400 or 404. No other
  // failure is permission to start a costly source download or overwrite a cache.
  if (![400, 404].includes(cached.status)) throw new Error('Playback cache unavailable')
  const active = pending.get(path)
  if (active) return active
  if (pending.size >= 2) throw new Error('Playback encoder busy')
  const work = (async () => {
    if (!ffmpeg) throw new Error('Playback encoder unavailable')
    const data = await boundedVideo(source)
    const directory = await mkdtemp(join(tmpdir(), 'signal-playback-'))
    try {
      const input = join(directory, 'source.mp4'), output = join(directory, 'playback.mp4')
      await writeFile(input, data)
      await exec(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', '-i', input,
        '-t', '4', '-map', '0:v:0', '-vf', 'scale=320:320:force_original_aspect_ratio=increase:flags=lanczos,crop=320:320,fps=12',
        '-an', '-c:v', 'libx264', '-threads', '1', '-preset', 'slow', '-crf', '24', '-maxrate', '500k', '-bufsize', '500k',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output], { timeout: 45_000, maxBuffer: 1024 * 1024 })
      const clip = await readFile(output)
      if (!clip.length || clip.length > MAX_PLAYBACK) throw new Error('Playback exceeds budget')
      const { error } = await bucket.upload(path, clip, { upsert: false, contentType: 'video/mp4', cacheControl: '31536000' })
      if (error) {
        // A different instance may have won the same immutable cache key.
        const existing = await fetch(url, { method: 'HEAD', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5_000) })
        if (!existing.ok || Number(existing.headers.get('content-length')) !== clip.length) throw new Error('Could not cache playback')
      }
      return url
    } finally { await rm(directory, { recursive: true, force: true }) }
  })()
  pending.set(path, work)
  try { return await work } finally { pending.delete(path) }
}
