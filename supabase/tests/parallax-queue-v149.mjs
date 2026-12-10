import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { pathToFileURL } from 'node:url'

const modulePath = process.argv[2]
if (!modulePath) throw new Error('Pass the absolute path to the local PGlite dist/index.js')
const { PGlite } = await import(pathToFileURL(modulePath).href)
const db = new PGlite()
const viewer = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const key = '00000000-0000-0000-0000-000000000010'
const bay = '00000000-0000-0000-0000-000000000101'
const otherRoom = '00000000-0000-0000-0000-000000000102'

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create table public.dreamcatchers(id uuid primary key, slug text, code text, name text, city text, location text,
    time_zone text, status text, round_duration_minutes int, queue_capacity int, camera_image_path text, is_public boolean);
  create table public.worlds(id text primary key, name text, submitted_by uuid, submitted_at timestamptz);
  create table public.explore_replay_queue(world_id text primary key, submitted_at timestamptz,
    admitted_at timestamptz, staged_at timestamptz, priority_report boolean default false);
  create table public.dreamcatcher_jobs(id uuid primary key, dreamcatcher_id uuid, world_id text, submitted_by uuid,
    status text, queued_at timestamptz, orchestration text);
  create table public.dreamcatcher_rounds(id uuid primary key, job_id uuid, status text, queued_at timestamptz,
    requested_at timestamptz, processing_started_at timestamptz, explore_rules int, round_number int);
  create table public.voyager_profiles(id uuid, display_name text, registered_at timestamptz);
  create table public.dreamcatcher_submissions(user_id uuid, submission_key uuid, world_id text, primary key(user_id,submission_key));
  create function public.create_observation_world(u uuid, n text, a text, d text, p text, c text, b text, f text, r uuid)
    returns text language sql as $$ insert into public.worlds values ('reported', n, u, now()) returning id $$;
  insert into public.voyager_profiles values ('${viewer}', 'Applicant', now());
  insert into public.dreamcatchers values
    ('${bay}', 'bay-area-01', 'BAY', 'Bay', 'Bay', 'Bay', 'UTC', 'processing', 45, 3, null, true),
    ('${otherRoom}', 'private', 'XX', 'Private', 'Private', 'Private', 'UTC', 'idle', 45, 3, null, false);
  insert into public.worlds values
    ('active','Active','${other}','2026-01-05'), ('new','Priority','${other}','2026-01-04'),
    ('hidden','Private','${other}','2026-01-01'), ('voting','Vote','${other}','2026-01-02'),
    ('other-draft','Gone','${other}','2026-01-02');
  insert into public.worlds select 'queued-' || i, 'Queued example ' || i, '${other}',
    '2026-01-03'::timestamptz + i * interval '1 second' from generate_series(1, 150) i;
  insert into public.explore_replay_queue(world_id, submitted_at, priority_report)
    select id, submitted_at, id = 'new' from public.worlds where id like 'queued-%' or id = 'new';
  insert into public.dreamcatcher_jobs values
    ('00000000-0000-0000-0000-000000000201','${bay}','active','${other}','processing','2026-01-05','dreamcatcher_rounds'),
    ('00000000-0000-0000-0000-000000000202','${otherRoom}','hidden','${other}','queued','2026-01-01','legacy_daily'),
    ('00000000-0000-0000-0000-000000000203','${bay}','voting','${other}','awaiting_vote','2026-01-02','dreamcatcher_rounds'),
    ('00000000-0000-0000-0000-000000000204','${bay}','new','${other}','returning','2026-01-02','legacy_daily');
  insert into public.dreamcatcher_rounds values
    ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000201','processing','2026-01-05','2026-01-05','2026-01-05',2,1),
    ('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000203','voting_open','2026-01-02','2026-01-02','2026-01-02',2,1);
`)
const scheduler = await readFile(new URL('../schema_v148.sql', import.meta.url), 'utf8')
await db.exec(scheduler.match(/create or replace function public\.stage_registered_parallax_observation\([\s\S]*?end \$\$;/)[0])
await db.exec(await readFile(new URL('../schema_v149.sql', import.meta.url), 'utf8'))

async function read(owner = null, observation = null, offset = 0, limit = 3, version = null) {
  return (await db.query('select public.read_parallax_queue($1,$2,$3,$4,$5) as snapshot', [owner, observation, offset, limit, version])).rows[0].snapshot
}

try {
  const firstReadStart = performance.now()
  const head = await read(viewer)
  const firstReadMs = performance.now() - firstReadStart
  assert.equal(head.total, 152)
  assert.equal(head.processing, 1)
  assert.equal(head.current.worldId, 'active')
  assert.equal(head.next.worldId, 'new')
  assert.deepEqual(head.entries.map(item => item.worldId), ['active', 'new', 'queued-1'])
  assert.deepEqual(head.myObservations, [])
  assert.equal(head.activeWorld, null)
  assert.equal((await read(null, 'queued-150')).observationQueued, true)
  assert.equal((await read(null, 'hidden')).observationQueued, false)
  const page = await read(null, null, 3, 20, head.version)
  assert.equal(page.entries.length, 20)
  assert.equal(page.entries[0].worldId, 'queued-2')
  assert.equal(page.entries.at(-1).worldId, 'queued-21')
  assert.equal(page.changed, false)
  assert.equal((await read(null, null, 3, 500, head.version)).entries.length, 20)
  const permissions = (await db.query(`select
    has_function_privilege('anon','public.read_parallax_queue(uuid,text,integer,integer,text)','execute') as guest,
    has_function_privilege('authenticated','public.read_parallax_queue(uuid,text,integer,integer,text)','execute') as member,
    has_function_privilege('service_role','public.read_parallax_queue(uuid,text,integer,integer,text)','execute') as server`)).rows[0]
  assert.deepEqual(permissions, { guest: false, member: false, server: true })

  await db.exec('grant select on all tables in schema public to service_role; set role service_role')
  assert.equal((await read(viewer)).total, head.total)
  await db.exec('reset role')

  const started = performance.now()
  const submit = () => db.query('select public.stage_registered_parallax_observation($1,$2,$3,$4) as id',
    [viewer, 'A new scene', 'A long enough field report for a local test.', key])
  const submitted = (await submit()).rows[0]
  const acceptedAt = performance.now()
  const updated = await read(viewer)
  const refreshedAt = performance.now()
  assert.equal(submitted.id, 'reported')
  assert.equal(updated.activeWorld, 'reported')
  assert.equal(updated.total, 153)
  assert.deepEqual(updated.myObservations.map(item => item.worldId), ['reported'])
  assert.equal((await submit()).rows[0].id, submitted.id)
  assert.equal((await read(other)).total, 153)
  assert.ok(!(await read(other)).myObservations.some(item => item.worldId === 'reported'))
  const reset = await read(null, null, 3, 20, head.version)
  assert.equal(reset.changed, true)
  assert.deepEqual(reset.entries, [])

  await db.exec("update public.dreamcatcher_rounds set status='voting_open' where status='processing'")
  const waiting = await read()
  assert.equal(waiting.awaitingWorldLab, true)
  assert.equal(waiting.current.worldId, 'new')
  console.log(JSON.stringify({ passed: true, mode: 'isolated PostgreSQL fixture', rows: updated.total,
    serializedSummaryBytes: Buffer.byteLength(JSON.stringify(updated)), firstReadMs: Math.round(firstReadMs), submitMs: Math.round(acceptedAt - started),
    queueRefreshMs: Math.round(refreshedAt - acceptedAt) }))
} finally {
  await db.close()
}
