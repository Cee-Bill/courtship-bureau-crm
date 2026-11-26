// Data layer: the only file that knows the API's field names.
// Screens use the short names on the left; the database uses the names on the right.
import { localStamp } from './util.js';

const FIELDS = {
  members: { id: 'id', first: 'first_name', last: 'last_name', preferred: 'preferred_name', gender: 'gender', age: 'age_band', dob: 'date_of_birth', city: 'city', province: 'province', country: 'country',
    email: 'email', phone: 'phone', emailOnFile: 'email_on_file', phoneOnFile: 'phone_on_file', prefContact: 'preferred_contact', profession: 'profession', service: 'service', status: 'status',
    start: 'start_on', end: 'end_on', verification: 'verification_status', verifiedOn: 'verified_on', tritonRef: 'triton_ref', mmId: 'matchmaker_id', source: 'source', notes: 'notes',
    blocked: 'blacklisted', blockReason: 'blacklist_reason', blockedOn: 'blacklisted_on', by: 'created_by' },
  enquiries: { id: 'id', date: 'received_on', first: 'first_name', last: 'last_name', email: 'email', phone: 'phone', emailOnFile: 'email_on_file', phoneOnFile: 'phone_on_file', city: 'city',
    source: 'source', form: 'form', notes: 'notes', status: 'status', gender: 'gender', age: 'age_band', firstCall: 'first_call_on', outcome: 'outcome', closed: 'closed_on', memberId: 'member_id', by: 'created_by' },
  intakes: { id: 'id', memberId: 'member_id', date: 'submitted_on', status: 'status', about_you: 'about_you', life_built: 'life_built', values_faith_culture: 'values_faith_culture',
    relationships: 'relationships', children: 'children', practical: 'practical', hoping_to_meet: 'hoping_to_meet', final: 'final', mmNotes: 'matchmaker_notes' },
  notes: { id: 'id', memberId: 'member_id', date: 'noted_on', type: 'type', text: 'body', authorId: 'author_id' },
  communications: { id: 'id', memberId: 'member_id', enquiryId: 'enquiry_id', date: 'occurred_on', dir: 'direction', channel: 'channel', subject: 'subject', summary: 'summary',
    follow: 'follow_up', followOn: 'follow_up_on', authorId: 'author_id' },
  meetings: { id: 'id', memberId: 'member_id', enquiryId: 'enquiry_id', mmId: 'matchmaker_id', date: 'meeting_on', time: 'meeting_time', type: 'type', via: 'via', status: 'status',
    source: 'source', googleId: 'google_event_id' },
  payments: { id: 'id', memberId: 'member_id', what: 'type', amount: 'amount_cents', status: 'status', date: 'received_on', note: 'note' },
  sensitive_index: { id: 'id', memberId: 'member_id', type: 'doc_type', where: 'location', received: 'received_on', destroy: 'destroy_on', note: 'note' },
  introductions: { id: 'id', date: 'curated_on', a: 'member_a', b: 'member_b', mmId: 'matchmaker_id', rationale: 'rationale', from: 'origin', cardA: 'card_a_url', cardB: 'card_b_url',
    aResp: 'a_response', bResp: 'b_response', matchDate: 'matched_on', contactDate: 'contact_on', meetDate: 'first_meeting_on', aDebrief: 'a_debrief', bDebrief: 'b_debrief',
    aSaid: 'a_said', bSaid: 'b_said', outcome: 'outcome', closed: 'closed_on', lessons: 'lessons' },
  suggestions: { id: 'id', date: 'proposed_on', a: 'member_a', b: 'member_b', byId: 'proposed_by', rationale: 'rationale', grounds: 'grounds', status: 'status', reason: 'decline_reason', introId: 'introduction_id' },
  contacts: { id: 'id', role: 'role', name: 'name', org: 'organisation', phone: 'phone', email: 'email', phoneOnFile: 'phone_on_file', emailOnFile: 'email_on_file', notes: 'notes', reviewed: 'reviewed_on' },
  incidents: { id: 'id', date: 'detected_on', type: 'type', description: 'description', affected: 'affected', severity: 'severity', stage: 'stage', actions: 'actions_taken',
    lawyer: 'lawyer_notified', outcome: 'outcome', closed: 'closed_on', lessons: 'lessons' },
  team: { id: 'id', name: 'name', email: 'email', role: 'role', takes: 'takes_members', color: 'color', active: 'active' },
  automation_log: { id: 'id', at: 'run_at', form: 'form_type', name: 'name', action: 'action', reply: 'reply_sent', by: 'written_by', note: 'note' },
  backups: { id: 'id', at: 'run_at', type: 'type', result: 'result', rows: 'rows_written', note: 'note' },
  access_log: { id: 'id', at: 'at', who: 'user_email', what: 'action', rec: 'record' },
  audit_log: { id: 'id', at: 'at', who: 'user_email', table: 'table_name', rec: 'record_id', action: 'action', fields: 'fields' }
};
const BOOL = new Set(['blocked', 'follow', 'takes', 'active', 'lawyer', 'emailOnFile', 'phoneOnFile']);
const STAMP = new Set(['automation_log', 'backups', 'access_log', 'audit_log']);
export const INTAKE_SECTIONS = [['about_you', 'About you'], ['life_built', 'The life you have built'], ['values_faith_culture', 'Values, faith and culture'], ['relationships', 'Relationships'],
  ['children', 'Children'], ['practical', 'Practical'], ['hoping_to_meet', 'Hoping to meet'], ['final', 'Final']];

