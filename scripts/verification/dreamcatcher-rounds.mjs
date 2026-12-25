// Isolated SQL verification. No network/production credentials or Vitest DB access.
// Usage: node scripts/verification/dreamcatcher-rounds.mjs /path/to/@electric-sql/pglite/dist/index.js
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const { PGlite } = await import(pathToFileURL(process.argv[2]).href)
const db = new PGlite()
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create function auth.uid() returns uuid language sql as $$select null::uuid$$;
create table voyager_profiles(id uuid primary key, display_name text, role text);
create table worlds(id text primary key,name text,name_en text,description text,discoverer_id uuid,discoverer_name text,submitted_by uuid,submitted_at timestamptz,discovery_date date,gradient_from text,gradient_to text,image_path text,lifecycle_state text,is_verified boolean,dreamcatcher_id uuid,vote_scope text,scan_until timestamptz,scan_resolved_at timestamptz);
create type signal_task_type as enum ('visual_match','visual_odd_one','audio_odd_one','audio_match');
create type signal_asset_media as enum ('image','video','audio');
create table signal_threads(id uuid primary key default gen_random_uuid(),world_id text,type signal_task_type,created_by uuid);
create table signal_tasks(id uuid primary key default gen_random_uuid(),thread_id uuid references signal_threads(id),day_index integer,type signal_task_type,prompt text,task_date date,is_published boolean,published_at timestamptz,cosmo_session_id text,created_at timestamptz default now());
create table signal_task_assets(id uuid primary key default gen_random_uuid(),task_id uuid references signal_tasks(id),media signal_asset_media,source_asset_id text,source_url text,processed_url text,processed_path text,display_url text,asset_role text,is_selected boolean,display_order integer);
create table signal_recall_log(task_id uuid references signal_tasks(id) on delete cascade,user_id uuid,sent_at timestamptz);
create table signal_engagement_log(user_id uuid);
create table signal_responses(id uuid primary key default gen_random_uuid(),task_id uuid references signal_tasks(id),user_id uuid,selected_asset_id uuid references signal_task_assets(id),created_at timestamptz default now(),unique(task_id,user_id));
`)
await db.exec(await readFile('supabase/schema_v54.sql','utf8'))
await db.exec(await readFile('supabase/schema_v67.sql','utf8'))
await db.exec(await readFile('supabase/schema_v78.sql','utf8'))
await db.exec(await readFile('supabase/schema_v77.sql','utf8'))
await db.exec(await readFile('supabase/schema_v79.sql','utf8'))
await db.exec(await readFile('supabase/schema_v80.sql','utf8'))
const owner='00000000-0000-4000-8000-000000000001', voter='00000000-0000-4000-8000-000000000002', architect='00000000-0000-4000-8000-000000000003'
await db.query("insert into voyager_profiles values ($1,'Owner','applicant'),($2,'Voter','voyager'),($3,'Architect','architect')",[owner,voter,architect])
const one=async(sql,args=[]) => (await db.query(sql,args)).rows[0]
const submit=async(user,slug,key)=> (await one("select submit_dreamcatcher_round_world($1,$2,'Dream','A long enough dream about a station over the sea',$3) as id",[user,slug,key])).id
const wid=await submit(owner,'kyoto-02','10000000-0000-4000-8000-000000000001')
assert.equal(await submit(owner,'kyoto-02','10000000-0000-4000-8000-000000000001'),wid)
let r=await one('select * from dreamcatcher_rounds where world_id=$1',[wid])
assert.equal(r.round_number,1)
const entry=await one('select * from worlds where id=$1',[wid])
assert.equal(entry.lifecycle_state,'proposed','Submission must use the legacy intake state')
assert.equal(entry.scan_until,null,'Device queue owns the first scan start')
assert.equal(entry.is_verified,false)
assert.match(wid,/^PROP-[0-9A-Z]{8,10}$/,'Preserve the legacy timestamp identifier format')
assert.ok(Math.abs(parseInt(wid.slice(5),36)-Date.now())<10000)
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await one('select status from dreamcatcher_rounds where id=$1',[r.id])).status,'processing','Pending intake must survive the round cron')
assert.equal((await one('select lifecycle_state from worlds where id=$1',[wid])).lifecycle_state,'proposed','Presentation must not promote intake')
assert.equal(Date.parse((await one('select scan_until from worlds where id=$1',[wid])).scan_until),Date.parse((await one('select presentation_ready_at from dreamcatcher_rounds where id=$1',[r.id])).presentation_ready_at))
assert.equal((await one('select count(*)::int n from cosmo_requests')).n,0,'Queue movement does not dispatch before bootstrap')
assert.equal((await one("select has_function_privilege('authenticated','create_observation_world(uuid,text,text,text,text,text,text,timestamptz,uuid)','execute') as allowed")).allowed,false)

const claim=await one('select id as "requestId",input from dreamcatcher_generation_requests where round_id=$1',[r.id])
assert.equal(claim.input.roundId,r.id)
const cid=(await one('select dispatch_dreamcatcher_generation($1,$2) as id',[claim.requestId,['old-batch']])).id
assert.equal((await one('select dispatch_dreamcatcher_generation($1,$2) as id',[claim.requestId,[]])).id,cid)
assert.equal((await one('select lifecycle_state from worlds where id=$1',[wid])).lifecycle_state,'syncing','Bootstrap-confirmed dispatch promotes the world')
assert.deepEqual((await one('select payload from cosmo_requests where id=$1',[cid])).payload,{})
assert.equal((await one('select count(*)::int as n from cosmo_requests')).n,1)
const result={sessionId:'batch-one',assets:[{assetId:'a',media:'video',url:'https://example.com/a.mp4',processedUrl:'https://example.com/processed.mp4',processedPath:'cosmo/a.mp4',posterUrl:'https://example.com/animated.webp',order:0},{assetId:'b',media:'image',url:'https://example.com/b.webp',order:1}]}
await db.query('select complete_dreamcatcher_generation($1,$2)',[claim.requestId,result])
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await one('select count(*)::int as n from signal_tasks')).n,0,'Pre-generated results must stay hidden')
assert.equal((await one('select count(*)::int n from dreamcatcher_notifications')).n,0,'No mail before presentation')
assert.equal((await one('select status from dreamcatcher_rounds where id=$1',[r.id])).status,'processing')
await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 minute' where id=$1",[r.id])
await db.exec('select advance_dreamcatcher_rounds()')
r=await one('select * from dreamcatcher_rounds where id=$1',[r.id])
assert.equal(r.status,'voting_open')
assert.equal((await one('select count(*)::int n from dreamcatcher_notifications')).n,1)
const notice=(await one('select claim_dreamcatcher_notification() as n')).n
assert.equal(notice.initiatorId,owner)
assert.equal(notice.roundId,r.id)
assert.equal((await one('select claim_dreamcatcher_notification() as n')).n,null,'Lease prevents concurrent sends')
await db.query("update dreamcatcher_notifications set lease_until=now()-interval '1 minute' where round_id=$1",[notice.roundId])
const reclaimedNotice=(await one('select claim_dreamcatcher_notification() as n')).n
assert.notEqual(reclaimedNotice.leaseToken,notice.leaseToken)
assert.equal((await one('select finish_dreamcatcher_notification($1,$2,$3,null) as ok',[notice.roundId,notice.leaseToken,'stale'])).ok,false)
await db.query('select finish_dreamcatcher_notification($1,$2,$3,null)',[notice.roundId,reclaimedNotice.leaseToken,'test-provider'])
assert.equal((await one('select claim_dreamcatcher_notification() as n')).n,null,'Sent round cannot resend')
assert.equal((await one('select cosmo_session_id from signal_tasks where id=$1',[r.task_id])).cosmo_session_id,'batch-one')
const storedAsset=await one('select * from signal_task_assets where task_id=$1 and display_order=0',[r.task_id])
assert.equal(storedAsset.processed_url,'https://example.com/processed.mp4')
assert.equal(storedAsset.processed_path,'cosmo/a.mp4')
assert.equal(storedAsset.display_url,'https://example.com/animated.webp')
assert.equal(Date.parse(r.closes_at)-Date.parse(r.opened_at),86400000)
const asset=await one('select id from signal_task_assets where task_id=$1 limit 1',[r.task_id])
await db.query('select respond_dreamcatcher_round($1,$2,$3)',[r.task_id,asset.id,voter])
assert.equal((await one('select count(*)::int as n from dreamcatcher_rounds where world_id=$1',[wid])).n,1,'First vote cannot advance early')
await db.query("update dreamcatcher_rounds set closes_at=now()-interval '1 second' where id=$1",[r.id])
await db.exec('select advance_dreamcatcher_rounds(); select advance_dreamcatcher_rounds()')
assert.equal((await one('select count(*)::int as n from dreamcatcher_rounds where world_id=$1',[wid])).n,2,'Settlement must be idempotent')
const r2=await one('select * from dreamcatcher_rounds where world_id=$1 and round_number=2',[wid])
const next=(await one('select input from dreamcatcher_generation_requests where round_id=$1',[r2.id])).input
assert.equal(next.history[0].feedback.participants,1)
assert.equal(next.history[0].feedback.tiles[0].votes,1)
// Zero-feedback cutoff: only immutable submitter, including when vote_scope excludes applicants.
const c2=await one('select id as "requestId" from dreamcatcher_generation_requests where round_id=$1',[r2.id])
await db.query('select dispatch_dreamcatcher_generation($1,$2)',[c2.requestId,['batch-one']])
assert.deepEqual((await one('select payload from cosmo_requests order by id desc limit 1')).payload,{puzzleType:'visual_match',tiles:[{assetId:'a',votes:1},{assetId:'b',votes:0}]})
assert.equal((await one('select complete_dreamcatcher_generation($1,$2) as accepted',[c2.requestId,result])).accepted,false,'Old batch cannot become the next round')
await db.query('select complete_dreamcatcher_generation($1,$2)',[c2.requestId,{...result,sessionId:'batch-two'}])
await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 minute' where id=$1",[r2.id])
await db.exec('select advance_dreamcatcher_rounds()')
const rr=await one('select * from dreamcatcher_rounds where id=$1',[r2.id])
const a2=await one('select id from signal_task_assets where task_id=$1 limit 1',[rr.task_id])
await db.query("update worlds set vote_scope='voters',discoverer_id=$2 where id=$1",[wid,voter])
await db.query("update dreamcatcher_rounds set closes_at=now()-interval '1 second' where id=$1",[r2.id])
for (const user of [voter,architect]) await assert.rejects(db.query('select respond_dreamcatcher_round($1,$2,$3)',[rr.task_id,a2.id,user]),/original submitter/)
// No cron needed to narrow permissions and let the original owner continue.
await db.query('select respond_dreamcatcher_round($1,$2,$3)',[rr.task_id,a2.id,owner])
await db.query('select respond_dreamcatcher_round($1,$2,$3)',[rr.task_id,a2.id,owner])
assert.equal((await one('select count(*)::int as n from dreamcatcher_rounds where world_id=$1',[wid])).n,3)
assert.equal((await one('select claim_dreamcatcher_notification() as n')).n,null,'Expired fallback must not send new-image mail')
assert.equal((await one('select settlement_reason from dreamcatcher_rounds where id=$1',[r2.id])).settlement_reason,'initiator_fallback')
const c3=await one('select q.id as "requestId" from dreamcatcher_generation_requests q join dreamcatcher_rounds r on r.id=q.round_id where r.world_id=$1 and r.round_number=3',[wid])
await db.query('select dispatch_dreamcatcher_generation($1,$2)',[c3.requestId,['batch-one','batch-two']])
await db.query('select stop_dreamcatcher_world($1,$2)',[wid,owner])
assert.equal((await one('select dispatch_dreamcatcher_generation($1,$2) as id',[c3.requestId,[]])).id,null)
assert.equal((await one('select complete_dreamcatcher_generation($1,$2) as accepted',[c3.requestId,{...result,sessionId:'batch-three'}])).accepted,false)
await assert.rejects(db.query('insert into signal_responses(task_id,user_id,selected_asset_id) values($1,$2,$3)',[rr.task_id,architect,a2.id]),/response action/)
assert.equal((await one("select has_function_privilege('authenticated','respond_dreamcatcher_round(uuid,uuid,uuid)','execute') as allowed")).allowed,false)
// A paused device accepts generation but never begins the front-end work period.
const pausedWorld=await submit(voter,'london-01','10000000-0000-4000-8000-000000000002')
await db.exec('select advance_dreamcatcher_rounds(); select advance_dreamcatcher_jobs()')
const paused=await one('select * from dreamcatcher_rounds where world_id=$1',[pausedWorld])
assert.equal(paused.status,'waiting_capacity')
const pausedClaim=await one('select id as "requestId" from dreamcatcher_generation_requests where round_id=$1',[paused.id])
await db.query('select dispatch_dreamcatcher_generation($1,$2)',[pausedClaim.requestId,[]])
await db.query('select complete_dreamcatcher_generation($1,$2)',[pausedClaim.requestId,result])
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await one('select status from dreamcatcher_rounds where id=$1',[paused.id])).status,'waiting_capacity')
await db.exec("update dreamcatchers set status='idle' where slug='london-01'; select advance_dreamcatcher_rounds()")
await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 minute' where id=$1",[paused.id])
await db.exec('select advance_dreamcatcher_rounds()')
for (let attempt=1;attempt<=3;attempt++) {
  const failedNotice=(await one('select claim_dreamcatcher_notification() as n')).n
  assert.equal(failedNotice.roundId,paused.id)
  await db.query('select finish_dreamcatcher_notification($1,$2,null,$3)',[paused.id,failedNotice.leaseToken,'Provider temporarily unavailable'])
  await db.query("update dreamcatcher_notifications set available_at=now()-interval '1 minute' where round_id=$1",[paused.id])
}
assert.equal((await one('select status from dreamcatcher_notifications where round_id=$1',[paused.id])).status,'failed')
assert.equal((await one('select claim_dreamcatcher_notification() as n')).n,null,'Three failures stop mail retries')
await db.query("update dreamcatcher_rounds set closes_at=now()-interval '1 second' where id=$1",[paused.id])
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await one('select status from dreamcatcher_rounds where id=$1',[paused.id])).status,'awaiting_initiator_feedback')
assert.equal((await one('select count(*)::int as n from dreamcatcher_rounds where world_id=$1',[pausedWorld])).n,1)
// End of presentation releases the device even if assets have not arrived.
const lateWorld=await submit(architect,'tokyo-01','10000000-0000-4000-8000-000000000003')
await db.exec('select advance_dreamcatcher_rounds()')
const late=await one('select * from dreamcatcher_rounds where world_id=$1',[lateWorld])
await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 minute' where id=$1",[late.id])
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await one('select status from dreamcatcher_rounds where id=$1',[late.id])).status,'awaiting_assets')
assert.equal((await one("select status from dreamcatchers where slug='tokyo-01'")).status,'idle')
assert.equal((await one('select count(*)::int as n from signal_tasks where dreamcatcher_round_id=$1',[late.id])).n,0)
// Direct authoring cannot publish/rewrite/delete generated results.
await assert.rejects(db.query("update signal_tasks set is_published=false where id=$1",[r.task_id]),/managed by Dreamcatcher/)
// Queue capacity includes newly accepted requests before cron has admitted them.
await db.exec("update dreamcatchers set queue_capacity=1 where slug='mexico-city-03'")
await submit(owner,'mexico-city-03','10000000-0000-4000-8000-000000000004')
await assert.rejects(submit(voter,'mexico-city-03','10000000-0000-4000-8000-000000000005'),/queue is full/)
// Completed device work releases member admission; pending device work still blocks.
const another=await submit(architect,'tokyo-01','10000000-0000-4000-8000-000000000006')
assert.notEqual(another,lateWorld)
await assert.rejects(submit(architect,'tokyo-01','10000000-0000-4000-8000-000000000007'),/waiting for or using/)
// Real late-asset publication and settlement can return beside a newer observation.
const lateRequest=await one('select id from dreamcatcher_generation_requests where round_id=$1',[late.id])
await db.query('select dispatch_dreamcatcher_generation($1,$2)',[lateRequest.id,[]])
await db.query('select complete_dreamcatcher_generation($1,$2)',[lateRequest.id,{...result,sessionId:'late-batch'}])
await db.exec('select advance_dreamcatcher_rounds()')
const latePublished=await one('select * from dreamcatcher_rounds where id=$1',[late.id])
assert.equal(latePublished.status,'voting_open')
const lateAsset=await one('select id from signal_task_assets where task_id=$1 limit 1',[latePublished.task_id])
await db.query('select respond_dreamcatcher_round($1,$2,$3)',[latePublished.task_id,lateAsset.id,architect])
await db.query("update dreamcatcher_rounds set closes_at=now()-interval '1 second' where id=$1",[late.id])
await db.exec('select advance_dreamcatcher_rounds()')
const returned=await one('select * from dreamcatcher_rounds where world_id=$1 and round_number=2',[lateWorld])
assert.equal(returned.status,'queued')
assert.equal((await one('select status from dreamcatcher_rounds where world_id=$1',[another])).status,'processing')
assert.equal((await one('select count(*)::int n from cosmo_requests where world_id=$1',[lateWorld])).n,1)
// Restoring the intake state must not revive stopped worlds or accept later-round regressions.
await db.query("update worlds set lifecycle_state='stable' where id=$1",[lateWorld])
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await one('select status from dreamcatcher_rounds where id=$1',[returned.id])).status,'cancelled')
const ordinary=(await one("select create_observation_world($1,'Old entry','Old English','Legacy description','Owner','#1a1a2e','#16213e',now()+interval '8 hours',null) id",[owner])).id
assert.notEqual(ordinary,wid)
assert.equal((await one('select lifecycle_state from worlds where id=$1',[ordinary])).lifecycle_state,'proposed')
assert.equal((await one('select count(*)::int n from dreamcatcher_rounds where world_id=$1',[ordinary])).n,0,'Legacy entry does not silently enroll in new rounds')
console.log('PASS: legacy shared intake; command promotion; device-only admission; returning-round coexistence; migration; hidden pre-generation; 24h voting; immutable owner fallback; idempotency; feedback history; Cosmo command deduplication and session fencing; device pause; late assets; queue capacity; protected content and RPC permissions')

await db.exec('alter table voyager_profiles add column registered_at timestamptz')
await db.exec('update voyager_profiles set registered_at=now()')
await db.exec(await readFile('supabase/schema_v53.sql','utf8'))
await db.exec(await readFile('supabase/schema_v86.sql','utf8'))
await db.exec(await readFile('supabase/schema_v136.sql','utf8'))
await db.exec(await readFile('supabase/schema_v137.sql','utf8'))
await db.exec("update dreamcatcher_generation_requests set available_at='infinity'")
const applicant = '00000000-0000-4000-8000-000000000004'
const unregistered = '00000000-0000-4000-8000-000000000005'
const registeredVoter = '00000000-0000-4000-8000-000000000006'
await db.query("insert into voyager_profiles values ($1,'Reporter','applicant',now()),($2,'Shell','applicant',null),($3,'Reader','applicant',now())",
  [applicant, unregistered, registeredVoter])
await db.exec(`insert into dreamcatchers(slug,code,name,city,country,location,time_zone) values
  ('test-one','TEST1','Test One','One','Test','Test One','UTC'),
  ('test-two','TEST2','Test Two','Two','Test','Test Two','UTC')`)
const firstKey = '20000000-0000-4000-8000-000000000001'
const secondKey = '20000000-0000-4000-8000-000000000002'
const submitRegistered = async (user, slug, key) =>
  (await one("select submit_registered_parallax_observation($1,$2,'Registered report','A long enough dream about a station over the sea',$3) id", [user, slug, key])).id
await assert.rejects(submit(unregistered, 'test-one', firstKey), /Complete your registration/)
await assert.rejects(submit(owner, 'test-two', firstKey), /Finish your current observation/)
const entryId = await submitRegistered(applicant, 'test-one', firstKey)
assert.equal(await submit(applicant, 'test-one', firstKey), entryId)
await assert.rejects(submit(applicant, 'test-two', secondKey), /Finish your current observation/)
await assert.rejects(db.query('select stop_dreamcatcher_world($1,$2)', [entryId, applicant]), /final result/)
await assert.rejects(db.query("update worlds set lifecycle_state='stable' where id=$1", [entryId]), /must finish/)

for (let roundNumber = 1; roundNumber <= 3; roundNumber++) {
  await db.exec('select advance_dreamcatcher_rounds()')
  const round = await one('select * from dreamcatcher_rounds where world_id=$1 and round_number=$2', [entryId, roundNumber])
  assert.equal(round.status, 'processing')
  const request = await one('select id from dreamcatcher_generation_requests where round_id=$1', [round.id])
  let claim = await one('select * from claim_dreamcatcher_worldlab(1)')
  assert.equal(claim.id, request.id)
  assert.equal(await one('select * from claim_dreamcatcher_worldlab(1)'), undefined, 'A leased request cannot be claimed twice')
  assert.equal((await one('select dispatch_dreamcatcher_generation($1,$2) as id', [request.id, []])).id, null)
  const requestId = `putopia-dreamcatcher-${request.id}`
  const payload = { requestId, worldId: entryId, roundNumber, targets: [{ candidateId: 'a' }, { candidateId: 'b' }] }
  assert.equal((await one('select prepare_dreamcatcher_worldlab($1,$2,$3) ok', [request.id, claim.lease, payload])).ok, true)
  const batchId = `bat_00000000000${roundNumber}`
  if (roundNumber === 1) {
    // An uncertain prepare response must not erase the saved request payload.
    await db.query("select save_dreamcatcher_worldlab($1,$2,'{}','failed','timeout',now())", [request.id, claim.lease])
    const reclaimed = await one('select * from claim_dreamcatcher_worldlab(1)')
    assert.deepEqual(reclaimed.state.payload, payload)
    assert.equal((await one('select save_dreamcatcher_worldlab($1,$2,$3,null,null,null) ok', [request.id, claim.lease, { batchId }])).ok, false)
    claim = reclaimed
  }
  await db.query('select save_dreamcatcher_worldlab($1,$2,$3,null,null,null)', [request.id, claim.lease, { batchId }])
  await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 minute' where id=$1", [round.id])
  await db.exec('select advance_dreamcatcher_rounds()')
  assert.equal((await one('select status from dreamcatcher_rounds where id=$1', [round.id])).status, 'awaiting_assets')
  await assert.rejects(submit(applicant, 'test-two', secondKey), /Finish your current observation/)
  const worldlabAssets = ['a', 'b'].map((candidateId, order) => ({
    assetId: `vid_0000000000${roundNumber}${order}`, candidateId, media: 'video', order,
    url: `https://example.com/${candidateId}.mp4`, processedUrl: `https://example.com/archive-${candidateId}.mp4`,
    posterUrl: `https://example.com/${candidateId}.png`,
  }))
  const state = { payload, batchId }
  const worldlabResult = { sessionId: `explore-r${roundNumber}-${requestId}`, assets: worldlabAssets }
  await assert.rejects(db.query('select complete_dreamcatcher_worldlab($1,$2,$3,$4)', [request.id, claim.lease, state, {
    ...worldlabResult, assets: [worldlabAssets[0], { ...worldlabAssets[1], candidateId: 'a' }],
  }]), /distinct WorldLab candidates/)
  assert.equal((await one('select complete_dreamcatcher_worldlab($1,$2,$3,$4) ok', [request.id, claim.lease, state, worldlabResult])).ok, true)
  await db.exec('select advance_dreamcatcher_rounds()')
  const published = await one('select * from dreamcatcher_rounds where id=$1', [round.id])
  assert.equal(Date.parse(published.closes_at) - Date.parse(published.opened_at), 36 * 3600000)
  const option = await one('select id from signal_task_assets where task_id=$1 and source_asset_id=$2', [published.task_id, worldlabAssets[1].assetId])
  await assert.rejects(db.query('select respond_dreamcatcher_round($1,$2,$3)', [published.task_id, option.id, unregistered]), /Complete your registration/)
  if (roundNumber < 3) {
    await db.query('select respond_registered_parallax_round($1,$2,$3)', [published.task_id, option.id, registeredVoter])
  }
  await assert.rejects(submit(applicant, 'test-two', secondKey), /Finish your current observation/)
  await db.query("update dreamcatcher_rounds set closes_at=now()-interval '1 second' where id=$1", [round.id])
  await db.exec('select advance_dreamcatcher_rounds()')
  if (roundNumber === 3) {
    assert.equal((await one('select status from dreamcatcher_rounds where id=$1', [round.id])).status, 'awaiting_initiator_feedback')
    await assert.rejects(submit(applicant, 'test-two', secondKey), /Finish your current observation/)
    await db.query('select respond_dreamcatcher_round($1,$2,$3)', [published.task_id, option.id, applicant])
  }
}
assert.equal((await one('select count(*)::int as n from dreamcatcher_rounds where world_id=$1', [entryId])).n, 3)
assert.equal((await one('select status from dreamcatcher_jobs where world_id=$1', [entryId])).status, 'completed')
assert.equal((await one('select lifecycle_state from worlds where id=$1', [entryId])).lifecycle_state, 'stable')
assert.equal((await one('select url from world_final_assets where world_id=$1', [entryId])).url, 'https://example.com/archive-b.mp4')
const legacyRecoveryWorld = await submit(applicant, 'test-two', secondKey)
assert.notEqual(legacyRecoveryWorld, entryId)
const legacyRecovery = await one('select q.id,r.id as round_id from dreamcatcher_generation_requests q join dreamcatcher_rounds r on r.id=q.round_id where r.world_id=$1', [legacyRecoveryWorld])
const originalCommand = (await one('select dispatch_dreamcatcher_generation($1,$2) id', [legacyRecovery.id, ['old']])).id
await db.query("update dreamcatcher_rounds set status='awaiting_assets' where id=$1", [legacyRecovery.round_id])
assert.equal((await one('select recover_dreamcatcher_with_worldlab($1) ok', [legacyRecovery.id])).ok, false, 'A running legacy command is not migrated')
await db.query("update dreamcatcher_generation_requests set status='failed' where id=$1", [legacyRecovery.id])
assert.equal((await one('select recover_dreamcatcher_with_worldlab($1) ok', [legacyRecovery.id])).ok, true)
assert.equal((await one('select recover_dreamcatcher_with_worldlab($1) ok', [legacyRecovery.id])).ok, true)
assert.equal((await one('select cosmo_request_id from dreamcatcher_generation_requests where id=$1', [legacyRecovery.id])).cosmo_request_id, originalCommand)
assert.equal((await one('select complete_dreamcatcher_generation($1,$2) ok', [legacyRecovery.id, result])).ok, false)
assert.equal((await one('select * from claim_dreamcatcher_worldlab(1)')).id, legacyRecovery.id)
assert.equal((await one("select has_function_privilege('authenticated','recover_dreamcatcher_with_worldlab(uuid)','execute') ok")).ok, false)
console.log('PASS: registered admission and voting; cross-array lock; three WorldLab rounds; idempotency and lease fencing; final publication and slot release; opt-in legacy recovery')

