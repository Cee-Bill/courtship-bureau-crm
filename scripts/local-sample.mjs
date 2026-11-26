// Fills a LOCAL development database with invented people, through the API, for checking the screens.
// Never run against the live CRM; it refuses any address that is not this computer.
//   npm run db:reset && npm run dev   (then, in another terminal)   node scripts/local-sample.mjs
const base = process.argv[2] || 'http://localhost:8788';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) { console.error('Refusing: sample data is for a local database only.'); process.exit(1); }
const call = async (method, path, body) => { const r = await fetch(base + '/api/' + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const d = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(d)}`); return d; };
const day = n => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

const mm = await call('POST', 'team', { name: 'Sample Matchmaker', email: 'sample.matchmaker@example.com', role: 'Matchmaker', takes_members: true, color: 'var(--s3)' });
const people = [['Amara', 'Okafor', 'Female', 'Calgary', '30-34'], ['Daniel', 'Bennett', 'Male', 'Calgary', '35-39'], ['Leah', 'Mensah', 'Female', 'Edmonton', '30-34'], ['Kwame', 'Fraser', 'Male', 'Lagos', '35-39'],
  ['Priya', 'Clarke', 'Female', 'Toronto', '25-29'], ['Marcus', 'Sinclair', 'Male', 'Vancouver', '40-44'], ['Ngozi', 'Boateng', 'Female', 'Lagos', '35-39'], ['Thomas', 'MacLeod', 'Male', 'Accra', '30-34']];
const members = [];
for (const [i, [first, last, gender, city, age]] of people.entries()) {
  const q = await call('POST', 'enquiries', { received_on: day(90 - i * 6), first_name: first, last_name: last, email: `${first}.${last}@example.com`.toLowerCase(), phone: '403-555-01' + String(10 + i), city, source: i % 3 ? 'Website Form' : 'Instagram', form: i === 1 ? 'Private Search' : 'Registry', gender, age_band: age, notes: 'Invented sample person for local checks.' });
  const { member } = await call('POST', `enquiries/${q.id}/convert`);
  await call('PATCH', 'members/' + member.id, { status: i < 6 ? 'Active' : 'In Onboarding', profession: ['Physician', 'Civil engineer', 'Teacher', 'Accountant', 'Architect', 'Nurse', 'Lawyer', 'Pharmacist'][i], matchmaker_id: i % 4 === 3 ? mm.id : 'T0001', verification_status: i < 4 ? 'Cleared' : 'Not Started', verified_on: i < 4 ? day(60) : null, triton_ref: i < 4 ? 'TRN-SAMPLE-' + i : null, notes: 'Values a calm, family-centred home.' });
  await call('POST', 'communications', { member_id: member.id, occurred_on: day([2, 9, 16, 21, 26, 4, 30, 1][i]), direction: 'Outbound', channel: 'Email', subject: 'Biweekly touchpoint', summary: 'Short note to say the search is active.' });
  if (i < 4) await call('POST', 'payments', { member_id: member.id, type: 'Verification fee', amount_cents: 15000, status: 'Received', received_on: day(58) });
  members.push(member);
}
await call('POST', 'payments', { member_id: members[4].id, type: 'Verification fee', amount_cents: 15000, status: 'Due' });
await call('POST', 'notes', { member_id: members[0].id, noted_on: day(3), type: 'Curation Insight', body: 'Wants a partner who shows up consistently rather than grandly.' });
await call('POST', 'meetings', { member_id: members[0].id, matchmaker_id: 'T0001', meeting_on: day(0), meeting_time: '10:00', type: 'Follow-up conversation', via: 'Google Meet', status: 'Scheduled', source: 'Logged in CRM' });
await call('POST', 'meetings', { member_id: members[3].id, matchmaker_id: mm.id, meeting_on: day(-2), meeting_time: '14:00', type: 'Debrief', via: 'Phone', status: 'Scheduled' });
await call('POST', 'meetings', { member_id: members[5].id, matchmaker_id: 'T0001', meeting_on: day(5), meeting_time: '13:00', type: 'Intake conversation', via: 'Phone', status: 'No-show' });
const x1 = await call('POST', 'introductions', { curated_on: day(34), member_a: members[0].id, member_b: members[1].id, matchmaker_id: 'T0001', rationale: 'Both describe faith as quiet and lived.', origin: 'Added by hand', a_response: 'Yes', b_response: 'Yes', matched_on: day(27), contact_on: day(25), first_meeting_on: day(13), a_debrief: 'A - Yes more please', b_debrief: 'A - Yes more please', a_said: 'Easy from the first minute.', b_said: 'I would like to see her again.', outcome: 'Continuing' });
await call('POST', 'introductions', { curated_on: day(6), member_a: members[2].id, member_b: members[3].id, matchmaker_id: 'T0001', rationale: 'Similar pace of life.', origin: 'Added by hand', a_response: 'Yes' });
await call('POST', 'suggestions', { proposed_on: day(1), member_a: members[4].id, member_b: members[5].id, proposed_by: 'T0002', rationale: 'Both intake forms describe wanting a quiet home.', grounds: [['Family-centred', 'strong'], ['Similar career stage', 'shared'], ['Different cities', 'explore']] });
await call('POST', 'suggestions', { proposed_on: day(2), member_a: members[6].id, member_b: members[7].id, proposed_by: 'T0001', rationale: 'Same dry humour, same patience.' });
await call('PATCH', 'members/' + members[7].id, { blacklisted: true, blacklist_reason: 'Invented reason for a local check.', blacklisted_on: day(5) });
const closed = await call('POST', 'enquiries', { received_on: day(140), first_name: 'Hannah', last_name: 'Tremblay', city: 'Calgary', source: 'Facebook', form: 'Registry', gender: 'Female', age_band: '40-44', status: 'Closed', closed_on: day(100) });
await call('POST', 'enquiries', { received_on: day(5), first_name: 'Sophie', last_name: 'Hughes', email: 'sophie.hughes@example.com', city: 'Vancouver', source: 'Website Form', form: 'Registry', gender: 'Female', age_band: '30-34' });
await call('POST', 'contacts', { role: 'Verification provider', name: 'Account manager', organisation: 'Triton Canada', phone: '403-555-0142', email: 'accounts@example.com', notes: 'Reports stay with Triton.' });
console.log('Local sample data added:', members.length, 'members,', x1.id, 'and more. Closed enquiry', closed.id);
