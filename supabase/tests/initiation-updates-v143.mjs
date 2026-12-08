// In-memory Postgres only. Never connects to any hosted or production service.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const { PGlite } = await import(pathToFileURL(process.argv[2]).href)
const db = new PGlite()
const rows = async (sql, params = []) => (await db.query(sql, params)).rows
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
let assertions = 0
const check = (a, b) => { assert.deepEqual(a, b); assertions++ }
const rejects = async (sql, params, pattern) => { await assert.rejects(() => rows(sql, params), pattern); assertions++ }
await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon,authenticated,service_role;
create table voyager_profiles(id uuid primary key,role text,account_kind text,registered_at timestamptz);
create table initiation_shipments(id uuid primary key default gen_random_uuid(),user_id uuid,position int,status text,tracking_url text,tracking_number text);
create table initiation_members(user_id uuid primary key,active boolean,source text,order_id uuid);
create table initiation_entitlements(user_id uuid primary key,active boolean,order_id uuid,console_claimed_at timestamptz);
grant all on voyager_profiles,initiation_shipments,initiation_members,initiation_entitlements to service_role;`)
await rows(`insert into voyager_profiles values($1,'voyager','human',now()),($2,'voyager','human',now()),($3,'architect','human',now()),($4,'architect','npc',now()),($5,'applicant','human',null)`, [id(1),id(2),id(3),id(4),id(5)])
await rows("insert into initiation_shipments(id,user_id,position,status) values($1,$2,1,'dispatched')", [id(90),id(1)])
await db.exec(await readFile(new URL('../schema_v143.sql', import.meta.url),'utf8'))
check((await rows('select count(*)::int n from initiation_updates'))[0].n, 0)
check((await rows("select bool_and(relrowsecurity) ok from pg_class where oid in ('initiation_updates'::regclass,'initiation_update_reads'::regclass)"))[0].ok, true)
check((await rows("select bool_and(not prosecdef) ok from pg_proc where proname in ('queue_initiation_shipment_update','queue_initiation_account_update','list_initiation_updates','read_initiation_updates','publish_initiation_update')"))[0].ok,true)
await db.exec('set role service_role')
const unread = async user => (await rows('select list_initiation_updates($1) items',[user]))[0].items
const read = async (user, ids) => (await rows('select read_initiation_updates($1,$2) ids',[user,ids]))[0].ids
await rows("insert into initiation_shipments(id,user_id,position,status) values($1,$2,2,'planned')",[id(10),id(1)])
check((await unread(id(1))).length,0)
await rows("update initiation_shipments set status='dispatched',tracking_number='TEST-1' where id=$1",[id(10)])
const first=(await unread(id(1)))[0]
check(first.summary,'Pack 2 shipped');check(first.section,'pack_2');check(first.personal,true)
check((await unread(id(2))).length,0)
check((await rows('select notification_revision from initiation_shipments where id=$1',[id(10)]))[0].notification_revision,first.id)
await rows("update initiation_shipments set status='dispatched',tracking_number='TEST-1' where id=$1",[id(10)])
check((await unread(id(1)))[0].id,first.id)
await rows("update initiation_shipments set tracking_number='TEST-2' where id=$1",[id(10)])
const second=(await unread(id(1)))[0]
check(second.summary,'Pack 2 tracking updated');check(second.id===first.id,false)
// An old page's receipt must not clear the update committed after its snapshot.
check(await read(id(1),[first.id]),[first.id]);check((await unread(id(1)))[0].id,second.id)
check(await read(id(2),[second.id]),[])
check(await read(id(1),[second.id]),[second.id]);check((await unread(id(1))).length,0)
check(await read(id(1),[second.id]),[second.id])
check((await rows('select count(*)::int n from initiation_update_reads where update_id=$1',[second.id]))[0].n,1)
await rows("update initiation_shipments set status='delivered' where id=$1",[id(10)])
const delivered=(await unread(id(1)))[0]
check(delivered.summary,'Pack 2 delivered')
await read(id(1),[delivered.id]);check((await unread(id(1))).length,0)
// Reading latest never resurrects older events from the same package.
await db.exec('begin')
await rows("update initiation_shipments set status='canceled' where id=$1",[id(10)])
check((await unread(id(1)))[0].summary,'Pack 2 canceled')
await db.exec('rollback');check((await unread(id(1))).length,0)
await rows("insert into initiation_members values($1,true,'paid',$2,null)",[id(1),id(11)])
let member=(await unread(id(1)))[0];check(member.summary,'Initiation confirmed')
await rows('insert into initiation_entitlements values($1,true,$2,null,null)',[id(1),id(11)])
check((await unread(id(1))).length,1)
await rows('update initiation_entitlements set active=false where user_id=$1',[id(1)])
member=(await unread(id(1)))[0];check(member.summary,'Initiation access updated')
check((await unread(id(1))).length,1)
await rows('update initiation_members set order_id=$2 where user_id=$1',[id(1),id(12)])
member=(await unread(id(1)))[0];check(member.summary,'Initiation updated')
await read(id(1),[member.id])
const publish = async (actor,rev,summary='Dispatch information updated') => (await rows("select publish_initiation_update($1,$2,'pack_2',$3,'The published delivery information.') id",[actor,rev,summary]))[0].id
await assert.rejects(()=>publish(id(1),'bad'),/Architect/);assertions++
await assert.rejects(()=>publish(id(4),'bad'),/Architect/);assertions++
const publication=await publish(id(3),'release-1')
check(await publish(id(3),'release-1'),publication)
await assert.rejects(()=>publish(id(3),'release-1','Different'),/already exists/);assertions++
check((await unread(id(1)))[0].id,publication);check((await unread(id(2)))[0].id,publication)
check((await unread(id(4))).length,0);check((await unread(id(5))).length,0)
check(await read(id(4),[publication]),[])
await read(id(1),[publication]);check((await unread(id(1))).length,0);check((await unread(id(2))).length,1)
const newer=await publish(id(3),'release-2')
check((await unread(id(1)))[0].id,newer)
check((await unread(id(2))).length,1)
check(await read(id(1),[]),[]);check(await read(id(1),Array(21).fill(newer)),[])
await rows("insert into initiation_shipments(id,user_id,position,status) values($1,$2,3,'preparing')",[id(20),id(2)])
check((await unread(id(2))).some(item=>item.summary==='Pack 3 preparing'),true)
await rows('delete from initiation_shipments where id=$1',[id(20)])
check((await unread(id(2))).some(item=>item.summary==='Pack 3 preparing'),false)
await db.exec('reset role')
for(const role of ['anon','authenticated']) {
 await db.exec(`set role ${role}`)
 await rejects('select * from initiation_updates',[],/permission denied/)
 await rejects('select * from initiation_update_reads',[],/permission denied/)
 await rejects('select list_initiation_updates($1)',[id(1)],/permission denied/)
 await rejects('select read_initiation_updates($1,$2)',[id(1),[newer]],/permission denied/)
 await rejects("select publish_initiation_update($1,'forged','intro','Forged','Content')",[id(3)],/permission denied/)
 await db.exec('reset role')
}
await db.close()
console.log(JSON.stringify({passed:true,assertions,environment:'in-memory PostgreSQL; no production writes'}))