await db.exec('alter table worlds add column is_test boolean not null default false')
await db.exec(await readFile('supabase/schema_v138.sql','utf8'))
await db.exec(`update dreamcatcher_rounds set status='cancelled' where status not in ('settled','cancelled');
  update dreamcatcher_jobs set status='withdrawn' where status<>'completed';
  update dreamcatcher_generation_requests set available_at='infinity';
  update dreamcatcher_notifications set status='cancelled' where status in ('sending','pending');`)
const queueReplay = async worldId => (await one("select queue_explore_replay($1,now()+interval '1 minute') ok", [worldId])).ok
assert.equal(await queueReplay(entryId), false, 'Confirmed archives cannot enter the replay')
assert.equal(await queueReplay(legacyRecoveryWorld), true)
assert.equal(await queueReplay(legacyRecoveryWorld), true)
assert.equal(await queueReplay(ordinary), true, 'Legacy proposals without a queue job can start Explore')
assert.equal((await one('select count(*)::int n from dreamcatcher_rounds where world_id=$1 and explore_cycle=2', [legacyRecoveryWorld])).n, 1)
assert.equal(await one('select * from claim_dreamcatcher_worldlab(1)'), undefined, 'No WorldLab calls before search starts')
await db.query('update dreamcatcher_rounds set search_minutes=14 where world_id=$1 and explore_cycle=2', [legacyRecoveryWorld])
await db.exec(await readFile('supabase/schema_v142.sql', 'utf8'))

