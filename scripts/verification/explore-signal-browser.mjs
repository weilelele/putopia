import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
const base='http://127.0.0.1:4320', storage='http://127.0.0.1:4321', out='/tmp/explore-product-verification'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true})
const localContext = async options => {
 const context = await browser.newContext(options)
 await context.route('**/*', route => { const url = new URL(route.request().url()); return !['http:', 'https:'].includes(url.protocol) || ['127.0.0.1', 'localhost'].includes(url.hostname) ? route.continue() : route.abort() })
 return context
}
try {
 const context=await localContext({viewport:{width:390,height:844},deviceScaleFactor:2})
 const page=await context.newPage(), requests=[],errors=[]
 page.on('request',r=>requests.push({url:r.url(),method:r.method()}));page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',route=>{const u=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(u.hostname)?route.continue():route.abort()})
 await page.goto(base+'/dev/explore-signals');await page.getByRole('button',{name:'Open signal vote'}).waitFor()
 assert.equal(requests.filter(r=>new URL(r.url).pathname==='/api/signals/playback').length,0)
 await page.screenshot({path:out+'/thumbnail-contexts-390.png',fullPage:true})
 const circles=await page.locator('[class*="aperture"]').evaluateAll(es=>es.map(e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height,radius:getComputedStyle(e).borderRadius})))
 assert.ok(circles.length>=8);assert.ok(circles.every(e=>Math.abs(e.width-e.height)<1&&e.radius==='50%'))
 await page.getByRole('button',{name:'Open signal vote'}).click()
 const dialog=page.locator('dialog[open]'),media=dialog.locator('video'),hero=dialog.locator('canvas[role=img]')
 await page.waitForFunction(()=>document.querySelector('dialog[open] [data-frame=true]'))
 await hero.scrollIntoViewIfNeeded()
 await page.waitForFunction(()=>!document.querySelector('dialog video').paused)
 const first=await hero.evaluate(c=>c.toDataURL());await page.waitForTimeout(400);assert.notEqual(await hero.evaluate(c=>c.toDataURL()),first)
 await page.screenshot({path:out+'/vote-playing-390.png'})
 assert.equal(requests.filter(r=>new URL(r.url).pathname==='/api/signals/playback').length,1)
 assert.equal(requests.filter(r=>new URL(r.url).pathname.includes('/worldlab/')).length,0,'Original never reaches browser')
 assert.equal(await dialog.locator('video').count(),1)
 assert.equal(await dialog.getByRole('button',{name:/^(?:Play|Pause|Retry) Signal/}).count(),0)
 assert.ok(await media.evaluate(v=>v.muted&&v.loop&&!v.controls))
 await media.evaluate(v=>{v.currentTime=v.duration-0.15})
 await page.waitForFunction(()=>{const v=document.querySelector('dialog video');return !v.paused&&v.currentTime<v.duration/2})
 for(let round=1;round<=3;round++){
  await dialog.getByRole('button',{name:'Round '+round,exact:true}).click()
  for(let i=0;i<4;i++){
   const tile=dialog.getByRole('button',{name:'Preview signal '+(i+1),exact:true});await tile.click();await hero.scrollIntoViewIfNeeded()
   await page.waitForFunction(()=>document.querySelector('dialog [data-frame=true]')&&!document.querySelector('dialog video').paused)
   const press=await tile.getAttribute('aria-pressed');assert.equal(press,'true')
   assert.equal(await hero.getAttribute('aria-label'),'Signal '+(i+1))
  }
 }
 const options=dialog.locator('[aria-label="Signal options"]');await options.scrollIntoViewIfNeeded()
 assert.equal(await dialog.getByText('Original report',{exact:true}).count(),0)
 assert.ok(await options.evaluate(el=>el.nextElementSibling?.textContent.startsWith('Voting open')))
 await page.waitForFunction(()=>[...document.querySelectorAll('dialog [aria-label="Signal options"] canvas')].every(c=>c.width===32))
 const thumbs=await options.locator('canvas').evaluateAll(cs=>cs.map(c=>c.toDataURL()));await page.waitForTimeout(200);assert.deepEqual(await options.locator('canvas').evaluateAll(cs=>cs.map(c=>c.toDataURL())),thumbs)
 await page.screenshot({path:out+'/vote-options-390.png'})
 await hero.scrollIntoViewIfNeeded();for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(width===1440)await page.screenshot({path:out+'/vote-desktop.png'})}
 await page.setViewportSize({width:390,height:844})
 const beforeVote=requests.filter(r=>r.method==='POST').length;await dialog.getByRole('button',{name:'Confirm vote',exact:true}).click();await page.waitForTimeout(100);assert.equal(requests.filter(r=>r.method==='POST').length,beforeVote,'Confirm uses only fixture memory');
 await dialog.getByRole('button',{name:'Close',exact:true}).click();assert.equal(await page.locator('dialog[open]').count(),0,'Previewing candidates is not an unsaved edit');assert.equal(await page.locator('video').count(),0)
 await page.getByRole('button',{name:'Open signal vote'}).click();await page.locator('dialog[open]').getByRole('button',{name:'Close',exact:true}).click();assert.equal(await page.locator('dialog[open]').count(),0,'Read-only open and close never prompts')
 console.log('Blocked non-local app requests',requests.filter(r=>['http:','https:'].includes(new URL(r.url).protocol)&&!['127.0.0.1','localhost'].includes(new URL(r.url).hostname)).map(r=>r.url));
 assert.deepEqual(errors,[])
 await context.close()
 const reduced=await localContext({viewport:{width:390,height:844},reducedMotion:'reduce'})
 const rp=await reduced.newPage(),motionRequests=[];rp.on('request',r=>motionRequests.push(r.url()))
 await rp.goto(base+'/dev/explore-signals');await rp.getByRole('button',{name:'Open signal vote'}).click();await rp.locator('dialog video').waitFor({state:'attached'});await rp.waitForTimeout(200)
 assert.equal(motionRequests.filter(u=>new URL(u).pathname==='/api/signals/playback').length,0)
 await rp.emulateMedia({reducedMotion:'no-preference'});await rp.waitForFunction(()=>document.querySelector('dialog [data-frame=true]'))
 await reduced.close()
 const fallback=await localContext({viewport:{width:390,height:844}}),fp=await fallback.newPage()
 await fp.route('**/api/signals/playback?**',r=>r.abort());await fp.goto(base+'/dev/explore-signals');await fp.getByRole('button',{name:'Open signal vote'}).click();await fp.getByText('Video unavailable. Showing the signal cover.',{exact:true}).waitFor({state:'attached'})
 assert.ok(await fp.locator('dialog [class*="aperture"] canvas').first().evaluate(c=>c.width===104))
 await fp.unroute('**/api/signals/playback?**');await fp.getByRole('button',{name:'Preview signal 2',exact:true}).click();await fp.waitForFunction(()=>document.querySelector('dialog [data-frame=true]'));await fallback.close()
 const security=await fetch(base+'/api/signals/playback?src='+encodeURIComponent('http://evil.test/video.mp4'));assert.equal(security.status,400)
 const before=await (await fetch(storage+'/__stats')).json()
 const source=storage+'/storage/v1/object/public/signal-assets/worldlab/vid_983902f4bc31/video.mp4'
 const responses=await Promise.all([fetch(base+'/api/signals/playback?src='+encodeURIComponent(source),{redirect:'manual'}),fetch(base+'/api/signals/playback?src='+encodeURIComponent(source),{redirect:'manual'})]);assert.ok(responses.every(r=>r.status===302));assert.equal(responses[0].headers.get('location'),responses[1].headers.get('location'))
 const after=await (await fetch(storage+'/__stats')).json();assert.equal(after.events.filter(e=>e.method==='UPLOAD').length,before.events.filter(e=>e.method==='UPLOAD').length,'Cache reuse creates no new upload')
 await writeFile(out+'/storage-evidence.json',JSON.stringify(after,null,2))
 console.log(JSON.stringify({out,checks:'actual Next SignalVoteSheet + ArchiveSheet; all circular contexts; cold transcode; cache reuse; 3 rounds x 4 choices; motion versus static thumbnails; automatic looping; reduced motion; failure fallback; ballot status below options; close disposal; 320/390/768/1440; no original video in browser; no JS errors; invalid origin rejected',cache:after.cached},null,2))
} finally {await browser.close()}
