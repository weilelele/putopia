// Local renderer regression: a frozen input must still have moving interference.
// No production requests, credentials, or votes. Optional argument: a local MP4.
import { chromium } from 'playwright-core'
import ts from 'typescript'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import ffmpeg from 'ffmpeg-static'
const exec = promisify(execFile), out = '/tmp/explore-temporal-verification'
await mkdir(out, { recursive: true })
const input = process.argv[2] ?? 'public/dreamcatcher/signals/vid_01d8cd5ecf89-current.mp4'
await exec(ffmpeg, ['-y', '-i', input, '-frames:v', '1', out + '/frozen.png'])
// Lossless intra frames isolate the renderer from temporal codec quantization.
await exec(ffmpeg, ['-y', '-loop', '1', '-i', out + '/frozen.png', '-t', '4', '-vf', 'scale=320:320:force_original_aspect_ratio=increase,crop=320:320,fps=12', '-an', '-c:v', 'libx264', '-crf', '0', '-g', '1', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out + '/frozen.mp4'])
const renderer = ts.transpileModule(await readFile('src/lib/signal-still-canvas.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
await writeFile(out + '/renderer.mjs', renderer)
const html = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Explore interference comparison</title>
<style>@font-face{font-family:Courier;src:url(/font.woff2)}*{box-sizing:border-box}body{margin:0;background:#080c20;color:#f5f5f5;font:16px Courier,monospace}header{padding:20px;text-align:center}main{display:flex;gap:16px;width:796px;margin:auto}.phone{width:390px;padding:24px;background:#10162d}.label{color:#e35205;margin:0 0 24px}h1{font-size:24px;margin:0 0 36px}.meta{text-align:center;font-size:12px;margin:0 0 20px;color:#aaa}canvas{image-rendering:pixelated;border-radius:50%;display:block}.hero{width:280px;height:280px;margin:auto}.question{text-align:center;line-height:1.5;margin:28px 0}.thumbs{display:flex;justify-content:space-between}.thumbs canvas{width:70px;height:70px}.note{font-size:12px;line-height:1.5;color:#aaa;margin-top:24px}button{background:#e35205;color:#080c20;font:inherit;border:0;padding:12px;cursor:pointer}video{display:none}</style>
<header>Same frozen input · actual production renderer<br><p><button id="toggle">Pause</button></p></header><main>
${['Before · fixed breaks', 'After · moving interference'].map((label, i) => `<section class="phone"><p class="label">${label}</p><h1>The crossing</h1><p class="meta">Round 1 · same 320px / 12fps MP4</p><canvas class="hero" id="hero${i}"></canvas><p class="question">Which of these signal recordings most closely matches the description?</p><div class="thumbs">${[1,2,3,4].map(n=>`<canvas id="thumb${i}${n}"></canvas>`).join('')}</div><p class="note">104px video aperture · four light breaks<br>Static 32px thumbnails · unchanged</p></section>`).join('')}
</main><video muted loop playsinline src="/frozen.mp4"></video><script type="module">
import { paintSignalStill, paintSignalVideo } from './renderer.mjs'
const video=document.querySelector('video'), before=document.querySelector('#hero0'), after=document.querySelector('#hero1'), button=document.querySelector('#toggle');let last=-Infinity,frames=0
function paint(time){if(!video.paused&&video.readyState>=2&&time-last>=1000/12){paintSignalStill(before,video,'vote');paintSignalVideo(after,video);last=time;document.body.dataset.frames=String(++frames)}requestAnimationFrame(paint)}
video.addEventListener('loadeddata',()=>{for(const c of document.querySelectorAll('.thumbs canvas'))paintSignalStill(c,video,'thumbnail')},{once:true})
button.onclick=()=>{if(video.paused){void video.play();button.textContent='Pause'}else{video.pause();button.textContent='Play'}}
await video.play();requestAnimationFrame(paint)
</script>`
await writeFile(out + '/index.html', html)
const font = 'public/dreamcatcher/fonts/courier-prime-regular-latin.woff2'
const server = createServer(async (req, res) => {
 try { const path = req.url.split('?')[0];const file = path === '/' ? out + '/index.html' : path === '/font.woff2' ? font : ['/renderer.mjs','/frozen.mp4'].includes(path) ? out + path : null
 if(!file){res.writeHead(404);res.end();return}res.setHeader('Content-Type', path.endsWith('.mjs')?'text/javascript':path.endsWith('.mp4')?'video/mp4':path.endsWith('.woff2')?'font/woff2':'text/html; charset=utf-8');res.end(await readFile(file)) } catch {res.writeHead(404);res.end()}
})
await new Promise(resolve=>server.listen(4322,'127.0.0.1',resolve))
if (process.env.SERVE_ONLY === 'true') { console.log('Local comparison http://127.0.0.1:4322'); await new Promise(()=>{}) }
else {
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true})
try {
 const context=await browser.newContext({viewport:{width:816,height:844},deviceScaleFactor:1}),page=await context.newPage(),errors=[]
 page.on('pageerror',e=>errors.push(e.message));await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await page.goto('http://127.0.0.1:4322');await page.waitForFunction(()=>Number(document.body.dataset.frames)>2)
 const samples=[];for(let i=0;i<18;i++){samples.push(await page.evaluate(()=>['hero0','hero1','thumb01'].map(id=>document.getElementById(id).toDataURL())));await page.screenshot({path:out+'/frame-'+String(i).padStart(2,'0')+'.png'});await page.waitForTimeout(140)}
 assert.equal(new Set(samples.map(s=>s[0])).size,1,'Old renderer stays fixed on frozen input')
 assert.ok(new Set(samples.map(s=>s[1])).size>=5,'New video interference moves independently of source')
 assert.equal(new Set(samples.map(s=>s[2])).size,1,'Thumbnails stay static')
 await page.screenshot({path:out+'/comparison.png'})
 await page.getByRole('button',{name:'Pause',exact:true}).click();const paused=await page.locator('#hero1').evaluate(c=>c.toDataURL());await page.waitForTimeout(300);assert.equal(await page.locator('#hero1').evaluate(c=>c.toDataURL()),paused,'Paused interference stays fixed')
 assert.deepEqual(errors,[]);await context.close();await exec(ffmpeg,['-y','-framerate','6','-i',out+'/frame-%02d.png','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',out+'/comparison.mp4'])
 await writeFile(out+'/verification.json',JSON.stringify({input,oldUniqueFrames:new Set(samples.map(s=>s[0])).size,newUniqueFrames:new Set(samples.map(s=>s[1])).size,thumbnailUniqueFrames:new Set(samples.map(s=>s[2])).size,pauseFreezes:true,errors},null,2))
 console.log('Frozen-input interference, static thumbnails and pause checks passed: '+out)
}finally{await browser.close();server.close()}
}