let priorAssetIds = []
for (let idx = 1; idx <= 3; idx++) {
  await db.exec('select advance_dreamcatcher_rounds()')
  const round = await one('select * from dreamcatcher_rounds where world_id=$1 and explore_cycle=2 and round_number=$2', [legacyRecoveryWorld, idx])
  assert.equal(round.status, 'processing')
  assert.ok(round.search_minutes >= 30 && round.search_minutes <= 60)
  assert.equal(Date.parse(round.presentation_ready_at) - Date.parse(round.processing_started_at), round.search_minutes * 60000)
  assert.equal((await one("select count(*)::int as n from dreamcatcher_rounds where status='processing'")).n, 1)
  const claim = await one('select * from claim_dreamcatcher_worldlab(1)')
  assert.equal(claim.input.exploreRules, 2)
  assert.equal(claim.input.exploreCycle, 2)
  assert.equal(claim.input.roundNumber, idx)
  const count = 5 - idx
  if (idx > 1) assert.deepEqual(claim.input.history.at(-1).feedback.survivingAssetIds, priorAssetIds)
  const batchId = `bat_10000000000${idx}`
  const requestId = `putopia-dreamcatcher-${claim.id}`
  const targets = Array.from({ length: count }, (_, i) => ({ candidateId: `candidate-${i}` }))
  const payload = { requestId, worldId: legacyRecoveryWorld, roundNumber: idx, targets }
  await db.query('select prepare_dreamcatcher_worldlab($1,$2,$3)', [claim.id, claim.lease, payload])
  await db.query('select save_dreamcatcher_worldlab($1,$2,$3,null,null,null)', [claim.id, claim.lease, { batchId }])
  const assets = targets.map(({ candidateId }, order) => ({ assetId: `vid_1000000000${idx}${order}`, candidateId, media: 'video', order,
    url: `https://example.com/${idx}-${order}.mp4`, processedUrl: `https://example.com/archive-${idx}-${order}.mp4`, posterUrl: 'https://example.com/cover.png' }))
  const sessionId = `explore-r${idx}-${requestId}`
  const state = { payload, batchId }
  await assert.rejects(db.query('select complete_dreamcatcher_worldlab($1,$2,$3,$4)', [claim.id, claim.lease, state, { sessionId, assets: assets.slice(0,-1) }]), /distinct WorldLab candidates/)
  await db.query('select complete_dreamcatcher_worldlab($1,$2,$3,$4)', [claim.id, claim.lease, state, { sessionId, assets }])
  await db.exec('select advance_dreamcatcher_rounds()')
  assert.equal((await one('select task_id from dreamcatcher_rounds where id=$1', [round.id])).task_id, null)
  await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 minute' where id=$1", [round.id])
  await db.exec('select advance_dreamcatcher_rounds()')
  const published = await one('select * from dreamcatcher_rounds where id=$1', [round.id])
  assert.equal(Date.parse(published.closes_at)-Date.parse(published.opened_at), 24 * 3600000)
  const signal = await one('select id from signal_task_assets where task_id=$1 order by display_order limit 1', [published.task_id])
  const readyNotice = (await one('select claim_dreamcatcher_notification() notice')).notice
  assert.equal(readyNotice.kind, 'signals_ready')
  assert.equal(readyNotice.taskId, published.task_id)
  await db.query("select finish_dreamcatcher_notification($1,$2,'test-send',null)", [round.id, readyNotice.leaseToken])
  if (idx !== 1) await db.query('select respond_registered_parallax_round($1,$2,$3)', [published.task_id, signal.id, registeredVoter])
  await db.query("update dreamcatcher_rounds set closes_at=now()-interval '1 second' where id=$1", [round.id])
  await db.exec('select advance_dreamcatcher_rounds();select advance_dreamcatcher_rounds()')
  if (idx === 1) {
    assert.equal((await one('select status from dreamcatcher_rounds where id=$1', [round.id])).status, 'awaiting_initiator_feedback')
    assert.equal((await one('select count(*)::int n from dreamcatcher_rounds where world_id=$1 and explore_cycle=2', [legacyRecoveryWorld])).n, 1)
    const pausedNotice = (await one('select claim_dreamcatcher_notification() notice')).notice
    assert.equal(pausedNotice.kind, 'owner_reminder')
    assert.equal((await one('select claim_dreamcatcher_notification() notice')).notice, null, 'Only one zero-vote reminder')
    await assert.rejects(db.query('select respond_registered_parallax_round($1,$2,$3)', [published.task_id, signal.id, registeredVoter]), /original submitter/)
    await db.query('select respond_registered_parallax_round($1,$2,$3)', [published.task_id, signal.id, applicant])
    await db.query("update dreamcatcher_generation_requests q set available_at='infinity' from dreamcatcher_rounds r where q.round_id=r.id and r.world_id=$1", [ordinary])
    await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 minute' where world_id=$1 and status='processing'", [ordinary])
  }
  if (idx < 3) {
    const feedback = (await one('select feedback from dreamcatcher_rounds where id=$1', [round.id])).feedback
    priorAssetIds = assets.slice(0,-1).map(asset => asset.assetId)
    assert.deepEqual(feedback.survivingAssetIds, priorAssetIds)
    assert.equal(feedback.eliminatedAssetId, assets.at(-1).assetId)
  }
}
assert.equal((await one('select count(*)::int n from dreamcatcher_rounds where world_id=$1 and explore_cycle=2', [legacyRecoveryWorld])).n, 3)
assert.equal((await one('select url from world_final_assets where world_id=$1', [legacyRecoveryWorld])).url, 'https://example.com/archive-3-0.mp4')
assert.equal((await one('select lifecycle_state from worlds where id=$1', [legacyRecoveryWorld])).lifecycle_state, 'stable')
console.log('PASS: Explore replay retains archive protection, shared search queue, 4 → 3 → 2 candidate sets, 24h voting, zero-vote pause and notification, original-author resume, and one confirmed winner')