/** Database row -> screen record. Empty values become '' so screens can test them simply. */
export function fromRow(table, row) {
  const map = FIELDS[table], out = {};
  for (const [k, col] of Object.entries(map)) {
    let v = row[col];
    if (BOOL.has(k)) v = !!v;
    else if (table === 'payments' && k === 'amount') v = (Number(v) || 0) / 100;
    else if (table === 'suggestions' && k === 'grounds') { try { v = typeof v === 'string' ? JSON.parse(v) : (v || []); } catch { v = []; } if (!Array.isArray(v)) v = []; }
    else if (STAMP.has(table) && k === 'at') v = localStamp(v);
    else v = v ?? '';
    out[k] = v;
  }
  if (table === 'members' || table === 'enquiries') Object.defineProperty(out, 'name', { get() { return (this.first + ' ' + this.last).trim(); }, enumerable: false });
  return out;
}
/** Screen changes -> the JSON body the API expects. Only the keys given are sent. */
export function toRow(table, changes) {
  const map = FIELDS[table], out = {};
  for (const [k, v] of Object.entries(changes)) {
    const col = map[k]; if (!col || k === 'id' || k.endsWith('OnFile')) continue;
    if (table === 'payments' && k === 'amount') out[col] = Math.round(Number(v) * 100);
    else if (BOOL.has(k)) out[col] = !!v;
    else out[col] = v === undefined ? null : v;
  }
  return out;
}

/* ---------- requests ---------- */
export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
export async function req(method, path, body) {
  let r;
  try { r = await fetch('/api/' + path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new ApiError(0, 'The CRM could not be reached, or your sign-in has expired. Check the connection, or reload the page to sign in again.'); }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, (data && data.error) || `The server answered ${r.status}.`);
  return data;
}

/* ---------- the records held in the page, loaded from /api/bootstrap ---------- */
const KEY = { enquiries: 'enquiries', members: 'members', intakes: 'intakes', notes: 'notes', communications: 'comms', meetings: 'meetings', payments: 'payments', sensitive_index: 'sensitive',
  introductions: 'intros', suggestions: 'suggestions', contacts: 'contacts', incidents: 'incidents', team: 'team', automation_log: 'autolog', backups: 'backups', access_log: 'accessLog', audit_log: 'audit' };
export const db = { me: null, settings: {}, lists: {}, roles: {}, loaded: new Set() };
for (const k of Object.values(KEY)) db[k] = [];

/** Flat settings ("followup.due") become nested (settings.followup.due) for the screens. */
function nest(flat) { const out = {}; for (const [k, v] of Object.entries(flat)) { const [g, ...rest] = k.split('.'); (out[g] ||= {})[rest.join('.')] = v; } return out; }

export async function load() {
  const b = await req('GET', 'bootstrap');
  db.me = b.me; db.settings = nest(b.settings || {}); db.lists = b.lists || {}; db.roles = b.roles || {}; db.loaded = new Set(Object.keys(b.tables || {}));
  for (const [table, key] of Object.entries(KEY)) db[key] = (b.tables[table] || []).map(r => fromRow(table, r));
  return db;
}
const arr = table => db[KEY[table]];

/** Creates a record and adds it to the page only after the API has saved it. */
export async function create(table, fields) {
  const rec = fromRow(table, await req('POST', table, toRow(table, fields)));
  arr(table).push(rec); return rec;
}
/** Saves changes to a record; the page copy is replaced by what the API returns. */
export async function update(table, rec, changes) {
  const saved = fromRow(table, await req('PATCH', `${table}/${encodeURIComponent(rec.id)}`, toRow(table, changes)));
  for (const k of Object.keys(saved)) rec[k] = saved[k];
  return rec;
}
export async function remove(table, id) { await req('DELETE', `${table}/${encodeURIComponent(id)}`); }
export async function convertEnquiry(id) {
  const r = await req('POST', `enquiries/${encodeURIComponent(id)}/convert`);
  const m = fromRow('members', r.member), q = fromRow('enquiries', r.enquiry);
  db.members.push(m); const i = db.enquiries.findIndex(x => x.id === q.id); if (i >= 0) db.enquiries[i] = q;
  return { member: m, enquiry: q };
}
export async function acceptSuggestion(id, form) {
  const r = await req('POST', `suggestions/${encodeURIComponent(id)}/accept`, toRow('introductions', form));
  const x = fromRow('introductions', r.introduction), s = fromRow('suggestions', r.suggestion);
  db.intros.push(x); const i = db.suggestions.findIndex(y => y.id === s.id); if (i >= 0) db.suggestions[i] = s;
  return { intro: x, suggestion: s };
}
export async function reveal(table, id) { return req('POST', 'reveal', { table, id }); }
export async function refresh(table) { if (!db.loaded.has(table)) return; db[KEY[table]] = (await req('GET', table)).map(r => fromRow(table, r)); }

/* ---------- configuration ---------- */
export async function saveSetting(group, key, value) { await req('PUT', 'settings', { [group + '.' + key]: value }); (db.settings[group] ||= {})[key] = value; }
export async function saveList(name, values) { const r = await req('PUT', 'lists/' + encodeURIComponent(name), { values }); db.lists[name] = r.values; }
export async function saveRole(name, permissions) { const r = await req('PUT', 'roles/' + encodeURIComponent(name), { permissions }); db.roles[name] = r.permissions; }
export async function deleteRole(name) { await req('DELETE', 'roles/' + encodeURIComponent(name)); delete db.roles[name]; }
