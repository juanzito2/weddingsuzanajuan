import pg from 'pg';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
assert(
  process.env.SJ_LOCAL_FIXTURE && process.env.PGHOST === '127.0.0.1' && process.env.PGPASSWORD,
  'Use npm test in a disposable local environment',
);
const pool = new pg.Pool({ max: 18, host: '127.0.0.1', database: 'postgres' });
const dir = '../../supabase/migrations/';
const migration = fs.readFileSync(
  dir + fs.readdirSync(dir).find((x) => x.endsWith('_guest_album_access.sql')),
  'utf8',
);
const uid = (n) => '10000000-0000-4000-8000-00000000000' + n;
const a = uid(1),
  b = uid(2),
  mod = uid(3);
async function run(user, sql, params = [], anonymous = user !== mod) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('select set_config($1,$2,true),set_config($3,$4,true)', [
      'app.fixture_actor',
      user || '',
      'app.fixture_anonymous',
      String(anonymous),
    ]);
    await c.query('set local role ' + (user ? 'authenticated' : 'anon'));
    const res = await c.query(sql, params);
    await c.query('commit');
    return res;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}
const count = async (...args) => (await run(...args)).rowCount;
const created = async (user) => {
  const id = randomUUID(),
    path = 'guests/' + user + '/memories/' + id + '.jpg';
  await run(
    user,
    "insert into public.guest_memories(id,guest_id,type,storage_path,file_name,mime_type) values ($1,$2,'image',$3,'pic.jpg','image/jpeg')",
    [id, user, path],
  );
  return { id, path };
};
const put = async (user, path) =>
  run(
    user,
    "insert into storage.objects(bucket_id,name,owner_id,metadata) values ('guest-media',$1,$2,jsonb_build_object('mimetype','image/jpeg'))",
    [path, user],
  );
const finalize = (u, id) =>
  run(u, 'update public.guest_memories set upload_complete=true where id=$1 returning id', [id]);
const approve = (u, id, path) =>
  run(
    u,
    "update public.guest_memories set status='approved', publication_path=$2,featured=true where id=$1 returning *",
    [id, path],
  );