await db.exec(`create table auth.users(id uuid primary key,is_anonymous boolean default false);
  insert into auth.users select id,false from voyager_profiles;
  update worlds set is_test=true;
  update dreamcatcher_rounds set status='cancelled' where status not in ('settled','cancelled');
  update dreamcatcher_jobs set status='withdrawn' where status<>'completed';
  update dreamcatcher_generation_requests set available_at='infinity';
  insert into dreamcatchers(slug,code,name,city,country,location,time_zone) values
   ('bay-area-01','BAY','Bay Area','Bay Area','US','Bay Area','UTC') on conflict(slug) do update set status='idle';`)
const oldest = (await one("select create_observation_world($1,'First original','First original','A station just beyond the fog','Voyager','#080c20','#080c20',null,null) id", [applicant])).id
const nextOld = (await one("select create_observation_world($1,'Second original','Second original','An empty blue pier under the moon','Voyager','#080c20','#080c20',null,null) id", [registeredVoter])).id
await db.query("update worlds set is_test=false,submitted_at=now()-interval '2 days' where id=$1", [oldest])
await db.query("update worlds set is_test=false,submitted_at=now()-interval '1 day' where id=$1", [nextOld])
await db.query("update worlds set is_test=false where id=$1", [entryId])
await db.exec(await readFile('supabase/schema_v134.sql','utf8'))
assert.equal((await one('select stage_explore_replay_queue(now()) n')).n, 2)
assert.equal((await one('select stage_explore_replay_queue(now()) n')).n, 0)
assert.deepEqual((await db.query('select world_id from explore_replay_queue order by submitted_at')).rows.map(r=>r.world_id), [oldest,nextOld])
assert.equal(await one('select id from dreamcatcher_rounds where world_id=$1', [oldest]), undefined, 'Pre-staging does not admit or generate')
await db.exec(await readFile('supabase/schema_v140.sql','utf8'))
await db.exec('update explore_replay_queue set search_minutes=14')
await db.exec(await readFile('supabase/schema_v141.sql','utf8'))
assert.equal((await one('select count(*)::int n from explore_replay_queue where search_minutes between 30 and 60')).n, 2)
const newReporter = '00000000-0000-4000-8000-000000000007'
const submissionKey = '10000000-0000-4000-8000-000000000017'
await db.query("insert into voyager_profiles(id,display_name,role,registered_at) values($1,'New operative','applicant',now())", [newReporter])
await db.query('insert into auth.users(id,is_anonymous) values($1,false)', [newReporter])
const hold = async (user, key) => (await one("select stage_registered_parallax_observation($1,'New signal','A signal passed slowly across the dark water',$2) id", [user,key])).id
const held = await hold(newReporter, submissionKey)
assert.equal(await hold(newReporter, submissionKey), held, 'Retry reuses its pre-staged report')
await assert.rejects(hold(newReporter, '10000000-0000-4000-8000-000000000018'), /Finish your current observation/)
await assert.rejects(hold(applicant, '10000000-0000-4000-8000-000000000019'), /Finish your current observation/)
await assert.rejects(hold(unregistered, '10000000-0000-4000-8000-000000000020'), /Complete your registration/)
assert.equal(await one('select id from dreamcatcher_jobs where world_id=$1', [held]), undefined)
assert.equal(await one('select id from dreamcatcher_rounds where world_id=$1', [held]), undefined)
assert.deepEqual((await db.query('select world_id from explore_replay_queue order by submitted_at')).rows.map(r=>r.world_id), [oldest,nextOld,held])
const heldSearch = (await one('select search_minutes from explore_replay_queue where world_id=$1', [held])).search_minutes
assert.ok(heldSearch >= 30 && heldSearch <= 60)
assert.equal((await one("select has_function_privilege('authenticated','stage_registered_parallax_observation(uuid,text,text,uuid)','execute') allowed")).allowed,false)
await db.exec(await readFile('supabase/schema_v139.sql','utf8'))
assert.equal((await one("select is_public from dreamcatchers where slug='london-01'")).is_public, false)
await db.exec(`create schema membership_private;
  create function membership_private.access_role_for(p_user uuid) returns text
    language sql as $$select role from public.voyager_profiles where id = p_user$$;
  create function public.has_bound_console(uuid) returns boolean language sql as $$select false$$;
  create table public.mission_acceptances(user_id uuid);
`)
await db.exec(await readFile('supabase/schema_v124.sql','utf8'))
await assert.rejects(db.query('select advance_dreamcatcher_rounds()'), /Voyager membership is required/)
assert.equal((await one('select admitted_at from explore_replay_queue where world_id=$1', [oldest])).admitted_at, null)
await db.exec(await readFile('supabase/schema_v144.sql','utf8'))
await assert.rejects(db.query(`insert into dreamcatcher_jobs(dreamcatcher_id,world_id,submitted_by,status,orchestration)
  select id,$1,$2,'awaiting_dispatch','dreamcatcher_rounds' from dreamcatchers where slug='bay-area-01'`,
  [ordinary, newReporter]), /Voyager membership is required/)
