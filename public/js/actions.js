// Every button and dropdown. Changes go to the API first; the page only changes once the API has saved them.
// If saving fails, a message says why and the screen is redrawn from the records as they were.
import { db, create, update, remove, load, convertEnquiry, acceptSuggestion, reveal, refresh, saveSetting, saveList, saveRole, deleteRole } from './api.js';
import { $, esc, T, fmt } from './util.js';
import { can, mem, enq, matchmakers, mmOptions, teamById, isMatch, openIntro, cleared, CLOSED } from './derive.js';
import { state, toast, failMsg, openForm, formError, closeDialog, sel, remember, revealedValue, F } from './ui.js';
import { render, enquiryDialog, WIDGETS, INCIDENT_STAGES } from './views.js';

const L = n => db.lists[n] || [];
const AGES = () => L('Age bands');
const withCurrent = (opts, v) => v && !opts.includes(v) ? [...opts, v] : opts;
const blankFirst = (opts, v) => v ? withCurrent(opts, v) : ['', ...opts];
const TEAM_COLORS = ['var(--s1)', 'var(--s3)', 'var(--s2)', 'var(--s7)', 'var(--s5)', 'var(--s4)'];
const yesNo = ['No', 'Yes'];
const plain = msg => Object.assign(new Error(msg), { plain: true });
/** Runs a save; on failure shows the reason and redraws from the unchanged records. */
async function save(fn, okMsg) {
  try { const msg = await fn(); render(); const m = msg ?? okMsg; if (m) toast(m); }
  catch (e) { render(); toast(failMsg(e), true); }
  return false;
}
const goMember = id => { closeDialog(); state.memberId = id; state.tab = 'Profile'; if (location.hash !== '#members') location.hash = 'members'; else { render(); window.scrollTo(0, 0); } };
/** For contact details: blank means "leave as it is", unless the details are revealed (then the box holds them). */
const contactField = (table, rec, k, label, type) => { const r = rec.id ? revealedValue(table, rec.id, k) : undefined, onFile = rec[k + 'OnFile'];
  return { k, label, type, val: r ?? '', ph: r === undefined && onFile ? 'On file, hidden. Type to replace.' : '' }; };
const contactChanges = (table, rec, v, keys) => { const out = {}; for (const k of keys) { const r = rec.id ? revealedValue(table, rec.id, k) : undefined; if (v[k] !== '' || (r !== undefined && r !== '')) { if (r === undefined || v[k] !== r) out[k] = v[k]; } } return out; };

