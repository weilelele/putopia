import { describe, expect, it } from 'vitest'
import { signalPlaybackRequest, signalPlaybackSource } from './signal-playback'
const origin = 'https://project.supabase.co'
const source = `${origin}/storage/v1/object/public/signal-assets/worldlab/vid_123abc123abc/video.mp4`
describe('signal playback boundary', () => {
  it('accepts only public video objects on the configured storage origin', () => {
    expect(signalPlaybackSource(source, origin)).toBe(source)
    for (const bad of [source.replace('project.supabase.co', 'evil.example'), source.replace('/public/', '/authenticated/'),
      source.replace('signal-assets/', 'private/'), `${source}?download=1`, `${source}#x`,
      source.replace('video.mp4', 'still.webp'), source.replace('worldlab/', 'playback/'),
      source.replace('worldlab/', '%2e%2e/'), source.replace('https://', 'https://user@'),
      'http://127.0.0.1/private.mp4', '/relative.mp4']) expect(signalPlaybackSource(bad, origin)).toBeNull()
    expect(signalPlaybackSource(source, '')).toBeNull()
  })
  it('uses the same boundary for a local storage fixture', () => {
    const local = source.replace(origin, 'http://127.0.0.1:9999')
    expect(signalPlaybackSource(local, 'http://127.0.0.1:9999')).toBe(local)
    expect(signalPlaybackSource(local, 'http://localhost:9999')).toBeNull()
  })
  it('never hands an original source to the player or treats a cover as video', () => {
    expect(signalPlaybackRequest({ media: 'video', processed_url: source })).toBe(`/api/signals/playback?src=${encodeURIComponent(source)}`)
    expect(signalPlaybackRequest({ media: 'image', processed_url: source })).toBeUndefined()
    expect(signalPlaybackRequest({ media: 'video', processed_url: source.replace('mp4', 'webp') })).toBeUndefined()
    expect(signalPlaybackRequest({ media: 'video', processed_url: null })).toBeUndefined()
  })
})
