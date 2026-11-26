// Derived values: every summary is worked out from the records each time a screen draws. None is stored.
import { db } from './api.js';
import { T, fmt, daysSince } from './util.js';

/* ---------- lookups ---------- */
export const can = perm => !!(db.me && db.me.permissions.includes(perm));
export const mem = id => db.members.find(m => m.id === id);
export const enq = id => db.enquiries.find(e => e.id === id);
export const nameOf = id => (mem(id) || {}).name || id || '—';
export const firstOf = id => (mem(id) || {}).first || id || '—';
export const teamById = id => db.team.find(t => t.id === id);
export const teamName = id => (teamById(id) || {}).name || (id ? id : '—');
export const teamColor = id => (teamById(id) || {}).color || 'var(--s0)';
/** People who can be assigned members: active, and marked as taking members. */
export const matchmakers = () => db.team.filter(t => t.takes && t.active);
/** Options for a matchmaker select, keeping the current person even if they no longer take members. */
export const mmOptions = current => { const list = matchmakers(); const cur = teamById(current); if (cur && !list.includes(cur)) list.push(cur); return list.map(t => ({ v: t.id, l: t.name })); };
export const memberMm = m => m ? m.mmId : '';
/** A meeting's matchmaker is the one on the meeting, else the member's. */
export const meetMm = g => g.mmId || memberMm(mem(g.memberId)) || '';
/** Name of the person a meeting or communication is about: a member, or an enquiry before they joined. */
export const subjectName = r => r.memberId ? nameOf(r.memberId) : r.enquiryId ? ((enq(r.enquiryId) || {}).name || r.enquiryId) : '—';

export const CLOSED = ['Declined', 'Lost Contact', 'Closed'];
export const STATUS_COLOR = { 'New': 'var(--s1)', 'Acknowledged': 'var(--s3)', 'Call Booked': 'var(--s4)', 'Call Completed': 'var(--s7)', 'Intake Sent': 'var(--s5)', 'Proceeding': 'var(--s6)',
  'In Onboarding': 'var(--s4)', 'Active': 'var(--s6)', 'Paused': 'var(--s7)', 'Enquiry': 'var(--s1)', 'Terminated': 'var(--s8)',
  'Cleared': 'var(--s6)', 'In Progress': 'var(--s4)', 'Not Started': 'var(--s0)', 'Flagged': 'var(--s8)', 'Failed': 'var(--s8)',
  'Received': 'var(--s6)', 'Due': 'var(--s4)', 'Overdue': 'var(--s8)', 'Success': 'var(--s6)', 'Refunded': 'var(--s0)',
  'Scheduled': 'var(--s1)', 'Held': 'var(--s6)', 'No-show': 'var(--s8)', 'Rescheduled': 'var(--s4)',
  'To review': 'var(--s4)', 'Not proceeding': 'var(--s8)', 'Google Calendar': 'var(--s1)', 'Logged in CRM': 'var(--s7)', 'Accepted': 'var(--s6)', 'Continuing': 'var(--s6)',
  'Registry': 'var(--s1)', 'Private Search': 'var(--s7)', 'Introductions Evening guest': 'var(--s3)',
  'Detect': 'var(--s8)', 'Contain': 'var(--s2)', 'Assess': 'var(--s4)', 'Notify': 'var(--s5)', 'Remediate': 'var(--s7)', 'Review': 'var(--s1)', 'Closed': 'var(--s0)' };
export const colorOf = s => STATUS_COLOR[s] || 'var(--s0)';

/* ---------- follow-up promise ---------- */
export const lastComm = id => db.comms.filter(c => c.memberId === id).map(c => c.date).sort().pop();
export function followState(m) {
  if (!m || m.blocked || !['In Onboarding', 'Active'].includes(m.status)) return null;
  const since = lastComm(m.id) || m.start; if (!since) return null;
  const d = daysSince(since), f = db.settings.followup || {};
  return { days: d, level: d >= f.critical ? 'critical' : d >= f.high ? 'serious' : d >= f.due ? 'warning' : 'good' };
}

/* ---------- retention ---------- */
export function retentionDue() {
  const lim = ((db.settings.retention || {}).afterPurposeMonths || 0) * 30.4;
  return db.enquiries.filter(e => e.closed && !e.memberId).map(e => ({ id: e.id, what: e.id + ' · ' + e.name, why: 'Enquiry closed ' + fmt(e.closed), left: Math.round(lim - daysSince(e.closed)) })).sort((a, b) => a.left - b.left);
}

