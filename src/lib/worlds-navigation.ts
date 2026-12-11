export const EXPLORE_VOTES_FOCUS = 'explore-votes'
export const EXPLORE_VOTES_HREF = `/worlds?focus=${EXPLORE_VOTES_FOCUS}#${EXPLORE_VOTES_FOCUS}`

export function worldObservationHref(worldId: string, page = '/worlds') {
  const url = new URL(page, 'https://local.invalid')
  url.searchParams.set('observation', worldId)
  return `${url.pathname}${url.search}${url.hash}`
}

export function worldIdFromLegacyHref(href: string | null | undefined) {
  const match = href?.match(/^\/worlds\/([^/?#]+)(?:[?#]|$)/)
  if (!match || ['live', 'submit', 'revision'].includes(match[1])) return
  try { return decodeURIComponent(match[1]) } catch { return undefined }
}