export const ACT = {
  customise() { state.customise = !state.customise; },
  'new-enquiry'() { openForm('New enquiry', [{ k: 'first', label: 'First name', req: true }, { k: 'last', label: 'Surname', req: true }, { k: 'email', label: 'Email', type: 'email', full: true }, sel('city', 'City', L('Cities')), sel('source', 'Source', L('Enquiry sources')), sel('gender', 'Gender', ['Female', 'Male']), sel('age', 'Age band', AGES()), sel('form', 'Enquiry', ['Registry', 'Private Search', 'Introductions Evening'], 'Registry', true), { k: 'notes', label: 'Initial notes', type: 'textarea', full: true }],
    async v => { const q = await create('enquiries', { ...v, date: T, status: 'New' }); return 'Added ' + q.id + ' · ' + q.name; }, 'Add enquiry'); return false; },
  'open-member'(el, e) { e.preventDefault(); goMember(el.dataset.id); return false; },
  'back-members'(el, e) { e.preventDefault(); state.memberId = null; },
  tab(el) { state.tab = el.dataset.t; },
  rectab(el) { state.recTab = el.dataset.t; },
  pg(el) { state.pg[el.dataset.id] = (state.pg[el.dataset.id] || 0) + +el.dataset.d; },
  clear(el) { state.f[el.dataset.v] = { q: '', when: '' }; state.pg[el.dataset.v] = 0; },
  week(el) { state.week = +el.dataset.d === 0 ? 0 : state.week + +el.dataset.d; },
  async reveal(el) {
    const table = el.dataset.table, id = el.dataset.id, minutes = Number((db.settings.privacy || {}).revealMinutes) || 10;
    el.disabled = true;
    try {
      const values = await reveal(table, id);
      remember(table, id, values, minutes, () => { redrawEnquiry(); render(); });
      redrawEnquiry(); render(); toast(`Contact details shown for ${minutes} minutes. Recorded in the access log.`);
      refresh('access_log').then(render).catch(() => {});
    } catch (e) { el.disabled = false; toast('Could not reveal. ' + e.message, true); }
    return false;
  },
  'edit-member'() { const m = mem(state.memberId); openForm('Edit ' + m.name, [{ k: 'first', label: 'First name', val: m.first, req: true }, { k: 'last', label: 'Surname', val: m.last, req: true }, sel('gender', 'Gender', blankFirst(['Female', 'Male'], m.gender), m.gender), sel('age', 'Age band', blankFirst(AGES(), m.age), m.age), sel('city', 'City', blankFirst(L('Cities'), m.city), m.city), { k: 'country', label: 'Country', val: m.country }, { k: 'profession', label: 'Profession', val: m.profession }, sel('prefContact', 'Prefers', blankFirst(L('Contact channels'), m.prefContact), m.prefContact), contactField('members', m, 'email', 'Email (hidden on screen)', 'email'), contactField('members', m, 'phone', 'Phone (hidden on screen)'), sel('service', 'Service', withCurrent(L('Services'), m.service), m.service), sel('mmId', 'Matchmaker', mmOptions(m.mmId), m.mmId), { k: 'notes', label: 'Summary note', type: 'textarea', val: m.notes, full: true }],
    async v => { const { email, phone, ...rest } = v; await update('members', m, { ...rest, ...contactChanges('members', m, v, ['email', 'phone']) }); forget('members', m.id); return 'Saved ' + m.name; }); return false; },
  block() { const m = mem(state.memberId); openForm('Blacklist ' + m.name, [{ k: 'reason', label: 'Reason (kept on the record)', type: 'textarea', req: true, full: true }],
    async v => { await update('members', m, { blocked: true, blockReason: v.reason, blockedOn: T }); return m.name + ' is blacklisted and will not be considered for a match.'; }, 'Blacklist', 'A blacklisted member is kept on file and clearly marked, is left out of suggestions and the Registry count, and cannot be placed in an introduction.'); return false; },
  unblock() { const m = mem(state.memberId); return save(async () => { await update('members', m, { blocked: false, blockReason: '', blockedOn: '' }); return m.name + ' is eligible again.'; }); },
  'mem-delete'() { const m = mem(state.memberId), n = (arr, f) => arr.filter(f).length;
    const items = [['matchmaker note', n(db.notes, x => x.memberId === m.id)], ['communication', n(db.comms, x => x.memberId === m.id)], ['meeting', n(db.meetings, x => x.memberId === m.id)], ['payment', n(db.payments, x => x.memberId === m.id)], ['introduction', n(db.intros, x => x.a === m.id || x.b === m.id)], ['suggestion', n(db.suggestions, x => x.a === m.id || x.b === m.id)], ['intake form', n(db.intakes, x => x.memberId === m.id)], ['sensitive document pointer', n(db.sensitive, x => x.memberId === m.id)]].filter(x => x[1]);
    const linked = db.enquiries.find(e => e.memberId === m.id);
    const intro = `This permanently erases ${esc(m.name)} (${esc(m.id)}) and everything attached to them. It cannot be undone.</p><ul class="erase"><li>The member record, with contact details</li>${items.map(([w, c]) => `<li>${c} ${w}${c > 1 ? 's' : ''}${w === 'introduction' || w === 'suggestion' ? ' (also removed from the other person’s record)' : ''}</li>`).join('')}</ul>${linked ? `<p>Enquiry ${esc(linked.id)} stays on file, no longer linked to a member.</p>` : ''}${m.blocked ? `<p class="warnbox"><b>This member is blacklisted.</b> Deleting also erases the blacklist record, so the CRM will no longer know to keep this person out of introductions.</p>` : ''}<p>The audit log keeps a line saying the record was deleted.`;
    openForm('Delete ' + m.name, [{ k: 'confirm', label: `Type ${m.id} to confirm`, req: true, full: true }], async v => {
      if (v.confirm.toUpperCase() !== m.id) throw plain(`Type ${m.id} exactly to confirm.`);
      await remove('members', m.id); forget('members', m.id); state.memberId = null; await load(); return m.name + ' and everything attached to them has been erased.';
    }, 'Delete for good', intro, { danger: true }); return false; },
  'add-note'() { const m = mem(state.memberId); openForm('Add a note for ' + m.name, [sel('type', 'Type', L('Note types'), 'Conversation Summary', true), { k: 'text', label: 'Note', type: 'textarea', req: true, full: true }],
    async v => { await create('notes', { memberId: m.id, date: T, ...v }); return 'Note added.'; }, 'Add note'); return false; },
  'add-comm'() { const m = mem(state.memberId); openForm('Log a conversation with ' + m.name, [{ k: 'date', label: 'Date', type: 'date', val: T, req: true }, sel('dir', 'Direction', ['Outbound', 'Inbound']), sel('channel', 'Channel', L('Contact channels')), sel('follow', 'Follow-up needed', yesNo), { k: 'subject', label: 'Subject', req: true, full: true }, { k: 'summary', label: 'Summary', type: 'textarea', req: true, full: true }],
    async v => { await create('communications', { memberId: m.id, ...v, follow: v.follow === 'Yes' }); return 'Logged. The follow-up clock for ' + m.first + ' has restarted.'; }, 'Log it'); return false; },
  'log-call'() { const m = mem(state.memberId); openForm('Log a call with ' + m.name, [{ k: 'date', label: 'Date', type: 'date', val: T, req: true }, { k: 'time', label: 'Time', type: 'time', val: '10:00', req: true }, sel('type', 'Type', L('Meeting types')), sel('via', 'How', L('Call methods outside Google')), sel('status', 'Result', ['Held', 'No-show'], 'Held', true), { k: 'summary', label: 'Summary (also saved to Communications)', type: 'textarea', full: true }],
    async v => {
      await create('meetings', { memberId: m.id, mmId: m.mmId, source: 'Logged in CRM', date: v.date, time: v.time, type: v.type, via: v.via, status: v.status });
      if (v.status === 'Held') {
        try { await create('communications', { memberId: m.id, date: v.date, dir: 'Outbound', channel: v.via === 'Phone' ? 'Phone' : 'In Person', subject: v.type, summary: v.summary || 'Call held.', follow: false }); }
        catch (e) { closeDialog(); render(); toast('The call was logged, but the Communications entry was not saved. ' + e.message + ' Add it from Communications.', true); return null; }
        return 'Call logged. The follow-up clock for ' + m.first + ' has restarted.';
      }
      return 'No-show recorded.';
    }, 'Log call', 'For calls on your phone or in person. Anything booked in Google Calendar arrives here by itself.'); return false; },
  sync() { toast('Google Calendar sync arrives in a later stage. Until then, log calls by hand from the member’s record.'); return false; },
  'open-enquiry'(el, e) { if (e) e.preventDefault(); const q = enq(el.dataset.id); if (!q) return false; state.openEnquiry = q.id; $('#dialog').innerHTML = enquiryDialog(q); $('#scrim').classList.add('open'); return false; },
  'enq-edit'(el) { const q = enq(el.dataset.id); openForm('Edit ' + q.id, [{ k: 'first', label: 'First name', val: q.first, req: true }, { k: 'last', label: 'Surname', val: q.last, req: true }, contactField('enquiries', q, 'email', 'Email', 'email'), contactField('enquiries', q, 'phone', 'Phone'), sel('city', 'City', blankFirst(L('Cities'), q.city), q.city), sel('source', 'Source', blankFirst(L('Enquiry sources'), q.source), q.source), sel('gender', 'Gender', blankFirst(['Female', 'Male'], q.gender), q.gender), sel('age', 'Age band', blankFirst(AGES(), q.age), q.age), { k: 'notes', label: 'Notes', type: 'textarea', val: q.notes, full: true }],
    async v => { const { email, phone, ...rest } = v; await update('enquiries', q, { ...rest, ...contactChanges('enquiries', q, v, ['email', 'phone']) }); forget('enquiries', q.id); return 'Saved ' + q.id; }); return false; },
  'enq-delete'(el) { const q = enq(el.dataset.id), nc = db.comms.filter(c => c.enquiryId === q.id).length, ng = db.meetings.filter(g => g.enquiryId === q.id).length;
    const intro = `This permanently erases enquiry ${esc(q.id)} for ${esc(q.name)}. It cannot be undone.</p><ul class="erase"><li>The enquiry, with contact details</li>${nc ? `<li>${nc} communication${nc > 1 ? 's' : ''} logged against it</li>` : ''}${ng ? `<li>${ng} meeting${ng > 1 ? 's' : ''} logged against it</li>` : ''}</ul>${q.memberId ? `<p>Member ${esc(q.memberId)} is not affected. Delete the member record separately if that is intended.</p>` : ''}<p>The audit log keeps a line saying the record was deleted.`;
    openForm('Delete ' + q.id, [{ k: 'confirm', label: `Type ${q.id} to confirm`, req: true, full: true }], async v => {
      if (v.confirm.toUpperCase() !== q.id) throw plain(`Type ${q.id} exactly to confirm.`);
      await remove('enquiries', q.id); forget('enquiries', q.id); await load(); return 'Enquiry ' + q.id + ' has been erased.';
    }, 'Delete for good', intro, { danger: true }); return false; },
  'enq-convert'(el) { const q = enq(el.dataset.id); el.disabled = true;
    convertEnquiry(q.id).then(({ member }) => { toast(q.name + ' is now member ' + member.id + '. The enquiry stays linked.'); goMember(member.id); })
      .catch(e => { el.disabled = false; toast(failMsg(e), true); }); return false; },
  'edit-ver'() { const m = mem(state.memberId); openForm('Verification for ' + m.name, [sel('verification', 'Status', withCurrent(L('Verification statuses'), m.verification), m.verification), { k: 'verifiedOn', label: 'Completed on', type: 'date', val: m.verifiedOn }, { k: 'tritonRef', label: 'Triton reference', val: m.tritonRef, full: true }],
    async v => { await update('members', m, v); return 'Verification updated.'; }, 'Save', 'Record the result only. The report stays with Triton Canada.'); return false; },
  'add-payment'() { const m = mem(state.memberId); openForm('Record a payment from ' + m.name, [sel('what', 'For', L('Payment types'), '', true), { k: 'amount', label: 'Amount (CAD)', type: 'number', val: (db.settings.fees || {}).verification ?? '', req: true }, sel('status', 'Status', ['Received', 'Due']), { k: 'date', label: 'Received on', type: 'date', val: T }],
    async v => { const amt = Number(v.amount); if (!(amt >= 0) || v.amount === '') throw plain('Enter the amount in dollars.');
      await create('payments', { memberId: m.id, what: v.what, amount: amt, status: v.status, date: v.status === 'Received' ? v.date : '' }); return 'Payment recorded.'; }, 'Record'); return false; },
  'pay-received'(el) { const p = db.payments.find(x => x.id === el.dataset.id); return save(async () => { await update('payments', p, { status: 'Received', date: T }); return p.what + ' marked received.'; }); },
  'edit-intro'(el) { const x = db.intros.find(i => i.id === el.dataset.id), a = mem(x.a) || { first: x.a }, b = mem(x.b) || { first: x.b }, R = ['Pending', 'Yes', 'No'], D = ['', ...L('Debrief options')];
    openForm(a.first + ' and ' + b.first, [sel('aResp', a.first + '’s answer', R, x.aResp), sel('bResp', b.first + '’s answer', R, x.bResp), { k: 'contactDate', label: 'Contact exchanged on', type: 'date', val: x.contactDate }, { k: 'meetDate', label: 'First meeting on', type: 'date', val: x.meetDate }, { k: 'cardA', label: a.first + '’s card (Canva link)', val: x.cardA }, { k: 'cardB', label: b.first + '’s card (Canva link)', val: x.cardB }, sel('aDebrief', a.first + '’s debrief', withCurrent(D, x.aDebrief), x.aDebrief), sel('bDebrief', b.first + '’s debrief', withCurrent(D, x.bDebrief), x.bDebrief), { k: 'aSaid', label: 'What ' + a.first + ' said', type: 'textarea', val: x.aSaid }, { k: 'bSaid', label: 'What ' + b.first + ' said', type: 'textarea', val: x.bSaid }, sel('outcome', 'Outcome', withCurrent(['', ...L('Introduction outcomes')], x.outcome), x.outcome, true)],
      async v => { const was = isMatch(x), now = v.aResp === 'Yes' && v.bResp === 'Yes', changes = { ...v };
        if (now && !was) changes.matchDate = T; if (!now) changes.matchDate = '';
        if (v.outcome && v.outcome !== 'Continuing' && !x.closed) changes.closed = T; if ((!v.outcome || v.outcome === 'Continuing') && x.closed) changes.closed = '';
        await update('introductions', x, changes);
        return now && !was ? 'Match made: ' + a.first + ' and ' + b.first + '. It now appears on the Matches page.' : 'Introduction updated. The progress track has redrawn.'; }, 'Save', 'The progress track is drawn from these fields. Fill in what has happened and leave the rest blank.'); return false; },
  'sug-accept'(el) { const s = db.suggestions.find(x => x.id === el.dataset.id); startIntro(s.a, s.b, s.rationale, s); return false; },
  'add-intro'() { const ok = db.members.filter(m => !m.blocked && !['Ended', 'Terminated'].includes(m.status)), nm = m => ({ v: m.id, l: m.id + ' · ' + m.name });
    const fs = ok.filter(m => m.gender === 'Female').map(nm), ms = ok.filter(m => m.gender === 'Male').map(nm);
    if (!fs.length || !ms.length) { toast('An introduction needs one eligible woman and one eligible man on file.'); return false; }
    openForm('New introduction', [sel('a', 'First person', fs), sel('b', 'Second person', ms)], v => { setTimeout(() => startIntro(v.a, v.b, '', null), 0); return null; }, 'Continue', 'Choose the two people. Blacklisted and ended members are not offered.'); return false; },
  'sug-decline'(el) { const s = db.suggestions.find(x => x.id === el.dataset.id); openForm('Decline this suggestion', [{ k: 'reason', label: 'Reason (optional, helps future suggestions)', type: 'textarea', full: true }],
    async v => { await update('suggestions', s, { status: 'Declined', reason: v.reason }); return 'Declined.'; }, 'Decline'); return false; },
  'add-sug'() { const ok = db.members.filter(m => !m.blocked), nm = m => ({ v: m.id, l: m.id + ' · ' + m.name });
    const fs = ok.filter(m => m.gender === 'Female').map(nm), ms = ok.filter(m => m.gender === 'Male').map(nm);
    if (!fs.length || !ms.length) { toast('A suggestion needs one eligible woman and one eligible man on file.'); return false; }
    openForm('Propose a pair', [sel('a', 'First person', fs), sel('b', 'Second person', ms), { k: 'rationale', label: 'Why these two', type: 'textarea', req: true, full: true }],
      async v => { await create('suggestions', { date: T, a: v.a, b: v.b, byId: db.me.id, rationale: v.rationale, grounds: [], status: 'To review' }); return 'Suggestion added for review.'; }, 'Propose', 'Blacklisted members are not offered here.'); return false; },
  'edit-contact'(el) { const c = db.contacts.find(x => x.id === el.dataset.id) || {}; openForm(c.id ? 'Edit contact' : 'Add a contact', [{ k: 'role', label: 'Role', val: c.role, req: true }, { k: 'name', label: 'Name', val: c.name, req: true }, { k: 'org', label: 'Organisation', val: c.org, full: true }, contactField('contacts', c, 'phone', 'Phone (hidden on screen)'), contactField('contacts', c, 'email', 'Email (hidden on screen)', 'email'), { k: 'notes', label: 'Notes', type: 'textarea', val: c.notes, full: true }],
    async v => { const { email, phone, ...rest } = v, fields = { ...rest, ...contactChanges('contacts', c, v, ['email', 'phone']), reviewed: T };
      if (c.id) { await update('contacts', c, fields); forget('contacts', c.id); } else await create('contacts', fields); return 'Contact saved.'; }); return false; },
  'edit-incident'(el) { const i = db.incidents.find(x => x.id === el.dataset.id) || {};
    openForm(i.id ? 'Update incident ' + i.id : 'Record an incident', [{ k: 'date', label: 'Detected on', type: 'date', val: i.date || T, req: true }, sel('type', 'Type', withCurrent(L('Incident types'), i.type), i.type), { k: 'description', label: 'What happened', type: 'textarea', val: i.description, req: true, full: true }, { k: 'affected', label: 'Who or what is affected', val: i.affected, full: true }, sel('severity', 'Severity', blankFirst(L('Incident severities'), i.severity), i.severity), sel('stage', 'Stage', INCIDENT_STAGES, i.stage || 'Detect'), { k: 'actions', label: 'Actions taken', type: 'textarea', val: i.actions, full: true }, sel('lawyer', 'Lawyer notified', yesNo, i.lawyer ? 'Yes' : 'No'), { k: 'closed', label: 'Closed on', type: 'date', val: i.closed }, { k: 'outcome', label: 'Outcome', type: 'textarea', val: i.outcome, full: true }, { k: 'lessons', label: 'Lessons learned', type: 'textarea', val: i.lessons, full: true }],
      async v => { const fields = { ...v, lawyer: v.lawyer === 'Yes' }; if (fields.stage === 'Closed' && !fields.closed) fields.closed = T;
        if (i.id) { await update('incidents', i, fields); return 'Incident ' + i.id + ' updated.'; } const r = await create('incidents', fields); return 'Incident ' + r.id + ' recorded.'; }, i.id ? 'Save' : 'Record', 'Recorded here and kept for the retention period in Configuration. Follow the Incident Response Plan for who to notify.'); return false; },
  'backup-now'() { toast('Backups to Google Sheets arrive in a later stage.'); return false; },
  'team-add'() { const roles = Object.keys(db.roles).filter(r => r !== 'Founder');
    openForm('Add a person', [{ k: 'name', label: 'Full name', req: true, full: true }, { k: 'email', label: 'Sign-in email', type: 'email', req: true, full: true }, sel('role', 'Role', roles), sel('takes', 'Takes members', ['Yes', 'No'])],
      async v => { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) throw plain('Enter the email address this person signs in with.');
        if (db.team.some(t => t.email.toLowerCase() === v.email.toLowerCase())) throw plain(v.email + ' is already on the team' + (db.team.find(t => t.email.toLowerCase() === v.email.toLowerCase()).active ? '.' : ', marked inactive. Use Restore instead.'));
        await create('team', { name: v.name, email: v.email.toLowerCase(), role: v.role, takes: v.takes === 'Yes', color: TEAM_COLORS[db.team.length % TEAM_COLORS.length] });
        return v.name + ' added. Allow ' + v.email + ' in Cloudflare Access so they can sign in.'; }, 'Add', 'Each person signs in with their own account and sees only what their role allows.'); return false; },
  'team-del'(el) { const t = teamById(el.dataset.id), n = db.members.filter(m => m.mmId === t.id).length;
    if (n) { toast('Reassign ' + t.name + '’s ' + n + ' member' + (n > 1 ? 's' : '') + ' first.'); return false; }
    return save(async () => { await update('team', t, { active: false }); return t.name + ' is now inactive and can no longer sign in. Their past work keeps their name.'; }); },
  'team-restore'(el) { const t = teamById(el.dataset.id); return save(async () => { await update('team', t, { active: true }); return t.name + ' can sign in again.'; }); },
  'role-add'() { openForm('Add a role', [{ k: 'name', label: 'Role name', req: true, full: true }], async v => { if (db.roles[v.name]) throw plain('That role already exists.'); await saveRole(v.name, ['view']); return v.name + ' added. Tick what it may do.'; }, 'Add role', 'For example Events Coordinator, Bookkeeper or Licensed Matchmaker.'); return false; },
  'role-del'(el) { const r = el.dataset.r; return save(async () => { await deleteRole(r); return r + ' removed.'; }); },
  'list-del'(el) { const name = el.dataset.l, vals = L(name).filter((_, i) => i !== +el.dataset.i); state.openList = name; return save(async () => { const gone = L(name)[+el.dataset.i]; await saveList(name, vals); return 'Removed “' + gone + '” from ' + name; }); },
  'list-add'(el) { const v = $('#' + el.dataset.in).value.trim(), name = el.dataset.l; if (!v) return false; state.openList = name;
    if (L(name).includes(v)) { toast('“' + v + '” is already in ' + name); return false; }
    return save(async () => { await saveList(name, [...L(name), v]); return 'Added “' + v + '” to ' + name; }); },
  'w-up'(el) { return moveW(+el.dataset.i, -1); }, 'w-down'(el) { return moveW(+el.dataset.i, 1); },
  close() { closeDialog(); return false; }
};