await assert.rejects(db.query('insert into mission_acceptances(user_id) values($1)', [newReporter]), /bound Multiverse Console/)
await db.exec('select advance_dreamcatcher_rounds()')
const head = await one('select r.*,d.slug from dreamcatcher_rounds r join dreamcatchers d on d.id=r.dreamcatcher_id where r.world_id=$1', [oldest])
assert.equal(head.slug,'bay-area-01')
assert.equal(head.status,'processing')
assert.equal(head.search_minutes, (await one('select search_minutes from explore_replay_queue where world_id=$1', [oldest])).search_minutes)
assert.equal(await one('select id from dreamcatcher_rounds where world_id=$1', [nextOld]), undefined)
await db.exec('begin')
await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '2 days' where id=$1", [head.id])
await db.exec('select advance_dreamcatcher_rounds();select advance_dreamcatcher_rounds();')
assert.equal((await one('select status from dreamcatcher_rounds where id=$1',[head.id])).status, 'awaiting_assets')
assert.equal((await one('select admitted_at from explore_replay_queue where world_id=$1',[nextOld])).admitted_at,null, 'Elapsed timer does not skip missing WorldLab signals')
await db.exec('rollback')
const hq = await one('select * from claim_dreamcatcher_worldlab(1)')
const hTargets = Array.from({length:4},(_,i)=>({candidateId:`queued-${i}`}))
const hPayload = {requestId:`putopia-dreamcatcher-${hq.id}`,worldId:oldest,roundNumber:1,targets:hTargets}
const hBatchId = 'bat_500000000000'
await db.query('select prepare_dreamcatcher_worldlab($1,$2,$3)',[hq.id,hq.lease,hPayload])
await db.query('select save_dreamcatcher_worldlab($1,$2,$3,null,null,null)',[hq.id,hq.lease,{batchId:hBatchId}])
const hAssets = hTargets.map(({candidateId},order)=>({assetId:`vid_50000000000${order}`,candidateId,media:'video',order,url:'https://example.com/clip.mp4',processedUrl:'https://example.com/archive.mp4',posterUrl:'https://example.com/cover.png'}))
await db.query('select complete_dreamcatcher_worldlab($1,$2,$3,$4)',[hq.id,hq.lease,{payload:hPayload,batchId:hBatchId},{sessionId:`explore-r1-${hPayload.requestId}`,assets:hAssets}])
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await one('select status from dreamcatcher_rounds where id=$1',[head.id])).status, 'processing')
assert.equal(await one('select round_id from dreamcatcher_notifications where round_id=$1', [head.id]), undefined, 'Ready media alone must not send a notification')
await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 minute' where id=$1", [head.id])
await db.exec('select advance_dreamcatcher_rounds()')
const openHead = await one('select status,task_id from dreamcatcher_rounds where id=$1', [head.id])
assert.equal(openHead.status, 'voting_open')
assert.equal((await one('select status from dreamcatcher_rounds where world_id=$1',[nextOld])).status,'processing')
const firstVoteAsset = await one('select id from signal_task_assets where task_id=$1 order by display_order limit 1', [openHead.task_id])
await assert.rejects(db.query('select respond_registered_parallax_round($1,$2,$3)', [openHead.task_id, firstVoteAsset.id, unregistered]), /Complete your registration/)
await db.query('update auth.users set is_anonymous=true where id=$1', [newReporter])
await assert.rejects(db.query('select respond_registered_parallax_round($1,$2,$3)', [openHead.task_id, firstVoteAsset.id, newReporter]), /Complete your registration/)
await db.query('select respond_registered_parallax_round($1,$2,$3)', [openHead.task_id, firstVoteAsset.id, registeredVoter])
assert.equal((await one('select count(*)::int n from signal_responses where task_id=$1 and user_id=$2', [openHead.task_id, registeredVoter])).n, 1)
const firstNotice = (await one('select claim_dreamcatcher_notification() notice')).notice
assert.equal(firstNotice.initiatorId, applicant)
assert.equal(firstNotice.taskId, openHead.task_id)
assert.equal(firstNotice.kind, 'signals_ready')
console.log('PASS: registered reporters and voters pass the Explore guards; legacy membership and missions remain gated; Round 1 mail waits for publication')