/* ---------- introductions ---------- */
export const isMatch = x => x.aResp === 'Yes' && x.bResp === 'Yes';
export const feePaid = id => db.payments.some(p => p.memberId === id && p.what === 'Verification fee' && p.status === 'Received');
export const cleared = id => (mem(id) || {}).verification === 'Cleared' && feePaid(id);
export const openIntro = x => !(x.aResp === 'No' || x.bResp === 'No') && (!x.outcome || x.outcome === 'Continuing');
export const debText = d => d ? d.replace(/^[A-D] - /, '').replace('Yes more please', 'Yes, more please').replace('Curious not certain', 'Curious, not certain').replace('Warm not romantic', 'Warm, not romantic') : 'Awaiting debrief';
const blankMember = id => ({ id, first: id, verification: 'Not Started' });

export function journey(x) {
  const a = mem(x.a) || blankMember(x.a), b = mem(x.b) || blankMember(x.b), both = isMatch(x), no = x.aResp === 'No' || x.bResp === 'No';
  const deb = (x.aDebrief ? 1 : 0) + (x.bDebrief ? 1 : 0), met = !!x.meetDate && x.meetDate <= T, cards = (x.cardA ? 1 : 0) + (x.cardB ? 1 : 0), clr = (cleared(x.a) ? 1 : 0) + (cleared(x.b) ? 1 : 0);
  const s = [
    { l: 'Curated', d: fmt(x.date), done: true },
    { l: 'Cards ready', d: cards + ' of 2 linked', done: cards === 2 },
    { l: a.first + '’s answer', d: x.aResp, done: x.aResp !== 'Pending', bad: x.aResp === 'No' },
    { l: b.first + '’s answer', d: x.bResp, done: x.bResp !== 'Pending', bad: x.bResp === 'No' },
    { l: 'Match made', d: both ? (x.matchDate ? fmt(x.matchDate) : 'Both said yes') : 'When both say yes', done: both, match: true },
    { l: 'Verified and paid', d: clr + ' of 2 cleared', done: clr === 2 },
    { l: 'Contact exchanged', d: x.contactDate ? fmt(x.contactDate) : '', done: !!x.contactDate },
    { l: 'First meeting', d: x.meetDate ? (met ? 'Met ' + fmt(x.meetDate) : 'Planned ' + fmt(x.meetDate)) : '', done: met },
    { l: 'Debriefs', d: deb + ' of 2 received', done: deb === 2 },
    { l: 'Outcome', d: x.outcome || '', done: !!x.outcome }
  ];
  let now = s.findIndex(t => !t.done); if (no) now = -1;
  s.forEach((t, i) => { t.now = i === now; t.off = no && !t.done && !t.bad && i > 0; });
  const miss = []; [a, b].forEach(m => { if (m.verification !== 'Cleared') miss.push(m.first + '’s verification is ' + String(m.verification).toLowerCase()); if (!feePaid(m.id)) miss.push(m.first + '’s verification fee is not yet received'); });
  const lab = { 1: 'Preparing the cards', 2: 'Awaiting ' + a.first, 3: 'Awaiting ' + b.first, 5: 'Match made · awaiting verification and fee', 6: 'Match made · contact to exchange', 7: x.meetDate ? 'First meeting planned' : 'Awaiting first meeting', 8: 'Awaiting debriefs', 9: 'Awaiting outcome' };
  const nxt = { 1: 'Prepare the two Personal Introduction cards in Canva and link them here.', 2: 'Send ' + b.first + '’s card to ' + a.first + ' and record ' + a.first + '’s answer.', 3: 'Send ' + a.first + '’s card to ' + b.first + ' and record ' + b.first + '’s answer.', 5: 'Before contact details are exchanged: ' + miss.join('; ') + '.', 6: 'Exchange contact details and record the date.', 7: x.meetDate ? 'First meeting is planned for ' + fmt(x.meetDate) + '. Book the two debrief calls for the days after.' : 'Ask when they plan to meet and record the date.', 8: 'Hold the debriefs and record what each person said.', 9: 'Record the outcome.' };
  const status = no ? 'Not proceeding' : x.outcome ? x.outcome : lab[now] || 'In progress';
  return { s, status, both, no, met, next: (no || x.outcome) ? '' : (nxt[now] || '') };
}