function startIntro(aId, bId, rationale, sug) {
  const a = mem(aId), b = mem(bId), busy = [a, b].filter(m => db.intros.some(x => (x.a === m.id || x.b === m.id) && openIntro(x))), need = [a, b].filter(m => !cleared(m.id));
  const note = 'This opens the introduction. Nothing is sent to either person: you prepare the cards and send them yourself.' + (busy.length ? ` <b style="color:#A32626">One at a time: ${esc(busy.map(m => m.first).join(' and '))} already ${busy.length > 1 ? 'have' : 'has'} an open introduction.</b>` : '') + (need.length ? ` ${esc(need.map(m => m.first).join(' and '))} will need verification and the fee before contact details are exchanged.` : ' Both are already verified and paid.');
  const opts = mmOptions(a.mmId);
  openForm(a.first + ' and ' + b.first + ': start the introduction', [sel('mmId', 'Matchmaker', opts, a.mmId && opts.some(o => o.v === a.mmId) ? a.mmId : (opts.some(o => o.v === db.me.id) ? db.me.id : (opts[0] || {}).v), true), { k: 'rationale', label: 'Why this introduction (the start of your Matchmaker’s Perspective)', type: 'textarea', val: rationale, req: true, full: true }, { k: 'cardA', label: a.first + '’s card, Canva link (can wait)' }, { k: 'cardB', label: b.first + '’s card, Canva link (can wait)' }],
    async v => {
      let x;
      if (sug) x = (await acceptSuggestion(sug.id, { ...v, date: T })).intro;
      else x = await create('introductions', { date: T, a: aId, b: bId, from: 'Added by hand', ...v });
      state.f.int = { q: '' }; state.pg.int = 0; if (location.hash !== '#introductions') location.hash = 'introductions';
      return 'Introduction ' + x.id + ' opened. Next: prepare the two cards.';
    }, 'Start introduction', note);
}

