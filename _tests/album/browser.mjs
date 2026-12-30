import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// All traffic stays inside Playwright. No live credentials, HTTP servers or endpoints.
const site = 'https://wedding.test';
const service = 'https://album.test';
const typeMap = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
};
const folder = resolve('../..');
const section = '/src/components/sections/guests-gallery/guests-gallery';
const jsConfig = '/src/admin/scripts/services/supabaseClient.js';
const pageHtml =
  fs.readFileSync(folder + section + '.html', 'utf8') +
  '<script type="module">import {initGuestsGallery} from "' +
  section +
  '.js";initGuestsGallery();</script>';
const headers = {
  'access-control-allow-origin': site,
  'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS,DELETE,HEAD',
  'access-control-allow-headers': '*',
  'access-control-expose-headers': 'content-range',
};
const guest = randomUUID();
const original = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScLjtQAAAABJRU5ErkJggg==',
  'base64',
);
const image = { name: 'recuerdo.png', mimeType: 'image/png', buffer: original };
const ident = (x) => {
  assert.match(x, /^[a-z_]+$/);
  return '"' + x + '"';
};

export async function testBrowser(run, mod, ok) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN, headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const faults = [],
    media = new Map(),
    tokens = new Map(),
    albumOps = [];
  let offline = false,
    failUpload = false;
  context.on('page', (p) => {
    p.setDefaultTimeout(4500);
    p.on('pageerror', (err) => {
      faults.push(err.message);
      console.error(err.message);
    });
    p.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
        console.log('client', m.text().slice(0, 200));
    });
  });
  await context.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    const method = req.method();
    const send = (data, status = 200, extra = {}) =>
      route.fulfill({ status, headers: { ...headers, ...extra }, json: data });
    try {
      if (url.origin === site) {
        if (path === '/album') return route.fulfill({ contentType: 'text/html', body: pageHtml });
        const file = resolve(folder + path);
        if (
          !(
            file.startsWith(folder + '/src/') ||
            ['/index.html', '/guia/index.html', '/mesas/index.html'].includes(path)
          ) ||
          !fs.existsSync(file)
        )
          return route.fulfill({ status: 404 });
        let body = fs.readFileSync(file);
        if (path === jsConfig)
          body = body
            .toString()
            .replace(/https:\/\/[a-z]+\.supabase\.co/, service)
            .replace(/sb_publishable_[a-zA-Z0-9_-]+/, 'fixture-key');
        return route.fulfill({ contentType: typeMap[extname(path)] || 'application/octet-stream', body });
      }
      if (url.origin !== service) return route.abort();
      if (method === 'OPTIONS')
        return route.fulfill({
          status: 204,
          headers: {
            ...headers,
            'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*',
          },
        });
      const who = tokens.get(req.headers().authorization) || null;
      const body = () => req.postDataJSON() || {};
      if (path === '/auth/v1/signup' || path === '/auth/v1/token') {
        const user = { id: path.endsWith('signup') ? guest : mod, is_anonymous: path.endsWith('signup') };
        const token = randomUUID();
        tokens.set('Bearer ' + token, user.id);
        return send({
          user,
          access_token: token,
          refresh_token: randomUUID(),
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        });
      }
      if (path === '/rest/v1/rpc/sj_album_moderator')
        return send((await run(who, 'select sj_album_moderator() as value')).rows[0].value);
      if (path.startsWith('/rest/v1/')) {
        const table = path.split('/').pop();
        assert(['guests', 'guest_memories', 'album_publications'].includes(table));
        if (table === 'album_publications') {
          albumOps.push([method, who]);
          if (offline) return send({ message: 'album offline' }, 400);
        }
        const params = [];
        const arg = (x) => {
          params.push(x);
          return '$' + params.length;
        };
        const values = ['POST', 'PATCH'].includes(method) ? body() : {};
        const keys = Object.keys(values);
        let sql;
        if (method === 'POST')
          sql =
            'insert into ' +
            ident(table) +
            ' (' +
            keys.map(ident) +
            ') values (' +
            Object.values(values).map(arg) +
            ')';
        if (method === 'PATCH')
          sql =
            'update ' + ident(table) + ' set ' + keys.map((k) => ident(k) + '=' + arg(values[k])).join(',');
        if (method === 'DELETE') sql = 'delete from ' + ident(table);
        if (method === 'GET') {
          const fields = url.searchParams.get('select')?.replace(/\s/g, '') || '*';
          sql =
            'select ' +
            (fields === '*' ? '*' : fields.split(',').map(ident).join(',')) +
            ' from ' +
            ident(table);
        }
        const filters = [];
        for (const [k, v] of url.searchParams) {
          if (v.startsWith('eq.')) filters.push(ident(k) + '=' + arg(v.slice(3)));
          else if (v === 'is.null') filters.push(ident(k) + ' is null');
          else assert(['order', 'offset', 'limit', 'select'].includes(k));
        }
        if (filters.length) sql += ' where ' + filters.join(' and ');
        const returning = req.headers().prefer?.includes('return=representation');
        if (method !== 'GET' && returning) sql += ' returning *';
        const { rows } = await run(who, sql, params);
        const single = req.headers().accept?.includes('vnd.pgrst.object');
        if (single && rows.length !== 1) return send({ message: 'no result' }, 406);
        if (method !== 'GET' && !returning) return route.fulfill({ status: 201, headers, body: '' });
        return send(single ? rows[0] : rows, 200, {
          'content-range': '0-' + (rows.length - 1) + '/' + rows.length,
        });
      }
      const root = '/storage/v1/object/';
      const key = 'guest-media/';
      if (path.startsWith(root + 'sign/' + key) || path === root + 'sign/guest-media') {
        const target = path.slice((root + 'sign/' + key).length);
        if (method === 'GET') {
          const object = media.get(target);
          if (!object) return send({}, 404);
          return route.fulfill({ ...object, headers });
        }
        const paths = target ? [target] : body().paths;
        const { rows } = await run(
          who,
          "select name from storage.objects where bucket_id='guest-media' and name=any($1::text[])",
          [paths],
        );
        const files = rows.map(({ name }) => ({
          path: name,
          signedURL: '/object/sign/' + key + name + '?token=fixture',
        }));
        return send(target ? files[0] : files);
      }
      if (path === root + 'guest-media' && method === 'DELETE') {
        const { rows } = await run(
          who,
          "delete from storage.objects where bucket_id='guest-media' and name=any($1::text[]) returning name",
          [body().prefixes],
        );
        rows.forEach((row) => media.delete(row.name));
        return send(rows);
      }
      if (path.startsWith(root + key) || path.startsWith(root + 'authenticated/' + key)) {
        const name = path.split(key).pop();
        if (method === 'GET') {
          const { rowCount } = await run(
            who,
            "select name from storage.objects where bucket_id='guest-media' and name=$1",
            [name],
          );
          if (!rowCount || !media.has(name)) return send({}, 404);
          return route.fulfill({ ...media.get(name), headers });
        }
        if (failUpload) {
          failUpload = false;
          return send({ error: 'fixture', message: 'interrupted' }, 400);
        }
        const form = await new Response(req.postDataBuffer(), {
          headers: { 'content-type': req.headers()['content-type'] },
        }).formData();
        const file = [...form.values()].find((x) => typeof x !== 'string');
        await run(
          who,
          "insert into storage.objects(bucket_id,name,owner_id,metadata) values ('guest-media',$1,$2,$3)",
          [name, who, { mimetype: file.type }],
        );
        media.set(name, { body: Buffer.from(await file.arrayBuffer()), contentType: file.type });
        return send({ Key: key + name, Id: randomUUID() });
      }
      throw new Error('No fixture for ' + method + ' ' + path);
    } catch (error) {
      console.error(method, path, error.message);
      faults.push(error.message);
      return send({ message: 'fixture error' }, 400);
    }
  });
  try {
    const phone = await context.newPage();
    await phone.goto(site + '/src/guest/guest.html');
    await phone.locator('[data-profile-name]').fill('Nombre Prueba');
    await phone.locator('[data-profile-form] button[type=submit]').click();
    await phone.locator('[data-edit-profile]').click();
    const display = 'Ana <em>A</em> & Juan';
    await phone.locator('[data-edit-profile-name]').fill(display);
    await phone.locator('[data-edit-profile-bio]').fill('Hola <i>amigos</i>');
    await phone.locator('[data-save-profile-edit]').click();
    await phone.waitForFunction(
      (t) => document.querySelector('[data-dashboard-name]').textContent === t,
      display,
    );
    assert.equal(await phone.locator('[data-dashboard-name] em, [data-dashboard-bio] i').count(), 0);
    await phone.locator('[data-dashboard-avatar-input]').setInputFiles(image);
    await phone.waitForFunction(() => document.querySelector('[data-dashboard-avatar]').naturalWidth > 0);
    assert(await phone.evaluate(() => document.documentElement.scrollWidth <= 390));
    ok('mobile profile edit, avatar, literal text and 390px layout');
    await phone.locator('[data-memory-input]').setInputFiles([image, image]);
    failUpload = true;
    await phone.locator('[data-send-memories]').click();
    await phone.waitForFunction(
      () =>
        document.querySelector('[data-memory-total]').textContent === '01' &&
        !document.querySelector('[data-send-memories]').disabled,
    );
    assert.equal((await run(guest, 'select * from guest_memories')).rowCount, 1);
    await phone.locator('[data-send-memories]').click();
    await phone.waitForFunction(() => document.querySelector('[data-memory-total]').textContent === '02');
    await phone.locator('[data-delete-memory]').first().click();
    await phone.locator('[data-confirm-delete]').click();
    await phone.waitForFunction(() => document.querySelector('[data-memory-total]').textContent === '01');
    assert.equal((await run(guest, 'select * from guest_memories')).rowCount, 1);
    ok('partial upload, retry only failed item, confirmed deletion and slot reuse');
    const album = await context.newPage();
    await album.goto(site + '/album');
    await album.waitForTimeout(300);
    assert.equal(await album.locator('.rm-story').count(), 0);
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 1366, height: 950 });
    await panel.goto(site + '/src/admin/admin-login.html');
    await panel.locator('[data-admin-email]').fill('moderator@example.test');
    await panel.locator('[data-admin-password]').fill(randomUUID());
    await panel.locator('[data-admin-submit]').click();
    await panel.locator('[data-open-memory]').first().click();
    assert.equal(await panel.locator('[data-memory-guest-name]').textContent(), display);
    await panel.locator('[data-admin-featured]').check({ force: true });
    await panel.locator('[data-admin-approve]').click();
    await panel.locator('[data-memory-modal]').waitFor({ state: 'hidden' });
    const { rows } = await run(null, 'select media_path,featured from album_publications');
    assert.equal(rows.length, 1);
    assert.equal(media.get(rows[0].media_path).contentType, 'image/jpeg');
    assert(rows[0].featured);
    await phone.reload();
    await phone.waitForFunction(() => document.querySelector('[data-approved-count]').textContent === '1');
    assert.equal(await phone.locator('[data-memory-total]').textContent(), '00');
    ok('moderator approval creates separate JPEG, guest session survives panel login');
    await album.reload();
    await album.waitForFunction(() => document.querySelector('.rm-tile img')?.naturalWidth > 0);
    assert.equal(await album.locator('.rm-story strong').textContent(), display);
    assert.equal(await album.locator('.rm-story em, .rm-tile em').count(), 0);
    await album.locator('.rm-story').click();
    await album.waitForFunction(() => document.querySelector('[data-story-image]').naturalWidth > 0);
    await album.keyboard.press('Escape');
    await album.locator('.rm-tile').click();
    await album.waitForFunction(() => document.querySelector('[data-photo-image]').naturalWidth > 0);
    assert(albumOps.length >= 2 && albumOps.every(([method, who]) => !who && method === 'GET'));
    ok('approved item in public story and photo, isolated session and literal display name');
    const privateId = (await run(guest, 'select id from guest_memories')).rows[0].id;
    const republished = await panel.evaluate(async (id) => {
      const service = await import('/src/admin/scripts/services/adminService.js?v=sj-album-2');
      return service.updateAdminMemoryCrop(id, { x: 10, y: 15, zoom: 1.75 });
    }, privateId);
    assert.equal(republished.crop.zoom, 1.75);
    assert.notEqual(republished.publicationPath, rows[0].media_path);
    assert(media.has(republished.publicationPath) && !media.has(rows[0].media_path));
    assert.equal((await run(null, 'select id from album_publications')).rowCount, 1);
    ok('reframing replaces only the published copy and keeps a single entry');
    await panel.locator('[data-admin-view=approved]').click();
    await panel.locator('[data-open-memory]').first().click();
    await panel.locator('[data-admin-approve]').click();
    await panel.locator('[data-memory-modal]').waitFor({ state: 'hidden' });
    await phone.locator('[data-refresh-memories]').click();
    await phone.locator('.guest-memory__status--returned').waitFor();
    assert(!media.has(republished.publicationPath));
    await album.reload();
    await album.waitForTimeout(300);
    assert.equal(await album.locator('.rm-story, .rm-tile').count(), 0);
    ok('withdrawal removes the public copy and updates guest status');
    offline = true;
    await album.reload();
    await album.waitForTimeout(300);
    assert.equal(await album.locator('.rm-story, .rm-tile').count(), 0);
    assert.deepEqual(faults, []);
    ok('unavailable feed stays empty without switching to demo or private data');
    const page = await context.newPage();
    await page.goto(site + '/index.html');
    await page.locator('#finale').waitFor({ state: 'attached', timeout: 12000 });
    for (const id of [
      'hero',
      'story',
      'day',
      'dresscode',
      'information',
      'official-gallery',
      'guest-gallery',
      'finale',
    ]) {
      assert.equal(await page.locator('#' + id).count(), 1);
    }
    await page.locator('#guest-gallery').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#guest-gallery .rm-story, #guest-gallery .rm-tile').count(), 0);
    ok('all eight homepage sections load when the public album service is unavailable');
    await page.goto(site + '/guia/index.html');
    assert(await page.locator('main').isVisible());
    await page.goto(site + '/mesas/index.html');
    await page.locator('#q').fill('mesa 1');
    assert((await page.locator('#resultado article').count()) > 0);
    await page.locator('#q').fill('Nombre <em>de prueba</em>');
    assert.equal(await page.locator('#resultado em').count(), 0);
    assert.deepEqual(faults, []);
    ok('standalone guide and table search still work without the album');
  } finally {
    await browser.close();
  }
}