await db.query('update auth.users set is_anonymous=false where id=$1', [newReporter])
const readRound = id => one('select * from dreamcatcher_rounds where world_id=$1 order by round_number desc limit 1', [id])
const inFlight = await readRound(nextOld)
await db.query("update explore_replay_queue set staged_at=submitted_at-interval '1 second' where world_id=$1", [held])
await db.exec(await readFile('supabase/schema_v148.sql', 'utf8'))
const afterMigration = await readRound(nextOld)
assert.equal(afterMigration.search_minutes, inFlight.search_minutes)
assert.equal(Date.parse(afterMigration.presentation_ready_at), Date.parse(inFlight.presentation_ready_at))
const queued = await one('select search_minutes,priority_report from explore_replay_queue where world_id=$1', [held])
assert.ok(queued.search_minutes >= 60 && queued.search_minutes <= 120)
assert.equal(queued.priority_report, false)
assert.equal((await one('select staged_at >= submitted_at as valid from explore_replay_queue where world_id=$1', [held])).valid, true)

const priorityWorlds = []
for (const suffix of ['8', '9']) {
  const user = '00000000-0000-4000-8000-00000000000' + suffix
  await db.query("insert into voyager_profiles(id,display_name,role,registered_at) values($1,'Priority operative','applicant',now())", [user])
  await db.query('insert into auth.users(id,is_anonymous) values($1,false)', [user])
  const key = '10000000-0000-4000-8000-00000000001' + suffix
  const id = await hold(user, key)
  assert.equal(await hold(user, key), id, 'Retry keeps the original priority entry')
  const staged = await one('select search_minutes,priority_report from explore_replay_queue where world_id=$1', [id])
  assert.ok(staged.search_minutes >= 30 && staged.search_minutes <= 60)
  assert.equal(staged.priority_report, true)
  // The fixture can create both reports inside one clock tick. Give them distinct arrival times.
  await db.query("update explore_replay_queue set submitted_at=now()-make_interval(secs=>$2) where world_id=$1", [id, 10 - Number(suffix)])
  priorityWorlds.push(id)
}
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(nextOld)).status, 'processing')
assert.equal(await readRound(priorityWorlds[0]), undefined, 'No new report interrupts the current search')

let previous = nextOld
for (const id of [...priorityWorlds, held]) {
  await db.query("update dreamcatcher_jobs set status='withdrawn' where world_id=$1", [previous])
  await db.exec('select advance_dreamcatcher_rounds()')
  const round = await readRound(id)
  assert.equal(round.status, 'processing', 'New reports go next in FIFO order, then the oldest backlog resumes')
  const staged = await one('select search_minutes from explore_replay_queue where world_id=$1', [id])
  assert.equal(round.search_minutes, staged.search_minutes)
  assert.equal(Date.parse(round.presentation_ready_at) - Date.parse(round.processing_started_at), round.search_minutes * 60_000)
  previous = id
}
console.log('PASS: v148 preserves current search and prioritizes new 30–60 minute reports before the 60–120 minute backlog')

await db.exec(await readFile('supabase/schema_v145.sql', 'utf8'))
async function openShortBallot(worldId, optionCount, sequence) {
  const round = await readRound(worldId)
  assert.equal(round.status, 'processing')
  const work = await one('select * from claim_dreamcatcher_worldlab(1)')
  assert.equal(work.input.worldId, worldId)
  const batchId = `bat_70000000000${sequence}`
  const requestId = `putopia-dreamcatcher-${work.id}`
  const targets = Array.from({ length: round.round_number === 1 ? 4 : optionCount }, (_, i) => ({ candidateId: `short-${i}` }))
  const payload = { requestId, worldId, roundNumber: round.round_number, targets }
  const assets = targets.slice(0, optionCount).map(({ candidateId }, order) => ({
    assetId: `vid_7000000000${sequence}${order}`, candidateId, order, media: 'video',
    url: 'https://example.com/short.mp4', processedUrl: 'https://example.com/short-archive.mp4', posterUrl: 'https://example.com/short.webp',
  }))
  await db.query('select prepare_dreamcatcher_worldlab($1,$2,$3)', [work.id, work.lease, payload])
  await db.query('select save_dreamcatcher_worldlab($1,$2,$3,null,null,null)', [work.id, work.lease, { batchId }])
  await db.query('select complete_dreamcatcher_worldlab($1,$2,$3,$4)', [work.id, work.lease, { payload, batchId }, { sessionId: `explore-r${round.round_number}-${requestId}`, assets }])
  await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 second' where id=$1", [round.id])
  await db.exec('select advance_dreamcatcher_rounds()')
  const published = await readRound(worldId)
  assert.equal(published.status, 'voting_open')
  const choice = await one('select id from signal_task_assets where task_id=$1 order by display_order limit 1', [published.task_id])
  await db.query('select respond_registered_parallax_round($1,$2,$3)', [published.task_id, choice.id, registeredVoter])
  await db.query("update dreamcatcher_rounds set closes_at=now()-interval '1 second' where id=$1", [published.id])
}

await openShortBallot(held, 2, 1)
await assert.rejects(db.query('select advance_dreamcatcher_rounds()'), /must finish its voting rounds/)
assert.equal((await readRound(held)).status, 'voting_open', 'The old guard rolls back settlement and the scheduler')
await db.exec(await readFile('supabase/schema_v150.sql', 'utf8'))
const updateStable = id => db.query("update worlds set lifecycle_state='stable' where id=$1", [id])
await assert.rejects(updateStable(held), /must finish its voting rounds/)
const threeOptionWorld = await hold('00000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000028')
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(held)).status, 'settled')
assert.equal((await one('select lifecycle_state from worlds where id=$1', [held])).lifecycle_state, 'stable')
assert.equal((await one('select count(*)::int n from world_final_assets where world_id=$1', [held])).n, 1)
assert.equal((await readRound(threeOptionWorld)).status, 'processing', 'The next report starts once the scheduler can settle the short ballot')

