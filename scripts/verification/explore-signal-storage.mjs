// Local fake Storage only. No credentials, database, or production bucket.
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
const ids = ['vid_01d8cd5ecf89', 'vid_beefe7665327', 'vid_a24a16811032', 'vid_983902f4bc31']
const originals = new Map(await Promise.all(ids.map(async id => [id, await readFile(`public/dreamcatcher/signals/${id}-current.mp4`)])))
const cache = new Map(), events = []
const output = resolve('/tmp/explore-product-cache')
await mkdir(output, { recursive: true })
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1:4321').pathname)
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,POST,PUT,OPTIONS')
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
  if (path === '/__stats') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ events, cached: [...cache].map(([key, data]) => ({ key, size: data.length })) })); return }
  const prefix = '/storage/v1/object/public/signal-assets/'
  if (path.startsWith(prefix)) {
    const key = path.slice(prefix.length)
    const match = key.match(/^worldlab\/(vid_[a-z0-9]+)\/video\.mp4$/)
    const data = match ? originals.get(match[1]) : cache.get(key)
    events.push({ method: req.method, key, found: !!data })
    if (!data) { res.writeHead(404); res.end(); return }
    res.setHeader('Content-Type', 'video/mp4'); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); res.setHeader('Accept-Ranges', 'bytes')
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    const start = range ? Number(range[1]) : 0, end = range?.[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1
    if (start > end || start >= data.length) { res.writeHead(416); res.end(); return }
    if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${data.length}`)
    res.setHeader('Content-Length', end - start + 1)
    res.writeHead(range ? 206 : 200); res.end(req.method === 'HEAD' ? undefined : data.subarray(start, end + 1)); return
  }
  const upload = '/storage/v1/object/signal-assets/'
  if (path.startsWith(upload) && req.method === 'POST') {
    const key = path.slice(upload.length)
    if (cache.has(key)) { res.writeHead(409); res.end('{"message":"Duplicate"}'); return }
    const parts = []; for await (const part of req) parts.push(part)
    const data = Buffer.concat(parts); cache.set(key, data); events.push({ method: 'UPLOAD', key, size: data.length })
    await writeFile(resolve(output, key.split('/').at(-1)), data)
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ Key: `signal-assets/${key}`, Id: key })); return
  }
  if (path.startsWith('/auth/')) { res.writeHead(401); res.end('{"message":"No local user"}'); return }
  res.setHeader('Content-Type', 'application/json'); res.end('[]')
})
server.listen(4321, '127.0.0.1', () => console.log('Local signal Storage fixture: http://127.0.0.1:4321'))