const denied = async (
  fn,
  match = /permission denied|policy|REQUIRED|INVALID|NOT_FOUND|LOCKED|IMMUTABLE|NOT_OWNED|value too long/,
) => assert.rejects(fn, match);
let test = 0;
function ok(label) {
  console.log('OK', ++test, label);
}
try {
  assert.equal(
    (await pool.query('show data_directory')).rows[0].data_directory,
    fs.realpathSync(process.env.SJ_LOCAL_FIXTURE),
  );
  await pool.query(fs.readFileSync('./fixture.sql', 'utf8'));
  const trial = await pool.connect();
  try {
    await trial.query('begin');
    await trial.query("update storage.buckets set public=true where id='guest-media'");
    await assert.rejects(trial.query(migration), /bucket privado/);
    await trial.query('rollback');
    await trial.query('begin');
    // Para testar o bloqueio de migração, simule uma base anterior ao limite.
    await trial.query('alter table guest_memories disable trigger enforce_guest_memory_limit_trigger');
    await trial.query("insert into guests(id,name) values($1,'Legacy')", [a]);
    await trial.query(
      `insert into guest_memories(id,guest_id,type,status,storage_path,featured)
   select gen_random_uuid(),$1,'image','pending',n::text,false from generate_series(1,11)n`,
      [a],
    );
    await assert.rejects(trial.query(migration), /dez pendências/);
    await trial.query('rollback');
    ok('preflight stops with a public bucket or an existing queue over the limit');
    await trial.query('begin');
    await trial.query("insert into guests(id,name) values($1,'Legacy')", [a]);
    await trial.query(
      `insert into guest_memories(id,guest_id,type,status,storage_path,featured)
   values(gen_random_uuid(),$1,'image','approved','old-photo.jpg',true),
         (gen_random_uuid(),$1,'image','pending','old-pending.jpg',false)`,
      [a],
    );
    await trial.query(migration);
    assert.equal((await trial.query('select * from guest_memories where upload_complete')).rowCount, 2);
    assert.equal((await trial.query('select * from guest_memories where pending_slot=1')).rowCount, 1);
    assert.equal((await trial.query('select * from album_publications')).rowCount, 0);
    ok('pre-existing media preserved with no automatic publication');
  } finally {
    await trial.query('rollback');
    trial.release();
  }
  await pool.query('begin;\n' + migration + '\ncommit;');
  ok('migration on PostgreSQL 17');
  const triggers = (
    await pool.query(
      `select tgname,tgenabled from pg_trigger where not tgisinternal
       and tgrelid in ('public.guests'::regclass, 'public.guest_memories'::regclass)`,
    )
  ).rows;
  const active = Object.fromEntries(triggers.map((t) => [t.tgname, t.tgenabled]));
  assert.equal(active.set_guest_updated_at, 'O');
  assert.equal(active.sj_guard_memory, 'O');
  assert.equal(active.sj_publish_memory, 'O');
  assert.equal(active.enforce_guest_memory_limit_trigger, 'D');
  assert.equal(active.handle_memory_approval_trigger, 'D');
  ok('only the two superseded album triggers are disabled, profile timestamp remains active');
  assert.equal((await run(a, 'select sj_album_moderator() as admin', [], false)).rows[0].admin, false);
  assert.equal((await run(mod, 'select sj_album_moderator() as admin', [], true)).rows[0].admin, false);
  assert.equal((await run(mod, 'select sj_album_moderator() as admin')).rows[0].admin, true);
  await denied(() => run(null, 'select sj_album_moderator()'));
  ok('shared moderator decision requires a non-anonymous session and server authorization');
  for (const id of [a, b])
    await run(id, 'insert into guests(id,name,bio) values($1,$2, $3)', [id, 'Guest ' + id.slice(-1), 'Bio']);
  assert.equal(await count(a, "update guests set name='First' where id=$1", [a]), 1);
  assert.equal(await count(b, "update guests set name='Second' where id=$1", [a]), 0);
  assert.equal(await count(mod, "update guests set name='Third' where id=$1", [a]), 0);
  assert.equal(await count(a, 'select * from guests'), 1);
  assert.equal(await count(mod, 'select * from guests'), 2);
  await denied(() => run(null, 'select * from guests'));
  await denied(() => run(b, "insert into guests(id,name) values($1,'Other')", [uid(4)]));
  ok('only owner can edit own profile');
  const avatar = 'guests/' + a + '/avatar/avatar-' + randomUUID() + '.jpg';
  await put(a, avatar);
  await run(a, 'update guests set avatar_path=$1 where id=$2', [avatar, a]);
  await denied(() => run(b, 'update guests set avatar_path=$1 where id=$2', [avatar, b]));
  assert.equal(await count(b, 'select * from storage.objects'), 0);
  assert.equal(await count(a, 'delete from storage.objects where name=$1', [avatar]), 0);
  await denied(() => run(a, 'update guests set album_alias=$1 where id=$2', [randomUUID(), a]));
  await denied(() => run(a, 'update guests set bio=$1 where id=$2', ['a'.repeat(81), a]));
  await denied(() =>
    run(b, "insert into storage.objects(bucket_id,name,owner_id) values ('guest-media',$1,$2)", [
      'guests/' + b + '/memories/' + randomUUID() + '.jpg',
      b,
    ]),
  );
  assert.equal(
    await count(null, "insert into storage.objects(bucket_id,name) values ('other','example')"),
    1,
  );
  assert.equal(await count(null, "delete from storage.objects where bucket_id='other'"), 1);
  ok('private and bound avatar, validated profile and unchanged unrelated bucket');
  const item = await created(a);
  await denied(() => finalize(a, item.id));
  await denied(() => put(b, item.path));
  await put(a, item.path);
  assert.equal((await finalize(a, item.id)).rowCount, 1);
  assert.equal(await count(b, 'select * from guest_memories'), 0);
  assert.equal(await count(b, 'select * from storage.objects'), 0);
  assert.equal(await count(null, 'select * from storage.objects'), 0);
  assert.equal(await count(mod, 'select * from storage.objects'), 2);
  assert.equal(await count(mod, 'select * from guest_memories'), 1);
  assert.equal(
    await count(
      null,
      'select id,author_alias,display_name,media_type,media_path,featured,published_at from album_publications',
    ),
    0,
  );
  await denied(() => run(null, 'select * from guest_memories'));
  ok('pending originals restricted to owner and moderator');
  const pub = 'published/' + randomUUID() + '.jpg';
  await denied(() => put(a, pub));
  await denied(() => approve(a, item.id, pub));
  await denied(() => run(a, 'update guest_memories set featured=true where id=$1', [item.id]));
  assert.equal(await count(b, 'delete from guest_memories where id=$1', [item.id]), 0);
  assert.equal(await count(mod, 'select * from guest_memories', [], true), 0);
  await denied(() => approve(mod, item.id, pub));
  await put(mod, pub);
  assert.equal(await count(null, 'select * from storage.objects'), 0);
  const approval = await approve(mod, item.id, pub);
  assert.equal(approval.rowCount, 1);
  assert(approval.rows[0].approved_at instanceof Date);
  assert.equal(await count(a, 'delete from guest_memories where id=$1', [item.id]), 0);
  assert.equal(await count(a, 'delete from storage.objects where name=$1', [item.path]), 0);
  assert.equal(await count(b, "update guest_memories set status='pending' where id=$1", [item.id]), 0);
  assert.equal(
    await count(
      null,
      'select id,author_alias,display_name,media_type,media_path,featured,published_at from album_publications',
    ),
    1,
  );
  assert.equal(await count(null, 'select * from storage.objects'), 1);
  assert.equal(await count(null, 'select * from storage.objects where name=$1', [item.path]), 0);
  const album = (
    await run(
      null,
      'select id,author_alias,display_name,media_type,media_path,featured,published_at from album_publications',
    )
  ).rows[0];
  assert.equal(album.media_path, pub);
  assert.equal(album.display_name, 'First');
  assert.notEqual(album.author_alias, a);
  assert.notEqual(album.id, item.id);
  await denied(() => run(null, 'select memory_id from album_publications'));
  await denied(() => run(a, 'select memory_id from album_publications'));
  assert(!JSON.stringify(album).includes(item.path));
  assert(!JSON.stringify(album).includes(a));
  assert.equal(await count(b, 'delete from storage.objects where name=$1', [pub]), 0);
  ok('only moderator can publish a separate rendition, never an original');
  const batch = await Promise.allSettled(Array.from({ length: 14 }, () => created(a)));
  const done = batch.filter((t) => t.status === 'fulfilled').map((t) => t.value);
  assert.equal(done.length, 10);
  assert(
    batch
      .filter((t) => t.status === 'rejected')
      .every((t) => t.reason.message.includes('GUEST_MEMORY_LIMIT_REACHED')),
  );
  assert.equal(
    (
      await run(
        a,
        "select count(distinct pending_slot) as n from guest_memories where not returned and status='pending'",
      )
    ).rows[0].n,
    '10',
  );
  await created(b);
  ok('14 concurrent requests give exactly ten pending slots per guest, approved media not counted');
  assert.equal(await count(mod, "update guest_memories set status='pending' where id=$1", [item.id]), 1);
  assert.equal(
    await count(
      null,
      'select id,author_alias,display_name,media_type,media_path,featured,published_at from album_publications',
    ),
    0,
  );
  assert.equal(await count(null, 'select * from storage.objects'), 0);
  assert.equal(await count(mod, 'delete from storage.objects where name=$1', [pub]), 1);
  await denied(() => created(a), /LIMIT_REACHED/);
  const previous = await run(a, 'select approved_at,returned from guest_memories where id=$1', [item.id]);
  assert.deepEqual(previous.rows[0], { approved_at: null, returned: true });
  ok('moderator can withdraw even when guest queue is full');
  assert.equal(
    await count(a, 'delete from guest_memories where id=$1 returning storage_path', [done[0].id]),
    1,
  );
  const replaced = await created(a);
  await put(a, replaced.path);
  await finalize(a, replaced.id);
  assert.equal(
    await count(a, 'delete from guest_memories where id=$1 returning storage_path', [replaced.id]),
    1,
  );
  assert.equal(await count(a, 'delete from storage.objects where name=$1', [replaced.path]), 1);
  ok('owner can cancel a pending upload and reuse the freed slot');
  const next = 'published/' + randomUUID() + '.jpg';
  await put(mod, next);
  await approve(mod, item.id, next);
  assert.equal(await count(mod, 'delete from guest_memories where id=$1 returning *', [item.id]), 1);
  assert.equal(
    await count(
      null,
      'select id,author_alias,display_name,media_type,media_path,featured,published_at from album_publications',
    ),
    0,
  );
  assert.equal(await count(null, 'select * from storage.objects'), 0);
  const log = (await pool.query('select decision from sj_album_private.moderation_log order by id')).rows;
  assert.deepEqual(
    log.map((r) => r.decision),
    ['approve', 'withdraw', 'approve', 'discard'],
  );
  await denied(() => run(a, 'select * from sj_album_private.moderation_log'));
  ok('discard removes public access and logs moderation decisions');
  const videoId = randomUUID();
  const privateVideo = 'guests/' + b + '/memories/' + videoId + '.mp4';
  const publicVideo = 'published/' + randomUUID() + '.mp4';
  const videoSql =
    "insert into guest_memories(id,guest_id,type,storage_path,file_name,mime_type,duration) values ($1,$2,'video',$3,'clip.mp4','video/mp4',$4)";
  await denied(() => run(b, videoSql, [videoId, b, privateVideo, 15]));
  await run(b, videoSql, [videoId, b, privateVideo, 7]);
  const saveVideo = (actor, path) =>
    run(
      actor,
      "insert into storage.objects(bucket_id,name,owner_id,metadata) values ('guest-media',$1,$2,jsonb_build_object('mimetype','video/mp4'))",
      [path, actor],
    );
  await saveVideo(b, privateVideo);
  await finalize(b, videoId);
  await saveVideo(mod, publicVideo);
  await denied(() => approve(mod, videoId, publicVideo));
  await run(mod, "update guest_memories set status='approved', publication_path=$2 where id=$1", [
    videoId,
    publicVideo,
  ]);
  assert.equal(await count(null, 'select id from album_publications where not featured'), 1);
  assert.equal(await count(null, 'select * from storage.objects where name=$1', [privateVideo]), 0);
  await run(mod, 'delete from guest_memories where id=$1', [videoId]);
  assert.equal(await count(null, 'select id from album_publications'), 0);
  ok('video metadata, story-only moderation and separate original');
  if (!process.env.CHROMIUM_BIN)
    console.log('SKIP browser tests: set CHROMIUM_BIN to a local Chromium executable');
  else await (await import('./browser.mjs')).testBrowser(run, mod, ok);
} catch (e) {
  console.error(e.message, e.detail || '', e.where || '', e.stack.split('\n').slice(-4).join('\n'));
  process.exitCode = 1;
} finally {
  await pool.end();
}
