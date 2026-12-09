/** Public storage sources only: never turn this endpoint into an arbitrary URL proxy. */
export function signalPlaybackSource(value: string, configuredOrigin: string): string | null {
  try {
    if (value.length > 2048 || /[\\%]/.test(value)) return null
    const source = new URL(value)
    const origin = new URL(configuredOrigin)
    const local = origin.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(origin.hostname)
    if (origin.protocol !== 'https:' && !local) return null
    if (source.origin !== origin.origin || source.username || source.password || source.search || source.hash) return null
    const prefix = '/storage/v1/object/public/signal-assets/'
    if (!source.pathname.startsWith(prefix)) return null
    const key = source.pathname.slice(prefix.length)
    if (!/^[a-zA-Z0-9_./-]+\.mp4$/.test(key) || key.split('/').some(part => !part || part === '.' || part === '..')) return null
    if (key.startsWith('playback/')) return null
    return source.href
  } catch { return null }
}

export function signalPlaybackRequest(asset?: { media: string; processed_url: string | null }): string | undefined {
  return asset?.media === 'video' && asset.processed_url && /\.mp4(?:[?#]|$)/i.test(asset.processed_url)
    ? `/api/signals/playback?src=${encodeURIComponent(asset.processed_url)}` : undefined
}
