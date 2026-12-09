import { beforeEach, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { GET } from './route'

const mock = vi.hoisted(() => ({ released: vi.fn(), download: vi.fn() }))
vi.mock('@/lib/dreamcatcher-search-previews', () => ({ getReleasedSearchAssets: mock.released }))
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => ({ storage: { from: () => ({ download: mock.download }) } }),
}))

const roundId = 'b5ad0cb5-612f-48b8-aade-e4d70644f98f'
const first = 'vid_0123456789ab'
const get = (slot: string) => GET(new Request('https://example.test'), { params: Promise.resolve({ roundId, slot }) })

beforeEach(() => {
  vi.resetAllMocks()
  mock.released.mockResolvedValue([{ assetId: first }])
})

it('does not access storage for a slot that has not been released', async () => {
  expect((await get('1')).status).toBe(404)
  expect(mock.download).not.toHaveBeenCalled()
})

it('only serves a downscaled static still for the released slot', async () => {
  const source = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#13162c' } }).webp().toBuffer()
  mock.download.mockResolvedValue({ data: new Blob([new Uint8Array(source)]), error: null })
  const response = await get('0')
  expect(response.status).toBe(200)
  expect(response.headers.get('Content-Type')).toBe('image/webp')
  expect(mock.download).toHaveBeenCalledExactlyOnceWith(`worldlab/${first}/still.webp`)
  expect(await sharp(Buffer.from(await response.arrayBuffer())).metadata()).toMatchObject({ format: 'webp', width: 48, height: 36 })
})
