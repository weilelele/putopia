import { expect, it } from 'vitest'
import { formatSearchElapsed, releasedSearchPreviewCount } from './dreamcatcher-search-progress'

it.each([2, 3, 4])('divides the remaining search into %i steps after all candidates are ready', count => {
  const ready = Date.parse('2026-12-09T04:00:00Z')
  const end = ready + 24 * 60_000
  const reveal = (now: number) => releasedSearchPreviewCount(count, new Date(ready).toISOString(), new Date(end).toISOString(), now)
  expect(reveal(ready - 1)).toBe(0)
  for (let slot = 0; slot < count; slot++) {
    const boundary = ready + (end - ready) * slot / count
    expect(reveal(boundary - 1)).toBe(slot)
    expect(reveal(boundary)).toBe(slot + 1)
  }
  expect(reveal(end)).toBe(count)
})

it('keeps incomplete sets hidden and formats an elapsed search past one hour', () => {
  expect(releasedSearchPreviewCount(1, '2026-12-09T04:00:00Z', '2026-12-09T05:00:00Z', Date.parse('2026-12-09T04:30:00Z'))).toBe(0)
  expect(formatSearchElapsed(3661)).toBe('01:01:01')
})
