// The Courtship Bureau CRM — API (Cloudflare Pages Functions + D1)
// Every request: identify the signed-in person -> look up their role -> check the permission ->
// do the work -> write the audit log. Contact details are encrypted at rest and masked on the way out.

const TABLES = {
  members:         { prefix: 'M', enc: ['email', 'phone'], write: 'edit' },
  enquiries:       { prefix: 'E', enc: ['email', 'phone'], write: 'edit' },
  intakes:         { prefix: 'I', write: 'edit' },
  notes:           { prefix: 'N', read: 'notes', write: 'notes' },
  communications:  { prefix: 'C', write: 'edit' },
  meetings:        { prefix: 'G', write: 'edit' },
  payments:        { prefix: 'P', write: 'pay' },
  sensitive_index: { prefix: 'S', write: 'edit' },
  introductions:   { prefix: 'X', write: 'intro' },
  suggestions:     { prefix: 'R', write: 'intro' },
  contacts:        { prefix: 'K', enc: ['email', 'phone'], write: 'config' },
  incidents:       { prefix: 'A', write: 'config' },
  team:            { prefix: 'T', write: 'config' },
  automation_log:  { auto: true, write: 'edit', appendOnly: true },
  backups:         { auto: true, read: 'backup', write: 'backup', appendOnly: true },
  access_log:      { auto: true, read: 'config', readOnly: true },
  audit_log:       { auto: true, read: 'config', readOnly: true }
};
const SERVER_COLUMNS = new Set(['id', 'created_at', 'updated_at', 'created_by']);

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (status, message) => json({ error: message }, status);
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