/* ---------- dashboard panels: order and visibility saved on this device, per person ---------- */
const wKey = () => 'tcb-widgets:' + (db.me ? db.me.email : '');
export function loadWidgets() {
  let saved = null; try { saved = JSON.parse(localStorage.getItem(wKey()) || 'null'); } catch { }
  const known = Array.isArray(saved) ? saved.map(x => { const d = WIDGETS.find(w => w.id === x.id); return d ? { ...d, on: !!x.on } : null; }).filter(Boolean) : [];
  state.widgets = [...known, ...WIDGETS.filter(d => !known.some(k => k.id === d.id)).map(d => ({ ...d, on: true }))];
}
function saveW() { try { localStorage.setItem(wKey(), JSON.stringify(state.widgets.map(w => ({ id: w.id, on: w.on })))); } catch { } }
function moveW(i, d) { const j = i + d, w = state.widgets; if (j < 0 || j >= w.length) return false; [w[i], w[j]] = [w[j], w[i]]; saveW(); }

/* ---------- reveal helpers ---------- */
function forget(table, id) { const k = table + ':' + id, r = state.revealed.get(k); if (r) { clearTimeout(r.timer); state.revealed.delete(k); } }
function redrawEnquiry() { if (!state.openEnquiry || !$('#scrim').classList.contains('open')) return; const q = enq(state.openEnquiry); if (q && !$('#gen-form')) $('#dialog').innerHTML = enquiryDialog(q); }

