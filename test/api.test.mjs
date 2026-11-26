// End-to-end checks against a local server: node test/api.test.mjs http://localhost:8788
const base = process.argv[2] || 'http://localhost:8788';
let pass = 0, failn = 0;
const call = async (method, path, body, as) => { const r = await fetch(base + '/api/' + path, { method, headers: { 'content-type': 'application/json', ...(as ? { 'x-dev-user': as } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json().catch(() => null) }; };
const check = (name, ok, detail = '') => { ok ? pass++ : failn++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(detail))); };

let r = await call('GET', 'bootstrap');
check('bootstrap loads for the founder', r.status === 200 && r.data.me.role === 'Founder' && r.data.lists['Cities'].length === 7 && r.data.settings['followup.due'] === 14, r);
check('incident severities list is seeded', JSON.stringify(r.data.lists['Incident severities']) === JSON.stringify(['Low', 'Medium', 'High', 'Critical']), r.data.lists['Incident severities']);

r = await call('POST', 'enquiries', { received_on: '2026-11-21', first_name: 'Test', last_name: 'Person', email: 'test.person@example.com', phone: '403-555-0199', city: 'Calgary', source: 'Website Form', form: 'Registry', gender: 'Female', age_band: '30-34' });
const enq = r.data;
check('create enquiry gets the next ID', r.status === 201 && /^E\d{4}$/.test(enq.id), r);
check('contact details come back masked', enq.email === 't•••••@•••••.com' && enq.phone === '•••-•••-0199' && !('email_enc' in enq), enq);

r = await call('PATCH', 'enquiries/' + enq.id, { status: 'Call Booked' });
check('update enquiry status', r.status === 200 && r.data.status === 'Call Booked', r);
r = await call('PATCH', 'enquiries/' + enq.id, { gender: 'Other' });
check('gender must be Female or Male', r.status === 400, r);
r = await call('PATCH', 'enquiries/' + enq.id, { nonsense: 1 });
check('unknown fields are refused', r.status === 400, r);

r = await call('POST', `enquiries/${enq.id}/convert`);
const mem = r.data.member;
check('convert enquiry to member, linked both ways', r.status === 201 && /^M\d{4}$/.test(mem.id) && r.data.enquiry.member_id === mem.id && r.data.enquiry.status === 'Proceeding', r);
check('member inherits contact details, still masked', mem.email === 't•••••@•••••.com', mem);
r = await call('POST', `enquiries/${enq.id}/convert`);
check('cannot convert twice', r.status === 409, r);

r = await call('POST', 'reveal', { table: 'members', id: mem.id });
check('founder can reveal contact details', r.status === 200 && r.data.email === 'test.person@example.com' && r.data.phone === '403-555-0199', r);
r = await call('GET', 'access_log');
check('the reveal is written to the access log', r.data[0].record === 'members ' + mem.id, r.data[0]);

r = await call('POST', 'members', { first_name: 'Second', last_name: 'Member', gender: 'Male' });
const mem2 = r.data;
r = await call('POST', 'notes', { member_id: mem.id, noted_on: '2026-11-21', type: 'Curation Insight', body: 'Test note' });
check('add a matchmaker note', r.status === 201 && r.data.author_id === 'T0001', r);
r = await call('POST', 'introductions', { curated_on: '2026-11-21', member_a: mem.id, member_b: mem2.id, rationale: 'Test', origin: 'Added by hand' });
const intro = r.data;
check('create introduction', r.status === 201 && intro.a_response === 'Pending', r);
r = await call('POST', 'introductions', { curated_on: '2026-11-21', member_a: mem.id, member_b: mem.id });
check('cannot introduce someone to themselves', r.status === 400, r);
r = await call('POST', 'introductions', { curated_on: '2026-11-21', member_a: mem.id, member_b: 'M9999' });
check('cannot link to a member who does not exist', r.status === 400, r);
r = await call('POST', 'payments', { member_id: mem.id, type: 'Verification fee', amount_cents: 15000, status: 'Received', received_on: '2026-11-21' });
check('record a payment', r.status === 201, r);

// the agent: can add and update, cannot reveal, delete, read notes or change configuration
r = await call('POST', 'enquiries', { received_on: '2026-11-21', first_name: 'Agent', last_name: 'Logged', source: 'Website Form' }, 'claude-agent');
check('agent can log an enquiry', r.status === 201 && r.data.created_by === 'Claude agent', r);
const agentEnq = r.data.id;
r = await call('POST', 'reveal', { table: 'members', id: mem.id }, 'claude-agent');
check('agent cannot reveal contact details', r.status === 403, r);
r = await call('DELETE', 'enquiries/' + agentEnq, null, 'claude-agent');
check('agent cannot delete', r.status === 403, r);
r = await call('GET', 'notes', null, 'claude-agent');
check('agent cannot read matchmaker notes', r.status === 403, r);
r = await call('PUT', 'settings', { 'followup.due': 1 }, 'claude-agent');
check('agent cannot change configuration', r.status === 403, r);
r = await call('GET', 'bootstrap', null, 'stranger@example.com');
check('someone not on the team is refused', r.status === 403, r);

// configuration
r = await call('PUT', 'settings', { 'followup.due': 10 });
r = await call('GET', 'bootstrap');
check('settings change is saved', r.data.settings['followup.due'] === 10, r.data.settings);
await call('PUT', 'settings', { 'followup.due': 14 });
r = await call('PUT', 'lists/Cities', { values: [...r.data.lists['Cities'], 'Winnipeg'] });
check('add a city to a dropdown list', r.status === 200 && r.data.values.includes('Winnipeg'), r);
r = await call('PUT', 'roles/Events%20Coordinator', { permissions: ['view'] });
check('add a new role', r.status === 200, r);
r = await call('POST', 'team', { name: 'New Matchmaker', email: 'mm@example.com', role: 'Matchmaker', takes_members: true });
check('add a team member', r.status === 201 && /^T\d{4}$/.test(r.data.id) && r.data.takes_members === 1, r);
const mm = r.data;
r = await call('POST', 'team', { name: 'Same Email', email: 'mm@example.com', role: 'Matchmaker' });
check('a sign-in email already on the team is refused in plain words', r.status === 400 && r.data.error === 'That email is already used by another person on the team.', r);
r = await call('DELETE', 'roles/Matchmaker');
check('cannot remove a role someone holds', r.status === 409, r);
r = await call('PUT', 'roles/Founder', { permissions: [] });
check('Founder role is protected', r.status === 400, r);

// blacklist rule: never placed in a new introduction or suggestion; earlier introductions can still be closed
r = await call('POST', 'members', { first_name: 'Barred', last_name: 'Example', gender: 'Female' }); const barred = r.data;
r = await call('POST', 'members', { first_name: 'Third', last_name: 'Example', gender: 'Male' }); const mem3 = r.data;
const intro2 = (await call('POST', 'introductions', { curated_on: '2026-11-21', member_a: barred.id, member_b: mem3.id, origin: 'Added by hand' })).data;
const sugBarred = (await call('POST', 'suggestions', { proposed_on: '2026-11-21', member_a: barred.id, member_b: mem2.id, rationale: 'Test' })).data;
await call('PATCH', 'members/' + barred.id, { blacklisted: true, blacklist_reason: 'Test reason', blacklisted_on: '2026-11-21' });
r = await call('POST', 'introductions', { curated_on: '2026-11-21', member_a: barred.id, member_b: mem2.id });
check('a blacklisted member cannot be placed in a new introduction', r.status === 400 && /blacklisted/.test(r.data.error), r);
r = await call('POST', 'suggestions', { proposed_on: '2026-11-21', member_a: mem3.id, member_b: barred.id, rationale: 'Test' });
check('a blacklisted member cannot be placed in a new suggestion', r.status === 400 && /blacklisted/.test(r.data.error), r);
r = await call('PATCH', 'introductions/' + intro.id, { member_b: barred.id });
check('a blacklisted member cannot be swapped into an existing introduction', r.status === 400, r);
r = await call('PATCH', 'introductions/' + intro2.id, { outcome: 'Withdrawn', closed_on: '2026-11-22' });
check('an introduction from before the blacklisting can still be updated and closed', r.status === 200 && r.data.outcome === 'Withdrawn', r);
r = await call('POST', `suggestions/${sugBarred.id}/accept`, { rationale: 'Test' });
check('a suggestion that now includes a blacklisted member cannot be accepted', r.status === 400, r);

// accepting a suggestion opens an introduction in one step, using the accept form
const sug = (await call('POST', 'suggestions', { proposed_on: '2026-11-21', member_a: mem.id, member_b: mem3.id, rationale: 'Proposed reason', grounds: [['Family-centred', 'strong']] })).data;
check('propose a suggestion', /^R\d{4}$/.test(sug.id) && sug.status === 'To review' && JSON.parse(sug.grounds)[0][1] === 'strong', sug);
r = await call('POST', `suggestions/${sug.id}/accept`, { rationale: 'x' }, 'claude-agent');
check('agent cannot accept a suggestion', r.status === 403, r);
r = await call('POST', `suggestions/${sug.id}/accept`, { matchmaker_id: 'T0001', rationale: 'Accepted reason', card_a_url: 'https://www.canva.com/design/example-a', card_b_url: '', curated_on: '2026-11-22' });
const acc = r.data || {}, ai = acc.introduction || {};
check('accepting a suggestion opens an introduction from the form', r.status === 201 && ai.member_a === mem.id && ai.member_b === mem3.id && ai.rationale === 'Accepted reason' && ai.origin === 'From suggestion ' + sug.id && ai.card_a_url === 'https://www.canva.com/design/example-a' && ai.card_b_url === null && ai.matchmaker_id === 'T0001' && ai.curated_on === '2026-11-22' && ai.a_response === 'Pending' && ai.b_response === 'Pending', r);
check('the suggestion is marked accepted and linked to the introduction', acc.suggestion && acc.suggestion.status === 'Accepted' && acc.suggestion.introduction_id === ai.id, acc);
r = await call('POST', `suggestions/${sug.id}/accept`, { rationale: 'Again' });
check('a suggestion cannot be accepted twice', r.status === 409, r);

// team: inactive instead of deleted
const assigned = (await call('POST', 'members', { first_name: 'Assigned', last_name: 'Example', gender: 'Female', matchmaker_id: mm.id })).data;
r = await call('PATCH', 'team/' + mm.id, { active: false });
check('a person with members assigned cannot be made inactive', r.status === 409 && /Reassign/.test(r.data.error), r);
await call('PATCH', 'members/' + assigned.id, { matchmaker_id: 'T0001' });
r = await call('PATCH', 'team/' + mm.id, { active: false });
check('once their members are reassigned, a person can be made inactive', r.status === 200 && r.data.active === 0, r);
r = await call('GET', 'bootstrap', null, 'mm@example.com');
check('an inactive person cannot sign in', r.status === 403, r);
r = await call('PATCH', 'team/T0001', { active: false });
check('the Founder cannot be made inactive', r.status === 400, r);
r = await call('DELETE', 'team/T0001');
check('the Founder cannot be removed', r.status === 400, r);

// incidents register
r = await call('POST', 'incidents', { detected_on: '2026-11-21', type: 'B - Member Complaint', description: 'Invented test complaint', stage: 'Detect', lawyer_notified: false });
check('record an incident', r.status === 201 && /^A\d{4}$/.test(r.data.id) && r.data.lawyer_notified === 0, r);
r = await call('POST', 'incidents', { detected_on: '2026-11-21', type: 'Other' }, 'claude-agent');
check('agent cannot record an incident', r.status === 403, r);

// logs
r = await call('PATCH', 'audit_log/1', { action: 'x' });
check('audit log cannot be edited', r.status === 405, r);
r = await call('GET', 'audit_log');
check('audit log recorded the work', r.data.length >= 10 && r.data.some(x => x.table_name === 'members' && x.action === 'create'), r.data.length);

// deleting a member removes everything attached (privacy erasure)
r = await call('DELETE', 'members/' + mem.id);
const notes = (await call('GET', 'notes')).data, intros = (await call('GET', 'introductions')).data, e2 = (await call('GET', 'enquiries/' + enq.id)).data;
check('deleting a member erases their notes and introductions, and unlinks the enquiry', r.status === 200 && !notes.some(n => n.member_id === mem.id) && !intros.some(i => i.id === intro.id) && e2.member_id === null, { notes, e2 });

console.log(`\n${pass} passed, ${failn} failed`); process.exit(failn ? 1 : 0);