await openShortBallot(threeOptionWorld, 3, 2)
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(threeOptionWorld)).round_number, 2)
await assert.rejects(updateStable(threeOptionWorld), /must finish its voting rounds/)
await openShortBallot(threeOptionWorld, 2, 3)
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(threeOptionWorld)).status, 'settled')
assert.equal((await one('select lifecycle_state from worlds where id=$1', [threeOptionWorld])).lifecycle_state, 'stable')
assert.equal((await one('select count(*)::int n from world_final_assets where world_id=$1', [threeOptionWorld])).n, 1)
console.log('PASS: the variable-round guard settles both 2 → 1 and 3 → 2 → 1 ballots, preserves the early-publication guard, and releases the search lane')

await db.exec(await readFile('supabase/schema_v149.sql', 'utf8'))
await db.exec(await readFile('supabase/schema_v151.sql', 'utf8'))
const author = '00000000-0000-4000-8000-000000000008'
const otherAuthor = '00000000-0000-4000-8000-000000000009'
const rejectedWorld = await hold(author, '10000000-0000-4000-8000-000000000038')
await db.exec('select advance_dreamcatcher_rounds()')
const nextWorld = await hold(otherAuthor, '10000000-0000-4000-8000-000000000039')
async function claimReviewWork(worldId) {
  const work = await one('select * from claim_dreamcatcher_worldlab(1)')
  assert.equal(work.input.worldId, worldId)
  await db.query('select prepare_dreamcatcher_worldlab($1,$2,$3)', [work.id, work.lease, {
    requestId: `putopia-dreamcatcher-${work.id}`, worldId, roundNumber: work.input.roundNumber,
    worldDescription: work.input.dream.description,
  }])
  return work
}
const authorWork = await claimReviewWork(rejectedWorld)
const originalFindings = [{source:'worldDescription', field:'worldDescription', candidateId:null, reason:'Original text could not be accepted', rule:'real_person', checkId:'chk_test_original'}]
const recordRejection = (work, findings) => one('select reject_dreamcatcher_worldlab_input($1,$2,$3) as ok', [work.id, work.lease, JSON.stringify(findings)])
assert.equal((await one('select claim_dreamcatcher_revision_mail() as notice')).notice, null)
assert.equal((await recordRejection(authorWork, originalFindings)).ok, true)
assert.equal((await recordRejection(authorWork, originalFindings)).ok, false, 'A stale lease cannot send another notice')
assert.equal((await readRound(rejectedWorld)).status, 'input_rejected')
assert.equal((await one('select count(*)::int n from claim_dreamcatcher_worldlab(1)')).n, 0, 'Rejected payloads are never claimed for retry')
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(nextWorld)).status, 'processing', 'The next report takes the search slot')
const authorNotice = (await one('select claim_dreamcatcher_revision_mail() as notice')).notice
assert.equal(authorNotice.worldId, rejectedWorld)
assert.equal(authorNotice.initiatorId, author)
assert.equal((await one('select claim_dreamcatcher_revision_mail() as notice')).notice, null)
assert.equal((await one('select finish_dreamcatcher_revision_mail($1,$2,$3,null) as ok', [authorNotice.reviewId, authorNotice.leaseToken, 'fake-provider'])).ok, true)
assert.equal((await one('select claim_dreamcatcher_revision_mail() as notice')).notice, null)
assert.equal((await one("select has_table_privilege('authenticated','dreamcatcher_input_reviews','select') as allowed")).allowed, false)
assert.equal((await one("select has_function_privilege('authenticated','revise_dreamcatcher_observation(uuid,text,uuid,text)','execute') as allowed")).allowed, false)

const work2 = await claimReviewWork(nextWorld)
const systemFindings = [{source:'instruction', field:'targets[0].instruction', candidateId:'one', reason:'Operator review is needed', rule:'real_person', checkId:'chk_test_system'}]
assert.equal((await recordRejection(work2, systemFindings)).ok, true)
assert.equal((await one('select claim_dreamcatcher_revision_mail() as notice')).notice, null, 'System instructions never email their world author')
assert.equal((await one('select retry_dreamcatcher_generation($1) as ok', [work2.id])).ok, false, 'Manual recheck cannot resend a rejected payload')
const systemReview = await one('select id,findings from dreamcatcher_input_reviews where round_id=$1', [(await readRound(nextWorld)).id])
assert.equal(systemReview.findings[0].checkId, 'chk_test_system')
const revise = (user, worldId, reviewId, description) => one('select revise_dreamcatcher_observation($1,$2,$3,$4) as ok', [user, worldId, reviewId, description])
const betterReport = 'A revised report about a station drifting above the sea.'
assert.equal((await revise(otherAuthor, rejectedWorld, authorNotice.reviewId, betterReport)).ok, false)
assert.equal((await revise(otherAuthor, nextWorld, systemReview.id, betterReport)).ok, false)
assert.equal((await revise(author, rejectedWorld, authorNotice.reviewId, authorWork.input.dream.description)).ok, false)
assert.equal((await revise(author, rejectedWorld, authorNotice.reviewId, betterReport)).ok, true)
assert.equal((await revise(author, rejectedWorld, authorNotice.reviewId, betterReport)).ok, true, 'A lost save response does not start another run')
await db.exec('select advance_dreamcatcher_rounds()')
const revisedWork = await claimReviewWork(rejectedWorld)
assert.notEqual(revisedWork.id, authorWork.id)
assert.equal(revisedWork.input.dream.description, betterReport)
assert.equal(revisedWork.input.roundId, authorWork.input.roundId)
assert.equal((await recordRejection(revisedWork, originalFindings)).ok, true)
const revisedNotice = (await one('select claim_dreamcatcher_revision_mail() as notice')).notice
assert.notEqual(revisedNotice.reviewId, authorNotice.reviewId, 'A separate rejection may send one new notice')
console.log('PASS: explicit rejection releases the queue, private author notices are leased once per revision, and an edited report rejoins its original round with a new request')

await db.exec(await readFile('supabase/schema_v146.sql', 'utf8'))
await db.exec(await readFile('supabase/schema_v152.sql', 'utf8'))
await db.exec(await readFile('supabase/schema_v153.sql', 'utf8'))
await db.exec(await readFile('supabase/schema_v154.sql', 'utf8'))
const providerAuthors = ['00000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000016']
const providerWorlds = []
for (const [index, user] of providerAuthors.entries()) {
  await db.query("insert into voyager_profiles(id,display_name,role,registered_at) values($1,'Review observer','applicant',now())", [user])
  await db.query('insert into auth.users(id,is_anonymous) values($1,false)', [user])
  const worldId = await hold(user, `10000000-0000-4000-8000-00000000005${index}`)
  await db.query('update explore_replay_queue set submitted_at=clock_timestamp()-make_interval(secs=>$2) where world_id=$1', [worldId, 10 - index])
  providerWorlds.push(worldId)
}