/* ---------- dropdowns and inputs that save on change ---------- */
const memberChange = (el, field, msg) => { const m = mem(el.dataset.id); return save(async () => { await update('members', m, { [field]: el.value }); return msg(m); }); };
export const CHANGE = {
  'w-toggle'(el) { state.widgets[+el.dataset.i].on = el.checked; saveW(); },
  'enq-status'(el) { const q = enq(el.dataset.id), v = el.value; return save(async () => { await update('enquiries', q, { status: v, closed: CLOSED.includes(v) ? (q.closed || T) : '' }); return q.id + ' is now ' + v; }); },
  'm-service'(el) { return memberChange(el, 'service', m => m.name + ' moved to ' + el.value); },
  'm-status'(el) { return memberChange(el, 'status', m => m.name + ' is now ' + el.value); },
  'm-mm'(el) { return memberChange(el, 'mmId', m => m.name + ' assigned to ' + ((teamById(el.value) || {}).name || 'nobody')); },
  'ver-status'(el) { const m = mem(el.dataset.id), v = el.value; return save(async () => { await update('members', m, { verification: v, ...(v === 'Cleared' && !m.verifiedOn ? { verifiedOn: T } : {}) }); return 'Verification: ' + v; }); },
  'meet-status'(el) { const g = db.meetings.find(x => x.id === el.dataset.id), v = el.value; return save(async () => { await update('meetings', g, { status: v }); return 'Meeting marked ' + v; }); },
  perm(el) { const r = el.dataset.r, k = el.dataset.k, cur = db.roles[r] || [], next = el.checked ? [...new Set([...cur, k])] : cur.filter(p => p !== k); return save(async () => { await saveRole(r, next); return r + ' updated.'; }); },
  'team-role'(el) { const t = teamById(el.dataset.id), v = el.value; return save(async () => { await update('team', t, { role: v }); return t.name + ' is now ' + v + '.'; }); },
  'team-takes'(el) { const t = teamById(el.dataset.id), v = el.checked; return save(async () => { await update('team', t, { takes: v }); return t.name + (v ? ' takes members.' : ' no longer takes new members.'); }); },
  'cal-who'(el) { state.calWho = el.value; },
  flt(el) { F(el.dataset.v)[el.dataset.k] = el.value; state.pg[el.dataset.v] = 0; },
  cfg(el) { const g = el.dataset.g, k = el.dataset.k, v = Math.max(0, Number(el.value) || 0); return save(async () => { await saveSetting(g, k, v); return 'Saved. Every screen now uses ' + v + '.'; }); }
};

