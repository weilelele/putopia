export function releasedSearchPreviewCount(count: number, readyAt: string, endsAt: string, now: number) {
  const ready = Date.parse(readyAt)
  const end = Date.parse(endsAt)
  if (count < 2 || count > 4 || !Number.isFinite(ready) || !Number.isFinite(end) || now < ready) return 0
  if (now >= end) return count
  return 1 + Math.floor((now - ready) / ((end - ready) / count))
}

export function formatSearchElapsed(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':')
}
