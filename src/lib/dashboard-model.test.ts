import { describe, expect, it } from 'vitest'
import { dashboardIntelUpdate, latestDashboardWorldVotes, latestUpdates } from './dashboard-model'

const NOW = Date.parse('2026-09-10T00:00:00Z')
const update = (id: string, category: string, day: number, entityKey?: string) => ({ id, category, entityKey, occurredAt:`2026-09-${String(day).padStart(2,'0')}T00:00:00Z`, title:id, href:'/intel' })

describe('Dashboard Updates contract', () => {
  it('filters a shared classified source independently for each viewer without mutating it', () => {
    const source = { id: 'private', title: 'Classified', timestamp: '2026-10-29T00:00:00Z', content: 'Private body', images: ['/private.png'], publisher_name: 'Private author', classified: true }
    expect(dashboardIntelUpdate(source, '/avatar.png', true)).toMatchObject({ description: source.content, images: source.images, authorAvatar: '/avatar.png', locked: false })
    expect(dashboardIntelUpdate(source, '/avatar.png', false)).toMatchObject({ description: undefined, images: undefined, image: null, authorName: undefined, authorAvatar: null, locked: true })
    expect(dashboardIntelUpdate(source, '/avatar.png', true).description).toBe('Private body')
    expect(source.content).toBe('Private body')
  })
  it('shows a video post by its cover, never to viewers who cannot open it', () => {
    const source = { id: 'reel', title: 'Reel', timestamp: '2026-11-03T00:00:00Z', content: 'Body', images: [], video_poster_url: '/cover.jpg', publisher_name: null, classified: true }
    expect(dashboardIntelUpdate(source, null, true).image).toBe('/cover.jpg')
    expect(dashboardIntelUpdate(source, null, false).image).toBeNull()
  })
  it('keeps the latest eight from the four approved types without reserving Intel subtypes', () => {
    const updates = Array.from({ length: 14 }, (_, index) => update(`intel-${index}`, 'Intel', index + 1))
    expect(latestUpdates(updates, NOW).map(item => item.id)).toEqual(['intel-13','intel-12','intel-11','intel-10','intel-9','intel-8','intel-7','intel-6'])
  })

  it('caps Voyager at two and Established worlds at three', () => {
    const updates = [
      ...[9,8,7,6].map(day => update(`voyager-${day}`, 'Voyager activated', day)),
      ...[9,8,7,6].map(day => update(`world-${day}`, 'Established world', day, `world-${day}`)),
      update('intel', 'Intel', 5),
    ]
    const result = latestUpdates(updates, NOW)
    expect(result.filter(item => item.category === 'Voyager activated')).toHaveLength(2)
    expect(result.filter(item => item.category === 'Established world')).toHaveLength(3)
  })

  it('expires Voyager activations after seven days and removes Events-only types', () => {
    const result = latestUpdates([
      update('recent-voyager', 'Voyager activated', 9),
      update('old-voyager', 'Voyager activated', 2),
      update('signal', 'Signal tuning', 10),
      update('vote', 'Vote opened', 10),
    ], NOW)
    expect(result.map(item => item.id)).toEqual(['recent-voyager'])
  })

  it('keeps only the newest item for the same world or device', () => {
    const result = latestUpdates([
      update('world-new', 'Established world', 9, 'world-one'),
      update('world-old', 'Established world', 8, 'world-one'),
      update('device-new', 'Device update', 7, 'device-one'),
      update('device-old', 'Device update', 6, 'device-one'),
    ], NOW)
    expect(result.map(item => item.id)).toEqual(['world-new','device-new'])
  })

  it('strips classified Intel content while retaining its locked card', () => {
    const item = { ...update('intel-one', 'Intel', 9), locked:true, description:'Private body', image:'/private.png', images:['/private.png'], authorName:'Private publisher', authorAvatar:'/avatar.png' }
    expect(latestUpdates([item], NOW)[0]).toMatchObject({id:'intel-one',image:null,images:undefined,authorName:undefined,authorAvatar:null,description:undefined,locked:true})
  })
})

describe('Dashboard Voting contract', () => {
  const ballot = (day: number) => ({
    id: `world-${day}`, name: `World ${day}`, taskId: `task-${day}`,
    openedAt: `2026-09-0${day}T00:00:00Z`, endsAt: '2026-09-11T00:00:00Z',
  })

  it('keeps the newest five distinct worlds even when a legacy task also exists', () => {
    const newest = ballot(8)
    const worlds = [
      ballot(3), ballot(4), ballot(6), ballot(5), ballot(7), newest,
      { ...newest, taskId: undefined, openedAt: '2026-09-09T00:00:00Z' },
      { ...newest, taskId: 'older-round', openedAt: '2026-09-07T00:00:00Z' },
    ]
    expect(latestDashboardWorldVotes(worlds, NOW).map(world => world.taskId))
      .toEqual(['task-8', 'task-7', 'task-6', 'task-5', 'task-4'])
  })

  it('omits expired, future, legacy and author-only tasks', () => {
    const worlds = [
      ballot(5),
      { ...ballot(4), endsAt: '2026-09-10T00:00:00Z' },
      { ...ballot(3), openedAt: '2026-09-10T01:00:00Z' },
      { ...ballot(2), endsAt: null },
      { ...ballot(1), taskId: undefined },
    ]
    expect(latestDashboardWorldVotes(worlds, NOW)).toEqual([ballot(5)])
  })
})

it('keeps news bylines and every attachment available to visible Updates', () => {
  const item={...update('intel-1','Intel',10),authorName:'Mira',authorAvatar:'/mira.png',images:['/one.png','/two.png']}
  expect(latestUpdates([item],NOW)[0]).toMatchObject(item)
})