async function claimGenerationForReview(worldId, batchId) {
  const job = await one('select * from claim_dreamcatcher_worldlab(1)')
  assert.equal(job.input.worldId, worldId)
  const payload = { requestId: `putopia-dreamcatcher-${job.id}`, worldId, roundNumber: 1, targets: [{ candidateId: 'one' }, { candidateId: 'two' }] }
  const state = { payload, batchId, receipt: { batchId, status: 'needs_review' } }
  await db.query('select prepare_dreamcatcher_worldlab($1,$2,$3)', [job.id, job.lease, payload])
  await db.query('select save_dreamcatcher_worldlab($1,$2,$3,null,null,null)', [job.id, job.lease, { batchId }])
  return { ...job, state }
}
const pauseReview = (job) => one('select pause_dreamcatcher_worldlab_review($1,$2,$3) ok', [job.id, job.lease, job.state])
await db.exec('select advance_dreamcatcher_rounds()')
const [firstProviderWorld, secondProviderWorld] = providerWorlds
const firstBatch = 'bat_a00000000001'
const pausedJob = await claimGenerationForReview(firstProviderWorld, firstBatch)
// Two consecutive zero-output video outages trip the device, not ordinary moderation failures.
await db.exec('begin')
const unavailableBatch = async job => {
  const videos = [0, 1, 2, 3].map(i => ({ videoId: `vid_00000000000${i}`, status: 'failed', waived: false,
    retryable: i !== 3, error: i === 3 ? { code: 'IMAGE_REJECTED' } :
      { code: 'VIDEO_TASK_FAILED', stage: 'video_poll', message: 'upstream_unavailable' } }))
  const state = { ...job.state, retry: { sent: true }, receipt: { batchId: job.state.batchId, status: 'failed', videos } }
  await db.query("select save_dreamcatcher_worldlab($1,$2,$3,'failed','No playable candidates','infinity')",
    [job.id, job.lease, state])
  await db.exec('select advance_dreamcatcher_rounds()')
}
const bayStatus = async () => (await one("select status from dreamcatchers where slug='bay-area-01'")).status
await unavailableBatch(pausedJob)
assert.equal(await bayStatus(), 'processing')
const outageJob = await claimGenerationForReview(secondProviderWorld, 'bat_a00000000002')
await unavailableBatch(outageJob)
assert.equal(await bayStatus(), 'paused')
const retryOutage = async id => (await one('select retry_worldlab_outage($1) ok', [id])).ok
assert.equal(await retryOutage(pausedJob.id), true)
assert.equal(await retryOutage(pausedJob.id), false)
assert.equal(await retryOutage(outageJob.id), false)
const probe = await one('select * from claim_dreamcatcher_worldlab(1)')
assert.equal(probe.id, pausedJob.id)
assert.deepEqual(probe.state.outageRetry.videoIds, ['vid_000000000000','vid_000000000001','vid_000000000002'])
assert.equal(await bayStatus(), 'paused')
probe.state.outageRetry.sent = true
probe.state.reviewPaused = false
await db.query("update dreamcatcher_generation_requests set status='ready', ready_at=now(), worldlab_state=$2 where id=$1", [probe.id, probe.state])
assert.equal(await bayStatus(), 'idle')
assert.equal((await readRound(firstProviderWorld)).status, 'waiting_capacity')
await db.exec('rollback')
console.log('PASS: consecutive video outages pause admission, a single approved retry excludes rejected images and archived recovery reopens the lane')

// Replay each failure from the same leased search in this isolated database.
const reviewState = () => one(`select status,worldlab_state,worldlab_lease,last_error
  from dreamcatcher_generation_requests where id=$1`, [pausedJob.id])
await db.exec('begin')
const failedBatch = { ...pausedJob.state, receipt: { batchId: firstBatch, status: 'failed', videos: [] } }
await db.query("select save_dreamcatcher_worldlab($1,$2,$3,'failed','No playable candidates','infinity')",
  [pausedJob.id, pausedJob.lease, failedBatch])
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(firstProviderWorld)).status, 'provider_review')
assert.equal((await readRound(secondProviderWorld)).status, 'processing')
const blocked = await reviewState()
assert.equal(blocked.worldlab_state.reviewReason, 'terminal_failure')
assert.equal(blocked.worldlab_state.reviewPaused, true)
assert.deepEqual(blocked.worldlab_state.receipt, failedBatch.receipt)
assert.equal(blocked.last_error, 'No playable candidates')
await db.exec('select advance_dreamcatcher_rounds()')
assert.deepEqual(await reviewState(), blocked)
await db.exec('rollback')

const overdue = minutes => db.query(`update dreamcatcher_rounds set presentation_ready_at=now()-make_interval(mins=>$2)
  where id=$1`, [pausedJob.input.roundId, minutes])
await db.exec('begin')
await db.query(`update dreamcatcher_generation_requests set status='pending', worldlab_state='{}',
  worldlab_lease=null where id=$1`, [pausedJob.id])
await overdue(31)
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await reviewState()).worldlab_state.reviewReason, 'search_timeout')
await db.query('select retry_dreamcatcher_generation($1)', [pausedJob.id])
const retryClaim = await one('select * from claim_dreamcatcher_worldlab(10) where id=$1', [pausedJob.id])
assert.equal((await one('select prepare_dreamcatcher_worldlab($1,$2,$3) ok',
  [pausedJob.id, retryClaim.lease, pausedJob.state.payload])).ok, true)
assert.equal((await reviewState()).worldlab_state.reviewPaused, true)
await db.exec('rollback')

await db.exec('begin')
await db.query("select save_dreamcatcher_worldlab($1,$2,$3,'failed','Temporary outage',now()+interval '1 minute')",
  [pausedJob.id, pausedJob.lease, {}])
await overdue(29)
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(firstProviderWorld)).status, 'awaiting_assets')
await overdue(31)
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await reviewState()).worldlab_state.reviewReason, 'search_timeout')
assert.equal((await readRound(secondProviderWorld)).status, 'processing')
await db.exec('rollback')

await db.exec('begin')
await overdue(31)
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await reviewState()).worldlab_lease, pausedJob.lease)
await overdue(36)
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await reviewState()).worldlab_lease, null)
assert.equal((await pauseReview(pausedJob)).ok, false)
assert.equal((await readRound(secondProviderWorld)).status, 'processing')
await db.exec('rollback')
console.log('PASS: terminal failure, transient retry, bounded lease and timeout preserve review state and release the next search')

assert.equal((await pauseReview(pausedJob)).ok, true)
assert.equal((await pauseReview(pausedJob)).ok, false)
assert.equal((await readRound(firstProviderWorld)).status, 'provider_review')
assert.equal((await one('select count(*)::int n from claim_dreamcatcher_worldlab(1)')).n, 0)
const pauseNotice = (await one('select claim_dreamcatcher_notification() notice')).notice
assert.equal(pauseNotice.kind, 'search_paused')
assert.equal(pauseNotice.initiatorId, providerAuthors[0])
assert.equal(pauseNotice.taskId, null)
assert.equal((await one('select finish_dreamcatcher_notification($1,$2,$3,null) ok', [pauseNotice.roundId, pauseNotice.leaseToken, 'test-review-mail'])).ok, true)

assert.equal((await one('select retry_dreamcatcher_generation($1) ok', [pausedJob.id])).ok, true)
const firstRecheck = await one('select * from claim_dreamcatcher_worldlab(1)')
assert.equal(firstRecheck.state.batchId, firstBatch)
assert.equal(firstRecheck.state.reviewPaused, true)
assert.equal((await pauseReview(firstRecheck)).ok, true)
assert.equal((await one("select count(*)::int n from dreamcatcher_notifications where round_id=$1 and kind='search_paused'", [pauseNotice.roundId])).n, 1)

await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(secondProviderWorld)).status, 'processing', 'A provider review releases the current search slot')
const nextSearch = (await readRound(secondProviderWorld)).processing_started_at
const secondProviderJob = await claimGenerationForReview(secondProviderWorld, 'bat_a00000000002')
assert.equal((await one('select retry_dreamcatcher_generation($1) ok', [pausedJob.id])).ok, true)
const recovered = await one('select * from claim_dreamcatcher_worldlab(1)')
assert.equal(recovered.id, pausedJob.id)
const recoveredAssets = recovered.state.payload.targets.map(({ candidateId }, order) => ({
  candidateId, order, assetId: `vid_a0000000000${order}`, media: 'video',
  url: 'https://example.com/signal.mp4', processedUrl: 'https://example.com/archived.mp4', posterUrl: 'https://example.com/still.webp',
}))
const recoveredState = { ...recovered.state, reviewPaused: false }
assert.equal((await one('select complete_dreamcatcher_worldlab($1,$2,$3,$4) ok', [recovered.id, recovered.lease, recoveredState, {
  sessionId: `explore-r1-${recovered.state.payload.requestId}`, assets: recoveredAssets,
}])).ok, true)
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(firstProviderWorld)).status, 'waiting_capacity', 'The recovered ballot waits without cutting into an active search')
assert.deepEqual((await readRound(secondProviderWorld)).processing_started_at, nextSearch)

assert.equal((await pauseReview(secondProviderJob)).ok, true)
await db.exec('select advance_dreamcatcher_rounds()')
const restarted = await readRound(firstProviderWorld)
assert.equal(restarted.status, 'processing')
assert.equal(restarted.task_id, null, 'Archived review results wait for the normal presentation window')
await db.query("update dreamcatcher_rounds set presentation_ready_at=now()-interval '1 second' where id=$1", [restarted.id])
await db.exec('select advance_dreamcatcher_rounds()')
assert.equal((await readRound(firstProviderWorld)).status, 'voting_open')
assert.equal((await one("select count(*)::int n from dreamcatcher_notifications where round_id=$1 and kind='signals_ready'", [restarted.id])).n, 1)
console.log('PASS: a provider review pauses off-queue, emails the original author once, rechecks the existing batch and rejoins search without disturbing an active report')
await db.close()