/* ---------- identity: Cloudflare Access puts a signed token on every request ---------- */
let certCache = { at: 0, keys: [] };
const b64urlBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
async function verifyAccessJwt(token, env) {
  const [h, p, sig] = token.split('.'); if (!sig) return null;
  const header = JSON.parse(new TextDecoder().decode(b64urlBytes(h))), payload = JSON.parse(new TextDecoder().decode(b64urlBytes(p)));
  if (Date.now() - certCache.at > 3600e3) {
    const r = await fetch(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
    certCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const jwk = certCache.keys.find(k => k.kid === header.kid); if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(sig), new TextEncoder().encode(h + '.' + p));
  const aud = [].concat(payload.aud || []);
  if (!ok || payload.exp * 1000 < Date.now() || !aud.includes(env.ACCESS_AUD)) return null;
  return payload;
}
async function identify(request, env) {
  const host = new URL(request.url).hostname;
  if (env.DEV_USER && (host === 'localhost' || host === '127.0.0.1')) return request.headers.get('x-dev-user') || env.DEV_USER; // local testing only
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const token = request.headers.get('Cf-Access-Jwt-Assertion'); if (!token) return null;
  const payload = await verifyAccessJwt(token, env);
  return payload ? (payload.email || payload.common_name || null) : null;   // common_name = a service token (the agent)
}
async function loadUser(env, identity) {
  const row = await env.DB.prepare('SELECT t.id, t.name, t.email, t.role, r.permissions FROM team t JOIN roles r ON r.name = t.role WHERE lower(t.email) = lower(?) AND t.active = 1').bind(identity).first();
  return row ? { id: row.id, name: row.name, email: row.email, role: row.role, permissions: JSON.parse(row.permissions) } : null;
}
const need = (user, perm) => { if (!user.permissions.includes(perm)) throw new HttpError(403, `Your role (${user.role}) is not allowed to do this. Needed: ${perm}.`); };

/* ---------- contact details: encrypted in the database, masked in every list ---------- */
let keyCache = null;
async function dataKey(env) {
  if (!env.DATA_KEY) throw new HttpError(500, 'DATA_KEY is not configured.');
  return keyCache || (keyCache = await crypto.subtle.importKey('raw', Uint8Array.from(atob(env.DATA_KEY), c => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt']));
}
async function encrypt(env, text) {
  if (text == null || text === '') return null;
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await dataKey(env), new TextEncoder().encode(String(text))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return btoa(String.fromCharCode(...out));
}
async function decrypt(env, stored) {
  if (!stored) return '';
  const raw = Uint8Array.from(atob(stored), c => c.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, await dataKey(env), raw.slice(12)));
}
const mask = { email: e => e ? e[0] + '•••••@•••••' + e.slice(e.lastIndexOf('.')) : '', phone: p => p ? '•••-•••-' + p.slice(-4) : '' };
async function present(env, table, row, reveal = false) {
  for (const f of TABLES[table].enc || []) {
    const plain = await decrypt(env, row[f + '_enc']); delete row[f + '_enc'];
    row[f] = reveal ? plain : mask[f](plain); row[f + '_on_file'] = !!plain;
  }
  return row;
}

/* ---------- database helpers ---------- */
const columnCache = new Map();
async function columnsOf(env, table) {
  if (!columnCache.has(table)) columnCache.set(table, (await env.DB.prepare(`PRAGMA table_info(${table})`).all()).results.map(c => c.name));
  return columnCache.get(table);
}
async function nextId(env, prefix) {
  const r = await env.DB.prepare('INSERT INTO counters(prefix, last) VALUES (?, 1) ON CONFLICT(prefix) DO UPDATE SET last = last + 1 RETURNING last').bind(prefix).first();
  return prefix + String(r.last).padStart(4, '0');
}
const audit = (env, user, table, id, action, fields) => env.DB.prepare('INSERT INTO audit_log(user_email, table_name, record_id, action, fields) VALUES (?, ?, ?, ?, ?)').bind(user.email, table, String(id), action, fields ? JSON.stringify(fields) : null);

/** Turns the JSON a client sends into column -> value pairs, refusing anything unknown. */
async function toColumns(env, table, body) {
  const cols = await columnsOf(env, table), enc = TABLES[table].enc || [], out = {};
  for (const [k, v] of Object.entries(body || {})) {
    if (enc.includes(k)) { out[k + '_enc'] = await encrypt(env, v); continue; }
    if (k.endsWith('_on_file')) continue;
    if (!cols.includes(k) || SERVER_COLUMNS.has(k) || k.endsWith('_enc')) throw new HttpError(400, `Unknown or read-only field: ${k}`);
    out[k] = v === '' ? null : typeof v === 'boolean' ? (v ? 1 : 0) : (v !== null && typeof v === 'object') ? JSON.stringify(v) : v;
  }
  if (!Object.keys(out).length) throw new HttpError(400, 'Nothing to save.');
  return out;
}
async function listRows(env, table, limit) {
  const order = TABLES[table].auto ? 'id DESC' : 'id';
  const rows = (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY ${order}${limit ? ' LIMIT ' + limit : ''}`).all()).results;
  for (const r of rows) await present(env, table, r);
  return rows;
}
async function getRow(env, table, id) {
  const row = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first();
  if (!row) throw new HttpError(404, `${table} ${id} was not found.`);
  return row;
}

/* ---------- rules the data must keep ---------- */
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
/** Blacklisted members never go into a new introduction or suggestion. */
async function refuseBlacklisted(env, ids) {
  ids = [...new Set(ids.filter(Boolean))]; if (!ids.length) return;
  const rows = (await env.DB.prepare(`SELECT id, first_name, last_name FROM members WHERE blacklisted = 1 AND id IN (${ids.map(() => '?').join(', ')})`).bind(...ids).all()).results;
  if (rows.length) throw new HttpError(400, `${rows.map(r => `${r.first_name} ${r.last_name} (${r.id})`).join(' and ')} ${rows.length > 1 ? 'are' : 'is'} blacklisted and cannot be placed in an introduction or suggestion.`);
}
/** On create: both people are checked. On update: only people being newly placed in the pair. */
async function checkPair(env, table, data, existing) {
  if (table !== 'introductions' && table !== 'suggestions') return;
  await refuseBlacklisted(env, ['member_a', 'member_b'].filter(k => k in data && (!existing || data[k] !== existing[k])).map(k => data[k]));
}
/** The Founder is never made inactive, and nobody is made inactive while members are still assigned to them. */
async function checkTeamChange(env, existing, data) {
  if (!('active' in data) || data.active) return;
  if (existing.role === 'Founder') throw new HttpError(400, 'The Founder cannot be made inactive.');
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE matchmaker_id = ?').bind(existing.id).first()).n;
  if (n) throw new HttpError(409, `Reassign ${existing.name}'s ${n} member${n > 1 ? 's' : ''} first.`);
}

/* ---------- routes ---------- */
async function bootstrap(env, user) {
  const tables = {};
  for (const [name, cfg] of Object.entries(TABLES)) if (user.permissions.includes(cfg.read || 'view')) tables[name] = await listRows(env, name, cfg.auto ? 300 : 0);
  const settings = {}; for (const r of (await env.DB.prepare('SELECT key, value FROM settings').all()).results) settings[r.key] = JSON.parse(r.value);
  const lists = {}; for (const r of (await env.DB.prepare('SELECT list_name, value FROM lists ORDER BY list_name, position, id').all()).results) (lists[r.list_name] ||= []).push(r.value);
  const roles = {}; for (const r of (await env.DB.prepare('SELECT name, permissions FROM roles').all()).results) roles[r.name] = JSON.parse(r.permissions);
  return json({ me: user, settings, lists, roles, tables });
}
async function createRow(env, user, table, body) {
  const cfg = TABLES[table], data = await toColumns(env, table, body), cols = await columnsOf(env, table);
  await checkPair(env, table, data, null);
  if (!cfg.auto) data.id = await nextId(env, cfg.prefix);
  if (cols.includes('created_by')) data.created_by = user.name;
  if (cols.includes('author_id') && !data.author_id) data.author_id = user.id;
  const keys = Object.keys(data);
  const res = await env.DB.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')}) RETURNING *`).bind(...keys.map(k => data[k])).first();
  await audit(env, user, table, res.id, 'create', Object.keys(body)).run();
  return json(await present(env, table, res), 201);
}
async function updateRow(env, user, table, id, body) {
  const existing = await getRow(env, table, id);
  const data = await toColumns(env, table, body), keys = Object.keys(data), cols = await columnsOf(env, table);
  await checkPair(env, table, data, existing);
  if (table === 'team') await checkTeamChange(env, existing, data);
  const sets = keys.map(k => `${k} = ?`).concat(cols.includes('updated_at') ? ["updated_at = datetime('now')"] : []);
  const res = await env.DB.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ? RETURNING *`).bind(...keys.map(k => data[k]), id).first();
  await audit(env, user, table, id, 'update', Object.keys(body)).run();
  return json(await present(env, table, res));
}
async function convertEnquiry(env, user, id) {
  const q = await getRow(env, 'enquiries', id);
  if (q.member_id) throw new HttpError(409, `${id} is already member ${q.member_id}.`);
  const memberId = await nextId(env, 'M'), today = new Date().toISOString().slice(0, 10);
  const country = ['Lagos', 'Abuja'].includes(q.city) ? 'Nigeria' : q.city === 'Accra' ? 'Ghana' : 'Canada';
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO members (id, first_name, last_name, gender, age_band, city, country, email_enc, phone_enc, service, status, start_on, matchmaker_id, source, notes, created_by)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'In Onboarding', ?, ?, ?, ?, ?)`)
      .bind(memberId, q.first_name, q.last_name || '', q.gender, q.age_band, q.city, country, q.email_enc, q.phone_enc, q.form === 'Private Search' ? 'Private Search' : 'Registry', today, user.id, q.source, q.notes, user.name),
    env.DB.prepare("UPDATE enquiries SET member_id = ?, status = 'Proceeding', outcome = 'Proceeding', updated_at = datetime('now') WHERE id = ?").bind(memberId, id),
    audit(env, user, 'members', memberId, 'create', ['converted from ' + id]),
    audit(env, user, 'enquiries', id, 'update', ['member_id', 'status'])
  ]);
  return json({ member: await present(env, 'members', await getRow(env, 'members', memberId)), enquiry: await present(env, 'enquiries', await getRow(env, 'enquiries', id)) }, 201);
}
/** Accepting a suggestion opens an introduction and marks the suggestion, in one step. Nothing is sent to anyone. */
async function acceptSuggestion(env, user, id, body) {
  const s = await getRow(env, 'suggestions', id);
  if (s.status !== 'To review') throw new HttpError(409, `${id} has already been decided (${s.status}).`);
  await refuseBlacklisted(env, [s.member_a, s.member_b]);
  const introId = await nextId(env, 'X'), b = body || {};
  const curated = isDate(b.curated_on) ? b.curated_on : new Date().toISOString().slice(0, 10);
  const blank = v => (v == null || String(v).trim() === '') ? null : String(v);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO introductions (id, curated_on, member_a, member_b, matchmaker_id, rationale, origin, card_a_url, card_b_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(introId, curated, s.member_a, s.member_b, blank(b.matchmaker_id) || user.id, blank(b.rationale) ?? s.rationale, 'From suggestion ' + id, blank(b.card_a_url), blank(b.card_b_url)),
    env.DB.prepare("UPDATE suggestions SET status = 'Accepted', introduction_id = ? WHERE id = ?").bind(introId, id),
    audit(env, user, 'introductions', introId, 'create', ['accepted from ' + id]),
    audit(env, user, 'suggestions', id, 'update', ['status', 'introduction_id'])
  ]);
  return json({ introduction: await getRow(env, 'introductions', introId), suggestion: await getRow(env, 'suggestions', id) }, 201);
}
async function reveal(env, user, body) {
  need(user, 'reveal');
  const cfg = TABLES[body.table]; if (!cfg || !cfg.enc) throw new HttpError(400, 'Nothing to reveal on that table.');
  const row = await getRow(env, body.table, body.id), out = {};
  for (const f of cfg.enc) out[f] = await decrypt(env, row[f + '_enc']);
  await env.DB.prepare('INSERT INTO access_log(user_email, action, record) VALUES (?, ?, ?)').bind(user.email, 'Revealed contact details', `${body.table} ${body.id}`).run();
  return json(out);
}

