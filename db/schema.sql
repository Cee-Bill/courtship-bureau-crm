-- The Courtship Bureau CRM — relational schema (Cloudflare D1 / SQLite)
-- Conventions: one table per kind of record; every link is an ID (foreign key);
-- dates are YYYY-MM-DD text; contact details are stored encrypted in *_enc columns;
-- dropdown values live in `lists`, tunable numbers in `settings`, so nothing is hard-coded.
PRAGMA foreign_keys = ON;

-- ---------- people who use the CRM ----------
CREATE TABLE roles (
  name         TEXT PRIMARY KEY,
  permissions  TEXT NOT NULL DEFAULT '[]'           -- JSON array of permission keys
);
CREATE TABLE team (
  id            TEXT PRIMARY KEY,                    -- T0001
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,                -- sign-in identity (or service-token name for the agent)
  role          TEXT NOT NULL REFERENCES roles(name) ON UPDATE CASCADE,
  takes_members INTEGER NOT NULL DEFAULT 0,
  color         TEXT NOT NULL DEFAULT 'var(--s1)',
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- configuration ----------
CREATE TABLE settings (
  key    TEXT PRIMARY KEY,                           -- e.g. retention.afterPurposeMonths
  value  TEXT NOT NULL                               -- JSON value
);
CREATE TABLE lists (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  list_name TEXT NOT NULL,                           -- e.g. 'Cities'
  value     TEXT NOT NULL,
  position  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (list_name, value)
);
CREATE TABLE counters (prefix TEXT PRIMARY KEY, last INTEGER NOT NULL);

-- ---------- members and enquiries ----------
CREATE TABLE members (
  id                  TEXT PRIMARY KEY,              -- M0001, never reused
  first_name          TEXT NOT NULL,
  last_name           TEXT NOT NULL,
  preferred_name      TEXT,
  gender              TEXT CHECK (gender IN ('Female','Male')),
  age_band            TEXT,
  date_of_birth       TEXT,
  city                TEXT,
  province            TEXT,
  country             TEXT,
  email_enc           TEXT,
  phone_enc           TEXT,
  preferred_contact   TEXT,
  profession          TEXT,
  service             TEXT NOT NULL DEFAULT 'Registry',
  status              TEXT NOT NULL DEFAULT 'In Onboarding',
  start_on            TEXT,
  end_on              TEXT,
  verification_status TEXT NOT NULL DEFAULT 'Not Started',
  verified_on         TEXT,
  triton_ref          TEXT,                          -- reference only; the report stays with Triton
  matchmaker_id       TEXT REFERENCES team(id),
  source              TEXT,
  notes               TEXT,
  blacklisted         INTEGER NOT NULL DEFAULT 0,
  blacklist_reason    TEXT,
  blacklisted_on      TEXT,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_members_status ON members(status);
CREATE INDEX idx_members_matchmaker ON members(matchmaker_id);

CREATE TABLE enquiries (
  id            TEXT PRIMARY KEY,                    -- E0001
  received_on   TEXT NOT NULL,
  first_name    TEXT NOT NULL,
  last_name     TEXT,
  email_enc     TEXT,
  phone_enc     TEXT,
  city          TEXT,
  source        TEXT,
  form          TEXT,                                -- Registry / Private Search / Introductions Evening
  notes         TEXT,
  status        TEXT NOT NULL DEFAULT 'New',
  gender        TEXT CHECK (gender IN ('Female','Male')),
  age_band      TEXT,
  first_call_on TEXT,
  outcome       TEXT,
  closed_on     TEXT,
  member_id     TEXT REFERENCES members(id) ON DELETE SET NULL,
  created_by    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_enquiries_status ON enquiries(status);
CREATE INDEX idx_enquiries_member ON enquiries(member_id);

-- ---------- everything that hangs off a member ----------
CREATE TABLE intakes (
  id               TEXT PRIMARY KEY,                 -- I0001
  member_id        TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  submitted_on     TEXT,
  status           TEXT NOT NULL DEFAULT 'Received',
  about_you        TEXT, life_built TEXT, values_faith_culture TEXT, relationships TEXT,
  children         TEXT, practical TEXT, hoping_to_meet TEXT, final TEXT,
  matchmaker_notes TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE notes (
  id         TEXT PRIMARY KEY,                       -- N0001
  member_id  TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  noted_on   TEXT NOT NULL,
  type       TEXT NOT NULL,
  body       TEXT NOT NULL,
  author_id  TEXT REFERENCES team(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE communications (
  id           TEXT PRIMARY KEY,                     -- C0001
  member_id    TEXT REFERENCES members(id) ON DELETE CASCADE,
  enquiry_id   TEXT REFERENCES enquiries(id) ON DELETE CASCADE,
  occurred_on  TEXT NOT NULL,
  direction    TEXT NOT NULL,
  channel      TEXT NOT NULL,
  subject      TEXT,
  summary      TEXT,
  follow_up    INTEGER NOT NULL DEFAULT 0,
  follow_up_on TEXT,
  author_id    TEXT REFERENCES team(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (member_id IS NOT NULL OR enquiry_id IS NOT NULL)
);
CREATE INDEX idx_comms_member ON communications(member_id, occurred_on);
CREATE TABLE meetings (
  id              TEXT PRIMARY KEY,                  -- G0001
  member_id       TEXT REFERENCES members(id) ON DELETE CASCADE,
  enquiry_id      TEXT REFERENCES enquiries(id) ON DELETE CASCADE,
  matchmaker_id   TEXT REFERENCES team(id),
  meeting_on      TEXT NOT NULL,
  meeting_time    TEXT,
  type            TEXT,
  via             TEXT,                              -- Google Meet / Phone / In person
  status          TEXT NOT NULL DEFAULT 'Scheduled', -- Held / No-show / Rescheduled / Cancelled
  source          TEXT NOT NULL DEFAULT 'Logged in CRM', -- or 'Google Calendar'
  google_event_id TEXT UNIQUE,                       -- set by the calendar sync; prevents duplicates
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_meetings_day ON meetings(meeting_on);
CREATE TABLE payments (
  id           TEXT PRIMARY KEY,                     -- P0001
  member_id    TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  type         TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'Due',          -- Received / Due / Refunded
  received_on  TEXT,
  note         TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE sensitive_index (                       -- pointers only; never the documents
  id          TEXT PRIMARY KEY,                      -- S0001
  member_id   TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  doc_type    TEXT NOT NULL,
  location    TEXT NOT NULL,
  received_on TEXT,
  destroy_on  TEXT,
  note        TEXT
);

-- ---------- curation ----------
CREATE TABLE introductions (
  id               TEXT PRIMARY KEY,                 -- X0001
  curated_on       TEXT NOT NULL,
  member_a         TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  member_b         TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  matchmaker_id    TEXT REFERENCES team(id),
  rationale        TEXT,
  origin           TEXT,                             -- 'From suggestion R0001' / 'Added by hand'
  card_a_url       TEXT,
  card_b_url       TEXT,
  a_response       TEXT NOT NULL DEFAULT 'Pending',
  b_response       TEXT NOT NULL DEFAULT 'Pending',
  matched_on       TEXT,
  contact_on       TEXT,
  first_meeting_on TEXT,
  a_debrief        TEXT, b_debrief TEXT,
  a_said           TEXT, b_said TEXT,
  outcome          TEXT,
  closed_on        TEXT,
  lessons          TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (member_a <> member_b)
);
CREATE TABLE suggestions (
  id              TEXT PRIMARY KEY,                  -- R0001
  proposed_on     TEXT NOT NULL,
  member_a        TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  member_b        TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  proposed_by     TEXT REFERENCES team(id),
  rationale       TEXT,
  grounds         TEXT NOT NULL DEFAULT '[]',        -- JSON: [[label, 'strong'|'shared'|'explore'], ...]
  status          TEXT NOT NULL DEFAULT 'To review', -- Accepted / Declined
  decline_reason  TEXT,
  introduction_id TEXT REFERENCES introductions(id) ON DELETE SET NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- bureau records ----------
CREATE TABLE contacts (
  id TEXT PRIMARY KEY,                               -- K0001
  role TEXT NOT NULL, name TEXT, organisation TEXT,
  phone_enc TEXT, email_enc TEXT, notes TEXT, reviewed_on TEXT
);
CREATE TABLE incidents (
  id TEXT PRIMARY KEY,                               -- A0001
  detected_on TEXT NOT NULL, type TEXT NOT NULL, description TEXT, affected TEXT,
  severity TEXT, stage TEXT NOT NULL DEFAULT 'Detect', actions_taken TEXT,
  lawyer_notified INTEGER NOT NULL DEFAULT 0, outcome TEXT, closed_on TEXT, lessons TEXT
);
CREATE TABLE automation_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_at TEXT NOT NULL DEFAULT (datetime('now')), form_type TEXT, name TEXT,
  action TEXT, reply_sent TEXT, written_by TEXT, note TEXT
);
CREATE TABLE backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_at TEXT NOT NULL DEFAULT (datetime('now')), type TEXT NOT NULL, result TEXT NOT NULL,
  rows_written INTEGER NOT NULL DEFAULT 0, note TEXT
);
CREATE TABLE access_log (                            -- every reveal of hidden contact details
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')), user_email TEXT NOT NULL, action TEXT NOT NULL, record TEXT NOT NULL
);
CREATE TABLE audit_log (                             -- every create, change and delete: who, what, when
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')), user_email TEXT NOT NULL,
  table_name TEXT NOT NULL, record_id TEXT NOT NULL, action TEXT NOT NULL, fields TEXT
);
CREATE INDEX idx_audit_record ON audit_log(table_name, record_id);