/* ---------- wiring ---------- */
export function wire() {
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'gen-form') return; e.preventDefault();
    const btn = $('#form-submit'), v = {};
    for (const f of state.formFields) v[f.k] = $('#g-' + f.k).value.trim();
    const missing = state.formFields.find(f => f.req && !v[f.k]);
    if (missing) { formError(missing.label + ' is needed.'); $('#g-' + missing.k).focus(); return; }
    btn.disabled = true; formError('');
    try { const msg = await state.formCb(v); closeDialog(); render(); if (msg) toast(msg); }
    catch (err) { btn.disabled = false; formError(failMsg(err)); }
  });
  document.addEventListener('click', e => {
    if (e.target.id === 'scrim') { closeDialog(); return; }
    const navA = e.target.closest('#nav a'); if (navA && navA.getAttribute('href') === location.hash) { state.memberId = null; render(); return; }
    const sum = e.target.closest('summary[data-list]'); if (sum) { state.openList = sum.parentElement.open ? null : sum.dataset.list; return; }
    const el = e.target.closest('[data-act]'); if (!el || !ACT[el.dataset.act] || el.disabled) return;
    const r = ACT[el.dataset.act](el, e);
    if (r instanceof Promise) return; if (r !== false) render();
  });
  document.addEventListener('change', e => { const a = e.target.dataset.act; if (!CHANGE[a]) return; const r = CHANGE[a](e.target); if (!(r instanceof Promise) && r !== false) render(); });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr.click')) e.target.click(); if (e.key === 'Escape') closeDialog(); });
  document.addEventListener('input', e => { const el = e.target; if (el.dataset.act !== 'q') return; F(el.dataset.v).q = el.value; state.pg[el.dataset.v] = 0; render(); });
  const tip = $('#tip');
  const showTip = e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) { tip.style.display = 'none'; return; } tip.textContent = t.dataset.tip; tip.style.display = 'block'; tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 10) + 'px'; };
  document.addEventListener('mousemove', showTip); document.addEventListener('click', showTip);
}