export async function onRequest(ctx) {
  try { return await route(ctx); }
  catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message);
    const msg = String(e && e.message || e);
    const dup = /UNIQUE constraint failed: (\w+)\.(\w+)/.exec(msg);
    if (dup) return fail(400, `That ${dup[2].replace(/_/g, ' ')} is already used by another ${dup[1] === 'team' ? 'person on the team' : 'record'}.`);
    if (/FOREIGN KEY|CHECK constraint|UNIQUE constraint|NOT NULL/.test(msg)) return fail(400, 'That could not be saved: ' + msg.replace(/^.*?: /, ''));
    console.error(e); return fail(500, 'Something went wrong on the server.');
  }
}
async function route({ request, env, params }) {
    const identity = await identify(request, env);
    if (!identity) return fail(401, 'Please sign in.');
    const user = await loadUser(env, identity);
    if (!user) return fail(403, `${identity} has no access to the CRM. Ask the founder to add you under Configuration › Team.`);

    const path = [].concat(params.path || []), [a, b, c] = path, method = request.method;
    const body = ['POST', 'PATCH', 'PUT'].includes(method) ? await request.json().catch(() => ({})) : null;

    if (a === 'bootstrap' && method === 'GET') return bootstrap(env, user);
    if (a === 'reveal' && method === 'POST') return reveal(env, user, body);

    if (a === 'settings' && method === 'PUT') { need(user, 'config');
      await env.DB.batch(Object.entries(body).map(([k, v]) => env.DB.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, JSON.stringify(v))).concat(audit(env, user, 'settings', Object.keys(body).join(','), 'update', Object.keys(body))));
      return json({ ok: true }); }
    if (a === 'lists' && b && method === 'PUT') { need(user, 'config'); const name = decodeURIComponent(b), values = [...new Set((body.values || []).map(v => String(v).trim()).filter(Boolean))];
      await env.DB.batch([env.DB.prepare('DELETE FROM lists WHERE list_name = ?').bind(name), ...values.map((v, i) => env.DB.prepare('INSERT INTO lists(list_name, value, position) VALUES (?, ?, ?)').bind(name, v, i)), audit(env, user, 'lists', name, 'update', null)]);
      return json({ name, values }); }
    if (a === 'roles' && b) { need(user, 'config'); const name = decodeURIComponent(b);
      if (name === 'Founder') throw new HttpError(400, 'The Founder role cannot be changed.');
      if (method === 'PUT') { await env.DB.batch([env.DB.prepare('INSERT INTO roles(name, permissions) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET permissions = excluded.permissions').bind(name, JSON.stringify(body.permissions || [])), audit(env, user, 'roles', name, 'update', null)]); return json({ name, permissions: body.permissions || [] }); }
      if (method === 'DELETE') { if (await env.DB.prepare('SELECT 1 FROM team WHERE role = ?').bind(name).first()) throw new HttpError(409, 'Someone still has this role. Change their role first.');
        await env.DB.batch([env.DB.prepare('DELETE FROM roles WHERE name = ?').bind(name), audit(env, user, 'roles', name, 'delete', null)]); return json({ ok: true }); } }

    const cfg = TABLES[a]; if (!cfg) return fail(404, 'Not found.');
    if (a === 'enquiries' && b && c === 'convert' && method === 'POST') { need(user, 'edit'); return convertEnquiry(env, user, b); }
    if (a === 'suggestions' && b && c === 'accept' && method === 'POST') { need(user, 'intro'); return acceptSuggestion(env, user, b, body); }
    if (method === 'GET') { need(user, cfg.read || 'view'); return json(b ? await present(env, a, await getRow(env, a, b)) : await listRows(env, a)); }
    if (cfg.readOnly) return fail(405, 'This log cannot be changed.');
    if (method === 'POST' && !b) { need(user, cfg.write); return createRow(env, user, a, body); }
    if (cfg.appendOnly) return fail(405, 'Entries in this log cannot be changed or removed.');
    if (method === 'PATCH' && b) { need(user, cfg.write); return updateRow(env, user, a, b, body); }
    if (method === 'DELETE' && b) { need(user, 'del'); const row = await getRow(env, a, b);
      if (a === 'team' && row.role === 'Founder') throw new HttpError(400, 'The Founder cannot be removed.');
      await env.DB.batch([env.DB.prepare(`DELETE FROM ${a} WHERE id = ?`).bind(b), audit(env, user, a, b, 'delete', null)]); return json({ ok: true }); }
    return fail(405, 'Method not allowed.');
}
