// Generates db/seed.sql: the starting configuration. Everything here is editable later in the CRM.
import { writeFileSync } from 'node:fs';
const q = v => "'" + String(v).replace(/'/g, "''") + "'";
const PERMS = ['view','edit','notes','reveal','intro','pay','backup','config','del'];
const roles = { Founder: PERMS, Matchmaker: ['view','edit','notes','reveal','intro'], Administrator: ['view','edit','pay','backup'], Assistant: ['view','edit'] };
const settings = {
  'retention.afterPurposeMonths': 3, 'retention.dormancyMonths': 24, 'retention.incidentYears': 7,
  'followup.due': 14, 'followup.high': 19, 'followup.critical': 24, 'followup.staleNewDays': 3, 'followup.silentProspectMax': 1,
  'fees.verification': 150, 'fees.privateSearch': 1299, 'fees.termMonths': 6, 'fees.minIntros': 2,
  'display.rows': 6, 'display.tableRows': 12, 'privacy.revealMinutes': 10, 'backup.hour': 2, 'backup.keepDays': 30, 'sync.minutes': 15
};
const lists = {
  'Enquiry statuses': ['New','Acknowledged','Call Booked','Call Completed','Intake Sent','Proceeding','Declined','Lost Contact','Closed'],
  'Enquiry sources': ['Website Form','Direct Email','Phone','Instagram','TikTok','LinkedIn','Facebook','YouTube','Referral - Friend','Referral - Family','Referral - Other','Other'],
  'Member statuses': ['Enquiry','In Onboarding','Active','Paused','Dormant','Ended','Terminated'],
  'Services': ['Registry','Private Search','Introductions Evening guest'],
  'Cities': ['Calgary','Edmonton','Vancouver','Toronto','Lagos','Abuja','Accra'],
  'Age bands': ['25-29','30-34','35-39','40-44','45-49','50+'],
  'Contact channels': ['Email','Phone','Video Call','In Person','Text','Other'],
  'Meeting types': ['Discovery call','Intake conversation','Follow-up conversation','Debrief','Introductions Evening interview'],
  'Meeting statuses': ['Scheduled','Held','No-show','Rescheduled','Cancelled'],
  'Call methods outside Google': ['Phone','In person','Other video call'],
  'Note types': ['Curation Insight','Member Update','Preference Change','Flag','Watch-Point','Conversation Summary','Other'],
  'Verification statuses': ['Not Started','In Progress','Cleared','Flagged','Failed'],
  'Debrief options': ['A - Yes more please','B - Curious not certain','C - Warm not romantic','D - No','Did Not Respond'],
  'Payment types': ['Verification fee','Private Search · instalment 1 of 3','Private Search · instalment 2 of 3','Private Search · instalment 3 of 3','Introductions Evening ticket','Other'],
  'Introduction outcomes': ['Continuing','Closed - Mutual No','Closed - Mixed','Closed - Unresponsive','Withdrawn'],
  'Sensitive document types': ['ID Document','Signed Service Agreement','Signed Consent Form','Signed Code of Conduct','Financial Record','Other Sensitive'],
  'Incident types': ['A - Data/Security Breach','B - Member Complaint','C - Misconduct Allegation','D - Safety Concern','Other'],
  'Incident severities': ['Low','Medium','High','Critical']
};
let sql = '-- Starting configuration. Safe to run once on an empty database.\n';
for (const [n, p] of Object.entries(roles)) sql += `INSERT INTO roles(name, permissions) VALUES (${q(n)}, ${q(JSON.stringify(p))});\n`;
sql += `INSERT INTO team(id, name, email, role, takes_members, color) VALUES ('T0001','Cybill Jardi','founder@courtshipbureau.ca','Founder',1,'var(--s1)');\n`;
sql += `INSERT INTO team(id, name, email, role, takes_members, color) VALUES ('T0002','Claude agent','claude-agent','Assistant',0,'var(--s7)');\n`;
sql += `INSERT INTO counters(prefix, last) VALUES ('T', 2);\n`;
for (const [k, v] of Object.entries(settings)) sql += `INSERT INTO settings(key, value) VALUES (${q(k)}, ${q(JSON.stringify(v))});\n`;
for (const [n, vals] of Object.entries(lists)) vals.forEach((v, i) => sql += `INSERT INTO lists(list_name, value, position) VALUES (${q(n)}, ${q(v)}, ${i});\n`);
writeFileSync(new URL('../db/seed.sql', import.meta.url), sql);
console.log('seed.sql written:', sql.split('\n').length - 1, 'statements');
