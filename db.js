'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword, personCode } = require('./auth.js');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'app.db');

let db = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  person_id INTEGER,
  display_name TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT,
  group_name TEXT,
  code TEXT UNIQUE NOT NULL,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  kind TEXT,
  meeting_date TEXT NOT NULL,
  meeting_time TEXT,
  location TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meeting_people (
  meeting_id INTEGER NOT NULL,
  person_id INTEGER NOT NULL,
  PRIMARY KEY (meeting_id, person_id)
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL,
  person_id INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'scan',
  marked_by TEXT NOT NULL DEFAULT 'self',
  created_at TEXT NOT NULL,
  UNIQUE (meeting_id, person_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  meeting_date TEXT,
  present_count INTEGER NOT NULL DEFAULT 0,
  absent_count INTEGER NOT NULL DEFAULT 0,
  roster_count INTEGER NOT NULL DEFAULT 0,
  snapshot TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  created_by TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE INDEX IF NOT EXISTS idx_attendance_meeting ON attendance(meeting_id);
CREATE INDEX IF NOT EXISTS idx_reports_meeting ON reports(meeting_id);
`;

const DEFAULT_SETTINGS = {
  church_name: 'كنيسة السيدة العذراء مريم',
  church_subtitle: 'نظام حضور الاجتماعات',
  priest_name: 'أبونا',
  base_url: '',
};

function nowISO() {
  return new Date().toISOString();
}

function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function shiftDays(dateISO, days) {
  const [y, m, d] = String(dateISO).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function getDB() {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  seedIfEmpty(db);
  return db;
}

function all(sql, params = []) {
  return getDB().prepare(sql).all(...params);
}
function get(sql, params = []) {
  return getDB().prepare(sql).get(...params);
}
function run(sql, params = []) {
  return getDB().prepare(sql).run(...params);
}

function getSetting(key, fallback = '') {
  const row = get('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : fallback;
}

function setSetting(key, value) {
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, String(value)]);
}

function getSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const row of all('SELECT key, value FROM settings')) out[row.key] = row.value;
  return out;
}

function uniqueCode() {
  for (let i = 0; i < 20; i++) {
    const code = personCode(8);
    const exists = get('SELECT id FROM people WHERE code = ?', [code]);
    if (!exists) return code;
  }
  return personCode(12);
}

/** Roster of a meeting: assigned people, or every active person when nobody is assigned. */
function rosterFor(meetingId) {
  const assigned = all(
    `SELECT p.* FROM meeting_people mp JOIN people p ON p.id = mp.person_id
     WHERE mp.meeting_id = ? ORDER BY p.name COLLATE NOCASE`,
    [meetingId],
  );
  if (assigned.length) return assigned;
  return all('SELECT * FROM people WHERE active = 1 ORDER BY name COLLATE NOCASE');
}

function attendanceFor(meetingId) {
  return all(
    `SELECT a.*, p.name, p.phone, p.group_name, p.code FROM attendance a
     JOIN people p ON p.id = a.person_id WHERE a.meeting_id = ? ORDER BY a.created_at ASC`,
    [meetingId],
  );
}

function meetingSummary(meetingId) {
  const meeting = get('SELECT * FROM meetings WHERE id = ?', [meetingId]);
  if (!meeting) return null;
  const roster = rosterFor(meetingId);
  const attendance = attendanceFor(meetingId);
  const presentIds = new Set(attendance.map((a) => a.person_id));
  const present = attendance.map((a) => ({
    id: a.person_id,
    name: a.name,
    group_name: a.group_name,
    at: a.created_at,
    method: a.method,
    marked_by: a.marked_by,
  }));
  const absent = roster.filter((p) => !presentIds.has(p.id)).map((p) => ({ id: p.id, name: p.name, group_name: p.group_name }));
  const assignedCount = get('SELECT COUNT(*) AS c FROM meeting_people WHERE meeting_id = ?', [meetingId]).c;
  return {
    meeting,
    roster,
    attendance,
    present,
    absent,
    assignedCount,
    rosterCount: roster.length,
    presentCount: present.length,
    absentCount: absent.length,
    rate: roster.length ? Math.round((present.length / roster.length) * 100) : 0,
  };
}

function seedIfEmpty(database) {
  const userCount = database.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const settingCount = database.prepare('SELECT COUNT(*) AS c FROM settings').get().c;
  if (settingCount === 0) {
    const insert = database.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insert.run(k, v);
  }
  if (userCount > 0) return;

  const created = nowISO();
  // --- people -------------------------------------------------------------
  const peopleSeed = [
    ['مريم سمير', '01001234567', 'ثانوي'],
    ['بيشوي ماجد', '01102345678', 'ثانوي'],
    ['مارتينا عماد', '01203456789', 'ثانوي'],
    ['كيرلس نبيل', '01014567890', 'إعدادي'],
    ['أندرو هاني', '01115678901', 'إعدادي'],
    ['مارينا جرجس', '01216789012', 'ثانوي'],
    ['مينا صفوت', '01017890123', 'خدمة'],
    ['رامي عادل', '01118901234', 'ثانوي'],
    ['دميانة رفعت', '01219012345', 'إعدادي'],
    ['يوسف أشرف', '01020123456', 'خدمة'],
    ['كاراس ميشيل', '01121234567', 'ثانوي'],
    ['فيفيان سمير', '01222345678', 'إعدادي'],
  ];
  const insertPerson = database.prepare(
    'INSERT INTO people (name, phone, group_name, code, notes, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
  );
  const personIds = [];
  for (const [name, phone, group] of peopleSeed) {
    const res = insertPerson.run(name, phone, group, personCode(8), null, created);
    personIds.push(Number(res.lastInsertRowid));
  }

  // --- users --------------------------------------------------------------
  const insertUser = database.prepare(
    'INSERT INTO users (username, password_hash, role, person_id, display_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  insertUser.run('admin', hashPassword('admin1234'), 'admin', null, 'أبونا كاهن الكنيسة', created);
  insertUser.run('user', hashPassword('user1234'), 'user', personIds[0], 'مريم سمير', created);

  // --- meetings -----------------------------------------------------------
  const insertMeeting = database.prepare(
    'INSERT INTO meetings (title, kind, meeting_date, meeting_time, location, notes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const today = todayISO();
  const past = shiftDays(today, -7);
  const past2 = shiftDays(today, -14);

  const m1 = Number(insertMeeting.run('اجتماع ثانوي', 'ثانوي', past2, '18:30', 'قاعة الكنيسة', null, 'closed', created).lastInsertRowid);
  const m2 = Number(insertMeeting.run('اجتماع ثانوي', 'ثانوي', past, '18:30', 'قاعة الكنيسة', null, 'closed', created).lastInsertRowid);
  const m3 = Number(insertMeeting.run('اجتماع ثانوي', 'ثانوي', today, '18:30', 'قاعة الكنيسة', 'اجتماع الأسبوع', 'open', created).lastInsertRowid);

  const assign = database.prepare('INSERT OR IGNORE INTO meeting_people (meeting_id, person_id) VALUES (?, ?)');
  const secondary = personIds.filter((_, i) => [0, 1, 2, 5, 7, 10].includes(i));
  for (const pid of secondary) {
    assign.run(m1, pid);
    assign.run(m2, pid);
    assign.run(m3, pid);
  }

  // attendance history for the two closed meetings
  const insertAttendance = database.prepare(
    'INSERT OR IGNORE INTO attendance (meeting_id, person_id, method, marked_by, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  const history = [
    [m1, secondary, 'scan'],
    [m2, secondary.filter((_, i) => i !== 3), 'scan'],
  ];
  for (const [meetingId, ids] of history) {
    let minute = 0;
    for (const pid of ids) {
      const stamp = new Date(`${past}T18:30:00Z`);
      if (meetingId === m2) stamp.setUTCDate(stamp.getUTCDate());
      stamp.setUTCMinutes(stamp.getUTCMinutes() + minute * 3);
      insertAttendance.run(meetingId, pid, 'scan', 'self', stamp.toISOString());
      minute += 1;
    }
  }

  // a confirmed report for the older meeting
  const summary = {
    meeting: database.prepare('SELECT * FROM meetings WHERE id = ?').get(m1),
    roster: secondary.map((pid) => database.prepare('SELECT * FROM people WHERE id = ?').get(pid)),
  };
  const presentRows = database
    .prepare(
      `SELECT a.person_id AS id, p.name, p.group_name, a.created_at AS at, a.method, a.marked_by
       FROM attendance a JOIN people p ON p.id = a.person_id WHERE a.meeting_id = ? ORDER BY a.created_at ASC`,
    )
    .all(m1);
  const presentIds = new Set(presentRows.map((r) => r.id));
  const absentRows = summary.roster.filter((p) => !presentIds.has(p.id)).map((p) => ({ id: p.id, name: p.name, group_name: p.group_name }));
  database
    .prepare(
      `INSERT INTO reports (meeting_id, title, meeting_date, present_count, absent_count, roster_count, snapshot, sent_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      m1,
      summary.meeting.title,
      summary.meeting.meeting_date,
      presentRows.length,
      absentRows.length,
      summary.roster.length,
      JSON.stringify({ present: presentRows, absent: absentRows }),
      new Date(`${past2}T20:05:00Z`).toISOString(),
      'admin',
    );
}

module.exports = {
  getDB,
  DB_FILE,
  all,
  get,
  run,
  getSetting,
  setSetting,
  getSettings,
  uniqueCode,
  rosterFor,
  attendanceFor,
  meetingSummary,
  nowISO,
  todayISO,
  shiftDays,
};
