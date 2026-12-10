'use strict';
/**
 * حضور — نظام تسجيل حضور الاجتماعات بالكيو آر
 * Church QR attendance server. No runtime dependencies beyond Node 22+.
 */
process.env.TZ = process.env.TZ || 'Africa/Cairo';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const db = require('./lib/db.js');
const { hashPassword, verifyPassword, randomToken, parseCookies } = require('./lib/auth.js');
const qr = require('./lib/qr.js');
const { icon, esc } = require('./lib/html.js');
const fmt = require('./lib/format.js');
const { shell, authPage } = require('./lib/views/layout.js');
const adminViews = require('./lib/views/admin.js');
const userViews = require('./lib/views/user.js');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_DAYS = Number(process.env.SESSION_DAYS || 30);
const FORCE_SECURE = String(process.env.FORCE_SECURE_COOKIE || '').toLowerCase() === 'true';

/* ------------------------------------------------------------------ helpers */
const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

function sendHtml(res, html, status = 200) {
  send(res, status, html, { 'Content-Type': 'text/html; charset=utf-8' });
}

function sendJson(res, data, status = 200) {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8' });
}

function redirect(res, location, status = 303) {
  send(res, status, '', { Location: location });
}

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('body_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function parseBody(req) {
  const raw = await readBody(req);
  if (!raw.length) return {};
  const type = String(req.headers['content-type'] || '');
  const text = raw.toString('utf8');
  if (type.includes('application/json')) {
    try {
      return JSON.parse(text);
    } catch (_) {
      return {};
    }
  }
  const out = {};
  for (const [key, value] of new URLSearchParams(text)) {
    if (key.endsWith('[]')) {
      const name = key.slice(0, -2);
      out[name] = out[name] || [];
      out[name].push(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function baseUrlOf(req) {
  const settings = db.getSettings();
  if (settings.base_url && String(settings.base_url).trim()) return String(settings.base_url).trim().replace(/\/+$/, '');
  if (process.env.BASE_URL) return String(process.env.BASE_URL).replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function isSecure(req) {
  const proto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
  return proto === 'https' || FORCE_SECURE;
}

function setSessionCookie(res, req, sid) {
  const parts = [
    `sid=${sid}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  ];
  if (isSecure(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

/* ----------------------------------------------------------------- sessions */
function createSession(userId) {
  const id = randomToken(32);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400000);
  db.run('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [
    id, userId, now.toISOString(), expires.toISOString(),
  ]);
  return id;
}

function currentUser(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  const sid = cookies.sid;
  if (!sid) return null;
  const row = db.get(
    `SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
    [sid],
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.run('DELETE FROM sessions WHERE id = ?', [sid]);
    return null;
  }
  return { id: row.id, username: row.username, role: row.role, person_id: row.person_id, display_name: row.display_name };
}

function personOfUser(user) {
  if (!user || !user.person_id) return null;
  return db.get('SELECT * FROM people WHERE id = ?', [user.person_id]) || null;
}

/* ------------------------------------------------------------------- views */
function renderShell(req, user, active, title, body, extra = {}) {
  const settings = db.getSettings();
  return shell({ title, user, active, settings, body, ...extra });
}

function requireAdmin(req, res) {
  const user = currentUser(req);
  if (!user) {
    redirect(res, '/login');
    return null;
  }
  if (user.role !== 'admin') {
    redirect(res, '/app');
    return null;
  }
  return user;
}

function requireUser(req, res) {
  const user = currentUser(req);
  if (!user) {
    redirect(res, '/user/login');
    return null;
  }
  return user;
}

/* ------------------------------------------------------------- page builders */
function dashboardData() {
  const people = db.all('SELECT * FROM people ORDER BY name COLLATE NOCASE');
  const meetings = db.all('SELECT * FROM meetings ORDER BY meeting_date DESC, id DESC');
  const summaries = meetings.map((m) => db.meetingSummary(m.id));
  const openMeetings = summaries.filter((s) => s.meeting.status === 'open');
  const today = db.todayISO();
  const todaySummaries = summaries.filter((s) => s.meeting.meeting_date === today);
  const todayPresent = todaySummaries.reduce((sum, s) => sum + s.presentCount, 0);
  const todayRoster = todaySummaries.reduce((sum, s) => sum + s.rosterCount, 0);
  const recent = summaries.slice(0, 5).filter((s) => s.rosterCount > 0);
  const attendanceRate = recent.length
    ? Math.round(recent.reduce((sum, s) => sum + s.rate, 0) / recent.length)
    : 0;

  const chart = meetings
    .slice()
    .sort((a, b) => (a.meeting_date < b.meeting_date ? -1 : a.meeting_date > b.meeting_date ? 1 : a.id - b.id))
    .slice(-6)
    .map((m) => {
      const s = db.meetingSummary(m.id);
      return {
        label: m.title,
        short: fmt.shortDate(m.meeting_date),
        present: s.presentCount,
        roster: s.rosterCount,
      };
    });

  return {
    stats: {
      people: people.length,
      activePeople: people.filter((p) => p.active).length,
      meetings: meetings.length,
      openCount: openMeetings.length,
      todayPresent,
      todayRoster,
      attendanceRate,
    },
    chart,
    openMeetings: openMeetings.map((s) => ({ ...s.meeting, presentCount: s.presentCount, rosterCount: s.rosterCount })),
    recentReports: db.all('SELECT * FROM reports ORDER BY sent_at DESC LIMIT 4').map((r) => {
      let names = [];
      try {
        names = (JSON.parse(r.snapshot).present || []).map((p) => p.name);
      } catch (_) { /* snapshot unreadable */ }
      return { ...r, names };
    }),
    todayMeetings: todaySummaries,
  };
}

/* -------------------------------------------------------------------- routes */
async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);
  const method = req.method.toUpperCase();

  if (pathname === '/favicon.ico') {
    res.writeHead(302, { Location: '/img/favicon.svg' });
    return res.end();
  }

  // ---- static assets
  if (pathname.startsWith('/css/') || pathname.startsWith('/js/') || pathname.startsWith('/img/') || pathname.startsWith('/vendor/')) {
    const filePath = path.join(PUBLIC_DIR, pathname);
    if (!filePath.startsWith(PUBLIC_DIR)) return send(res, 403, 'forbidden');
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return send(res, 404, 'not found');
    const ext = path.extname(filePath);
    const cache = pathname.startsWith('/vendor/') ? 'public, max-age=86400' : 'public, max-age=300';
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache });
    return fs.createReadStream(filePath).pipe(res);
  }

  const user = currentUser(req);

  // ---- login screens
  if (pathname === '/' || pathname === '/login' || pathname === '/user/login') {
    if (user) return redirect(res, user.role === 'admin' ? '/admin' : '/app');
    const mode = pathname === '/user/login' ? 'user' : pathname === '/login' ? 'admin' : null;
    const settings = db.getSettings();
    if (!mode) {
      // landing: pick a door
      return sendHtml(res, landingPage(settings));
    }
    return sendHtml(res, authPage({ mode, settings }));
  }

  if (pathname === '/logout') {
    const cookies = parseCookies(req.headers.cookie || '');
    if (cookies.sid) db.run('DELETE FROM sessions WHERE id = ?', [cookies.sid]);
    clearSessionCookie(res);
    return redirect(res, '/');
  }

  // ---- login api
  if (pathname === '/api/login' && method === 'POST') {
    const body = await parseBody(req);
    const mode = body.mode === 'user' ? 'user' : 'admin';
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const fail = (message, status = 401) => {
      const wantsJson = String(req.headers['content-type'] || '').includes('json');
      if (wantsJson) return sendJson(res, { ok: false, error: message }, status);
      return sendHtml(res, authPage({ mode, settings: db.getSettings(), error: message }), status);
    };
    const row = db.get('SELECT * FROM users WHERE username = ? COLLATE NOCASE', [username]);
    if (!row || !verifyPassword(password, row.password_hash)) return fail('اسم المستخدم أو كلمة المرور غير صحيحة');
    if (mode === 'admin' && row.role !== 'admin') return fail('الحساب ده مش حساب مسؤول');
    if (mode === 'user' && row.role === 'admin') return fail('استخدم صفحة دخول المسؤول');
    const sid = createSession(row.id);
    setSessionCookie(res, req, sid);
    const target = row.role === 'admin' ? '/admin' : '/app';
    const wantsJson = String(req.headers['content-type'] || '').includes('json');
    if (wantsJson) return sendJson(res, { ok: true, redirect: target });
    return redirect(res, target);
  }

  // ---- QR images
  const qrMatch = pathname.match(/^\/qr\/([A-Za-z0-9]+)\.(png|svg)$/);
  if (qrMatch && method === 'GET') {
    const code = qrMatch[1].toUpperCase();
    const person = db.get('SELECT * FROM people WHERE code = ?', [code]);
    if (!person) return send(res, 404, 'not found');
    const allowed = user && (user.role === 'admin' || user.person_id === person.id);
    if (!allowed) return send(res, 403, 'forbidden');
    const payload = qr.payloadFor(person, baseUrlOf(req));
    if (qrMatch[2] === 'svg') {
      return send(res, 200, qr.toSVG(payload), { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    }
    const size = Math.min(1200, Math.max(200, Number(url.searchParams.get('size') || 512)));
    const png = qr.toPNG(payload, { scale: Math.max(4, Math.round(size / 33)) });
    return send(res, 200, png, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
  }

  // ---- public person card (what a phone camera opens)
  const publicMatch = pathname.match(/^\/p\/([A-Za-z0-9]+)$/);
  if (publicMatch) {
    const person = db.get('SELECT * FROM people WHERE code = ?', [publicMatch[1].toUpperCase()]);
    if (!person) return sendHtml(res, notFoundPage('الكود غير معروف'), 404);
    return sendHtml(res, userViews.personPublic({ person, settings: db.getSettings() }));
  }

  // ---- admin pages
  if (pathname === '/admin' && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const data = dashboardData();
    return sendHtml(res, renderShell(req, admin, 'dashboard', 'الرئيسية', adminViews.dashboard({ user: admin, settings: db.getSettings(), ...data })));
  }

  if (pathname === '/admin/people' && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const q = String(url.searchParams.get('q') || '').trim();
    const group = String(url.searchParams.get('group') || '').trim();
    let people = db.all('SELECT * FROM people ORDER BY name COLLATE NOCASE');
    const groups = [...new Set(people.map((p) => p.group_name).filter(Boolean))];
    if (group) people = people.filter((p) => p.group_name === group);
    if (q) {
      const needle = q.toLowerCase();
      people = people.filter((p) => p.name.toLowerCase().includes(needle) || p.code.toLowerCase().includes(needle));
    }
    return sendHtml(res, renderShell(req, admin, 'people', 'المخدومون', adminViews.peoplePage({ people, groups, q, group })));
  }

  if (pathname === '/admin/people/print' && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const group = String(url.searchParams.get('group') || '').trim();
    const ids = String(url.searchParams.get('ids') || '').split(',').map(Number).filter(Boolean);
    let people = db.all('SELECT * FROM people WHERE active = 1 ORDER BY name COLLATE NOCASE');
    if (group) people = people.filter((p) => p.group_name === group);
    if (ids.length) people = people.filter((p) => ids.includes(p.id));
    return sendHtml(res, adminViews.printCards({ people, settings: db.getSettings(), baseUrl: baseUrlOf(req) }));
  }

  if (pathname === '/admin/meetings' && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const meetings = db.all('SELECT * FROM meetings ORDER BY meeting_date DESC, id DESC').map((m) => {
      const s = db.meetingSummary(m.id);
      const report = db.get('SELECT id FROM reports WHERE meeting_id = ? ORDER BY sent_at DESC LIMIT 1', [m.id]);
      return { ...m, presentCount: s.presentCount, rosterCount: s.rosterCount, reportId: report ? report.id : null };
    });
    const openCount = meetings.filter((m) => m.status === 'open').length;
    return sendHtml(res, renderShell(req, admin, 'meetings', 'الاجتماعات', adminViews.meetingsPage({ meetings, openMeetings: openCount })));
  }

  const meetingMatch = pathname.match(/^\/admin\/meetings\/(\d+)$/);
  if (meetingMatch && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const id = Number(meetingMatch[1]);
    const summary = db.meetingSummary(id);
    if (!summary) return sendHtml(res, notFoundPage('الاجتماع غير موجود'), 404);
    const report = db.get('SELECT * FROM reports WHERE meeting_id = ? ORDER BY sent_at DESC LIMIT 1', [id]);
    const allPeople = db.all('SELECT * FROM people WHERE active = 1 ORDER BY name COLLATE NOCASE');
    const assignedIds = db.all('SELECT person_id FROM meeting_people WHERE meeting_id = ?', [id]).map((r) => r.person_id);
    return sendHtml(res, renderShell(req, admin, 'meetings', summary.meeting.title, adminViews.meetingDetail({
      ...summary, report, allPeople, assignedIds,
    })));
  }

  const meetingPrintMatch = pathname.match(/^\/admin\/meetings\/(\d+)\/print$/);
  if (meetingPrintMatch && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const summary = db.meetingSummary(Number(meetingPrintMatch[1]));
    if (!summary) return sendHtml(res, notFoundPage('الاجتماع غير موجود'), 404);
    return sendHtml(res, meetingPrintPage(summary, db.getSettings()));
  }

  if (pathname === '/admin/reports' && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const reports = db.all('SELECT * FROM reports ORDER BY sent_at DESC');
    return sendHtml(res, renderShell(req, admin, 'reports', 'التقارير', adminViews.reportsPage({ reports })));
  }

  const reportMatch = pathname.match(/^\/admin\/reports\/(\d+)$/);
  if (reportMatch && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const report = db.get('SELECT * FROM reports WHERE id = ?', [Number(reportMatch[1])]);
    if (!report) return sendHtml(res, notFoundPage('التقرير غير موجود'), 404);
    const meeting = db.get('SELECT * FROM meetings WHERE id = ?', [report.meeting_id]);
    let snapshot = { present: [], absent: [] };
    try {
      snapshot = JSON.parse(report.snapshot);
    } catch (_) { /* keep empty */ }
    return sendHtml(res, renderShell(req, admin, 'reports', report.title, adminViews.reportDetail({ report, snapshot, meeting })));
  }

  if (pathname === '/admin/settings' && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const users = db.all('SELECT id, username, role, display_name, person_id FROM users ORDER BY role, username');
    const people = db.all('SELECT id, name FROM people WHERE active = 1 ORDER BY name COLLATE NOCASE');
    users.peopleOptions = people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    return sendHtml(res, renderShell(req, admin, 'settings', 'الإعدادات', adminViews.settingsPage({ settings: db.getSettings(), users, baseUrl: baseUrlOf(req) })));
  }

  if (pathname === '/admin/scan' && method === 'GET') {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const meetings = db.all("SELECT * FROM meetings WHERE status = 'open' ORDER BY meeting_date DESC, id DESC");
    const fallback = db.all('SELECT * FROM meetings ORDER BY meeting_date DESC, id DESC LIMIT 5');
    const list = meetings.length ? meetings : fallback;
    const wanted = Number(url.searchParams.get('meeting') || 0);
    const active = list.find((m) => m.id === wanted) || list[0] || null;
    const summary = active ? db.meetingSummary(active.id) : null;
    return sendHtml(res, renderShell(req, admin, 'scan', 'الكشك', adminViews.kioskPage({
      meetings: list,
      activeMeeting: active,
      present: summary ? summary.present : [],
      presentCount: summary ? summary.presentCount : 0,
      rosterCount: summary ? summary.rosterCount : 0,
    }), { extraScripts: '<script src="/vendor/jsQR.js" defer></script><script src="/js/scanner.js" defer></script>' }));
  }

  // ---- user pages
  if (pathname === '/app' && method === 'GET') {
    const u = requireUser(req, res);
    if (!u) return;
    const person = personOfUser(u);
    const settings = db.getSettings();
    if (!person) {
      return sendHtml(res, renderShell(req, u, 'home', 'كودي', noPersonPage(settings)));
    }
    const qrSvg = qr.toSVG(qr.payloadFor(person, baseUrlOf(req)), { margin: 1 });
    const openMeetings = db.all("SELECT * FROM meetings WHERE status = 'open' ORDER BY meeting_date DESC, id DESC");
    const history = db.all(
      `SELECT a.created_at, m.title, m.meeting_date, m.location FROM attendance a
       JOIN meetings m ON m.id = a.meeting_id WHERE a.person_id = ? ORDER BY a.created_at DESC LIMIT 20`,
      [person.id],
    );
    const stats = {
      total: db.get('SELECT COUNT(*) AS c FROM attendance WHERE person_id = ?', [person.id]).c,
      last30: db.get(
        `SELECT COUNT(*) AS c FROM attendance WHERE person_id = ? AND created_at >= ?`,
        [person.id, new Date(Date.now() - 30 * 86400000).toISOString()],
      ).c,
    };
    return sendHtml(res, renderShell(req, u, 'home', 'كودي', userViews.userHome({ user: u, person, qrSvg, openMeetings, history, stats })));
  }

  if (pathname === '/app/scan' && method === 'GET') {
    const u = requireUser(req, res);
    if (!u) return;
    const person = personOfUser(u);
    const meetings = db.all("SELECT * FROM meetings WHERE status = 'open' ORDER BY meeting_date DESC, id DESC");
    const wanted = Number(url.searchParams.get('meeting') || 0);
    const active = meetings.find((m) => m.id === wanted) || meetings[0] || null;
    const qrSvg = person ? qr.toSVG(qr.payloadFor(person, baseUrlOf(req)), { margin: 1 }) : '';
    return sendHtml(res, renderShell(req, u, 'scan', 'تحضير', userViews.userScan({ user: u, person, meetings, activeMeeting: active, qrSvg }), { extraScripts: '<script src="/vendor/jsQR.js" defer></script><script src="/js/scanner.js" defer></script>' }));
  }

  if (pathname === '/app/history' && method === 'GET') {
    const u = requireUser(req, res);
    if (!u) return;
    const person = personOfUser(u);
    const rows = person
      ? db.all(
          `SELECT a.created_at, m.title, m.meeting_date, m.location FROM attendance a
           JOIN meetings m ON m.id = a.meeting_id WHERE a.person_id = ? ORDER BY a.created_at DESC`,
          [person.id],
        )
      : [];
    return sendHtml(res, renderShell(req, u, 'history', 'سجلي', userViews.userHistory({ person, rows })));
  }

  if (pathname === '/app/print' && method === 'GET') {
    const u = requireUser(req, res);
    if (!u) return;
    const person = personOfUser(u);
    if (!person) return sendHtml(res, notFoundPage('مفيش كود مرتبط بحسابك'), 404);
    const qrSvg = qr.toSVG(qr.payloadFor(person, baseUrlOf(req)), { margin: 1 });
    return sendHtml(res, userViews.userPrint({ person, qrSvg, settings: db.getSettings() }));
  }

  /* -------------------------------------------------------------- json API */
  if (pathname.startsWith('/api/')) {
    const apiUser = currentUser(req);
    if (!apiUser) return sendJson(res, { ok: false, error: 'unauthorized' }, 401);
    if (method !== 'GET') {
      const origin = req.headers.origin;
      const host = req.headers.host;
      if (origin && host) {
        try {
          if (new URL(origin).host !== host) return sendJson(res, { ok: false, error: 'bad_origin' }, 403);
        } catch (_) {
          return sendJson(res, { ok: false, error: 'bad_origin' }, 403);
        }
      }
    }
    return handleApi(req, res, pathname, url, apiUser);
  }

  return sendHtml(res, notFoundPage('الصفحة غير موجودة'), 404);
}

async function handleApi(req, res, pathname, url, user) {
  const method = req.method.toUpperCase();
  const admin = user.role === 'admin';

  const needAdmin = () => {
    if (!admin) {
      sendJson(res, { ok: false, error: 'forbidden' }, 403);
      return false;
    }
    return true;
  };

  // ---- people
  if (pathname === '/api/people' && method === 'GET') {
    if (!needAdmin()) return;
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
    let people = db.all('SELECT * FROM people ORDER BY name COLLATE NOCASE');
    if (q) people = people.filter((p) => p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q));
    return sendJson(res, { ok: true, count: people.length, people });
  }

  if (pathname === '/api/people' && method === 'POST') {
    if (!needAdmin()) return;
    const body = await parseBody(req);
    const name = String(body.name || '').trim();
    if (!name) return sendJson(res, { ok: false, error: 'الاسم مطلوب' }, 400);
    const code = db.uniqueCode();
    const result = db.run(
      'INSERT INTO people (name, phone, group_name, code, notes, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
      [name, String(body.phone || '').trim() || null, String(body.group || '').trim() || null, code, String(body.notes || '').trim() || null, db.nowISO()],
    );
    const person = db.get('SELECT * FROM people WHERE id = ?', [Number(result.lastInsertRowid)]);
    return sendJson(res, { ok: true, person, qr: { svg: qr.toSVG(qr.payloadFor(person, baseUrlOf(req))) } });
  }

  const personMatch = pathname.match(/^\/api\/people\/(\d+)$/);
  if (personMatch && (method === 'POST' || method === 'PATCH')) {
    if (!needAdmin()) return;
    const body = await parseBody(req);
    const id = Number(personMatch[1]);
    const person = db.get('SELECT * FROM people WHERE id = ?', [id]);
    if (!person) return sendJson(res, { ok: false, error: 'not_found' }, 404);
    const name = body.name !== undefined ? String(body.name).trim() : person.name;
    if (!name) return sendJson(res, { ok: false, error: 'الاسم مطلوب' }, 400);
    db.run('UPDATE people SET name = ?, phone = ?, group_name = ?, notes = ?, active = ? WHERE id = ?', [
      name,
      body.phone !== undefined ? String(body.phone).trim() || null : person.phone,
      body.group !== undefined ? String(body.group).trim() || null : person.group_name,
      body.notes !== undefined ? String(body.notes).trim() || null : person.notes,
      body.active !== undefined ? (body.active ? 1 : 0) : person.active,
      id,
    ]);
    return sendJson(res, { ok: true, person: db.get('SELECT * FROM people WHERE id = ?', [id]) });
  }

  if (personMatch && method === 'DELETE') {
    if (!needAdmin()) return;
    const id = Number(personMatch[1]);
    db.run('DELETE FROM meeting_people WHERE person_id = ?', [id]);
    db.run('DELETE FROM attendance WHERE person_id = ?', [id]);
    db.run('UPDATE users SET person_id = NULL WHERE person_id = ?', [id]);
    db.run('DELETE FROM people WHERE id = ?', [id]);
    return sendJson(res, { ok: true });
  }

  const regenMatch = pathname.match(/^\/api\/people\/(\d+)\/code$/);
  if (regenMatch && method === 'POST') {
    if (!needAdmin()) return;
    const id = Number(regenMatch[1]);
    const person = db.get('SELECT * FROM people WHERE id = ?', [id]);
    if (!person) return sendJson(res, { ok: false, error: 'not_found' }, 404);
    const code = db.uniqueCode();
    db.run('UPDATE people SET code = ? WHERE id = ?', [code, id]);
    const updated = db.get('SELECT * FROM people WHERE id = ?', [id]);
    return sendJson(res, { ok: true, person: updated, qr: { svg: qr.toSVG(qr.payloadFor(updated, baseUrlOf(req))) } });
  }

  // ---- meetings
  if (pathname === '/api/meetings' && method === 'POST') {
    if (!needAdmin()) return;
    const body = await parseBody(req);
    const title = String(body.title || '').trim();
    const date = String(body.date || '').trim() || db.todayISO();
    if (!title) return sendJson(res, { ok: false, error: 'عنوان الاجتماع مطلوب' }, 400);
    const result = db.run(
      'INSERT INTO meetings (title, kind, meeting_date, meeting_time, location, notes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [title, String(body.kind || '').trim() || null, date, String(body.time || '').trim() || null,
        String(body.location || '').trim() || null, String(body.notes || '').trim() || null, 'open', db.nowISO()],
    );
    const id = Number(result.lastInsertRowid);
    return sendJson(res, { ok: true, meeting: db.get('SELECT * FROM meetings WHERE id = ?', [id]), redirect: `/admin/meetings/${id}` });
  }

  const meetingApiMatch = pathname.match(/^\/api\/meetings\/(\d+)(?:\/([a-z]+))?$/);
  if (meetingApiMatch) {
    const id = Number(meetingApiMatch[1]);
    const action = meetingApiMatch[2] || '';
    const meeting = db.get('SELECT * FROM meetings WHERE id = ?', [id]);
    if (!meeting) return sendJson(res, { ok: false, error: 'not_found' }, 404);

    if (!action && method === 'DELETE') {
      if (!needAdmin()) return;
      db.run('DELETE FROM attendance WHERE meeting_id = ?', [id]);
      db.run('DELETE FROM meeting_people WHERE meeting_id = ?', [id]);
      db.run('DELETE FROM reports WHERE meeting_id = ?', [id]);
      db.run('DELETE FROM meetings WHERE id = ?', [id]);
      return sendJson(res, { ok: true });
    }

    if (action === 'status' && method === 'POST') {
      if (!needAdmin()) return;
      const body = await parseBody(req);
      const status = body.status === 'open' ? 'open' : 'closed';
      db.run('UPDATE meetings SET status = ? WHERE id = ?', [status, id]);
      return sendJson(res, { ok: true, status });
    }

    if (action === 'assign' && method === 'POST') {
      if (!needAdmin()) return;
      const body = await parseBody(req);
      const ids = Array.isArray(body.personIds) ? body.personIds.map(Number).filter(Boolean) : [];
      db.run('DELETE FROM meeting_people WHERE meeting_id = ?', [id]);
      const insert = db.getDB().prepare('INSERT OR IGNORE INTO meeting_people (meeting_id, person_id) VALUES (?, ?)');
      for (const pid of ids) insert.run(id, pid);
      return sendJson(res, { ok: true, count: ids.length });
    }

    if (action === 'mark' && method === 'POST') {
      if (!needAdmin()) return;
      const body = await parseBody(req);
      const personId = Number(body.personId);
      const person = db.get('SELECT * FROM people WHERE id = ?', [personId]);
      if (!person) return sendJson(res, { ok: false, error: 'not_found' }, 404);
      const existing = db.get('SELECT * FROM attendance WHERE meeting_id = ? AND person_id = ?', [id, personId]);
      if (!existing) {
        db.run('INSERT INTO attendance (meeting_id, person_id, method, marked_by, created_at) VALUES (?, ?, ?, ?, ?)', [
          id, personId, 'manual', 'admin', db.nowISO(),
        ]);
      }
      const summary = db.meetingSummary(id);
      return sendJson(res, { ok: true, already: Boolean(existing), presentCount: summary.presentCount, rosterCount: summary.rosterCount });
    }

    if (action === 'attendance' && method === 'GET') {
      const summary = db.meetingSummary(id);
      return sendJson(res, {
        ok: true,
        present: summary.present,
        presentCount: summary.presentCount,
        rosterCount: summary.rosterCount,
        rate: summary.rate,
        status: meeting.status,
      });
    }

    if (action === 'report' && method === 'POST') {
      if (!needAdmin()) return;
      const summary = db.meetingSummary(id);
      if (summary.presentCount === 0) {
        return sendJson(res, { ok: false, error: 'مفيش أي حضور مسجل في الاجتماع ده' }, 400);
      }
      const snapshot = JSON.stringify({ present: summary.present, absent: summary.absent });
      const result = db.run(
        `INSERT INTO reports (meeting_id, title, meeting_date, present_count, absent_count, roster_count, snapshot, sent_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, summary.meeting.title, summary.meeting.meeting_date, summary.presentCount, summary.absentCount,
          summary.rosterCount, snapshot, db.nowISO(), user.username],
      );
      db.run("UPDATE meetings SET status = 'closed' WHERE id = ?", [id]);
      const reportId = Number(result.lastInsertRowid);
      return sendJson(res, { ok: true, reportId, redirect: `/admin/reports/${reportId}`, presentCount: summary.presentCount, absentCount: summary.absentCount });
    }
  }

  // ---- unmark attendance
  const unmarkMatch = pathname.match(/^\/api\/meetings\/(\d+)\/attendance\/(\d+)$/);
  if (unmarkMatch && method === 'DELETE') {
    if (!needAdmin()) return;
    db.run('DELETE FROM attendance WHERE meeting_id = ? AND person_id = ?', [Number(unmarkMatch[1]), Number(unmarkMatch[2])]);
    return sendJson(res, { ok: true });
  }

  // ---- scan
  if (pathname === '/api/scan' && method === 'POST') {
    const body = await parseBody(req);
    const meetingId = Number(body.meetingId || 0);
    const raw = String(body.payload || body.code || '').trim();
    const meeting = meetingId ? db.get('SELECT * FROM meetings WHERE id = ?', [meetingId]) : null;
    if (!meeting) return sendJson(res, { ok: false, error: 'اختار الاجتماع الأول', code: 'no_meeting' }, 400);
    if (meeting.status !== 'open') return sendJson(res, { ok: false, error: 'الاجتماع ده مقفول، مفيش تسجيل حضور', code: 'meeting_closed' }, 400);

    const code = qr.extractCode(raw);
    if (!code) return sendJson(res, { ok: false, error: 'الكود غير واضح، جرّب تاني', code: 'bad_code' }, 400);
    const person = db.get('SELECT * FROM people WHERE code = ?', [code]);
    if (!person) return sendJson(res, { ok: false, error: 'الكود مش مسجل في النظام', code: 'unknown_person' }, 404);
    if (!person.active) return sendJson(res, { ok: false, error: `${person.name} مش نشط`, code: 'inactive' }, 400);

    if (!admin) {
      if (user.person_id && person.id !== user.person_id) {
        return sendJson(res, { ok: false, error: `الكود ده بتاع ${person.name}. كل واحد يسجل بكوده.`, code: 'not_yours' }, 403);
      }
    }

    const existing = db.get('SELECT * FROM attendance WHERE meeting_id = ? AND person_id = ?', [meetingId, person.id]);
    if (existing) {
      const summary = db.meetingSummary(meetingId);
      return sendJson(res, {
        ok: true, already: true, person: { id: person.id, name: person.name, group: person.group_name },
        at: existing.created_at, presentCount: summary.presentCount, rosterCount: summary.rosterCount,
      });
    }
    const at = db.nowISO();
    db.run('INSERT INTO attendance (meeting_id, person_id, method, marked_by, created_at) VALUES (?, ?, ?, ?, ?)', [
      meetingId, person.id, 'scan', admin ? 'admin' : 'self', at,
    ]);
    const summary = db.meetingSummary(meetingId);
    return sendJson(res, {
      ok: true, already: false, person: { id: person.id, name: person.name, group: person.group_name },
      at, presentCount: summary.presentCount, rosterCount: summary.rosterCount,
    });
  }

  // ---- settings
  if (pathname === '/api/settings' && method === 'POST') {
    if (!needAdmin()) return;
    const body = await parseBody(req);
    for (const key of ['church_name', 'church_subtitle', 'priest_name', 'base_url']) {
      if (body[key] !== undefined) db.setSetting(key, String(body[key]).trim());
    }
    return sendJson(res, { ok: true, settings: db.getSettings() });
  }

  // ---- own password
  if (pathname === '/api/account/password' && method === 'POST') {
    const body = await parseBody(req);
    const row = db.get('SELECT * FROM users WHERE id = ?', [user.id]);
    if (!verifyPassword(String(body.current || ''), row.password_hash)) {
      return sendJson(res, { ok: false, error: 'كلمة المرور الحالية غير صحيحة' }, 400);
    }
    const next = String(body.password || '');
    if (next.length < 6) return sendJson(res, { ok: false, error: 'كلمة المرور لازم 6 أحرف على الأقل' }, 400);
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(next), user.id]);
    return sendJson(res, { ok: true });
  }

  // ---- user accounts (admin)
  if (pathname === '/api/users' && method === 'POST') {
    if (!needAdmin()) return;
    const body = await parseBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) return sendJson(res, { ok: false, error: 'اسم المستخدم لازم حروف إنجليزية وأرقام (3-32)' }, 400);
    if (password.length < 6) return sendJson(res, { ok: false, error: 'كلمة المرور لازم 6 أحرف على الأقل' }, 400);
    if (db.get('SELECT id FROM users WHERE username = ? COLLATE NOCASE', [username])) {
      return sendJson(res, { ok: false, error: 'اسم المستخدم موجود بالفعل' }, 400);
    }
    const personId = Number(body.person_id || 0) || null;
    const person = personId ? db.get('SELECT * FROM people WHERE id = ?', [personId]) : null;
    db.run('INSERT INTO users (username, password_hash, role, person_id, display_name, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      username, hashPassword(password), 'user', personId, person ? person.name : username, db.nowISO(),
    ]);
    return sendJson(res, { ok: true });
  }

  const userPwMatch = pathname.match(/^\/api\/users\/(\d+)\/password$/);
  if (userPwMatch && method === 'POST') {
    if (!needAdmin()) return;
    const body = await parseBody(req);
    const password = String(body.password || '');
    if (password.length < 6) return sendJson(res, { ok: false, error: 'كلمة المرور لازم 6 أحرف على الأقل' }, 400);
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(password), Number(userPwMatch[1])]);
    return sendJson(res, { ok: true });
  }

  const userDelMatch = pathname.match(/^\/api\/users\/(\d+)$/);
  if (userDelMatch && method === 'DELETE') {
    if (!needAdmin()) return;
    const id = Number(userDelMatch[1]);
    const row = db.get('SELECT * FROM users WHERE id = ?', [id]);
    if (!row) return sendJson(res, { ok: false, error: 'not_found' }, 404);
    if (row.role === 'admin') return sendJson(res, { ok: false, error: 'مينفعش تحذف حساب مسؤول' }, 400);
    db.run('DELETE FROM sessions WHERE user_id = ?', [id]);
    db.run('DELETE FROM users WHERE id = ?', [id]);
    return sendJson(res, { ok: true });
  }

  // ---- reset demo data
  if (pathname === '/api/reset-data' && method === 'POST') {
    if (!needAdmin()) return;
    const body = await parseBody(req);
    if (String(body.confirm || '') !== 'DELETE') return sendJson(res, { ok: false, error: 'confirm مطلوب' }, 400);
    for (const table of ['attendance', 'meeting_people', 'reports', 'meetings', 'people']) db.run(`DELETE FROM ${table}`);
    db.run('UPDATE users SET person_id = NULL');
    return sendJson(res, { ok: true });
  }

  return sendJson(res, { ok: false, error: 'not_found' }, 404);
}

/* ------------------------------------------------------------------ fallback */
function notFoundPage(message) {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>${message}</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/css/app.css"></head>
  <body class="public-body"><div class="public-card"><h1>${message}</h1>
  <p class="muted">تأكد من الرابط أو ارجع للصفحة الرئيسية.</p>
  <a class="btn btn-primary btn-block" href="/">الرئيسية</a></div></body></html>`;
}

function noPersonPage(settings) {
  return `<div class="card"><div class="empty">
  <span class="empty-icon">${'⚠'}</span>
  <h3>حسابك مش مرتبط بمخدوم</h3>
  <p>اطلب من مسؤول الكنيسة يربط حسابك بمخدوم علشان تشوف كودك.</p>
  </div></div>`;
}

function landingPage(settings) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b3b2e">
<title>${settings.church_name} · نظام الحضور</title>
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/app.css">
</head>
<body class="landing-body">
<div class="landing-glow"></div>
<header class="landing-nav">
  <span class="brand-mark">${icon('qr', 22)}</span>
  <span class="landing-brand">حضور</span>
</header>
<main class="landing-main">
  <section class="landing-hero">
    <span class="art-badge">${icon('sparkle', 16)} نظام الحضور بالكيو آر</span>
    <h1>حضور الاجتماعات<br>بقى <span class="grad">أسهل وأسرع</span></h1>
    <p class="landing-sub">كود كيو آر لكل مخدوم في ${settings.church_name}، كاميرا تسجل الحضور في ثانية، وتقرير جاهز بعد كل اجتماع.</p>
    <div class="landing-actions">
      <a class="btn btn-primary btn-lg" href="/user/login">دخول المخدومين</a>
      <a class="btn btn-soft btn-lg" href="/login">دخول المسؤول</a>
    </div>
  </section>
  <section class="landing-cards">
    <article class="feature-card"><span class="feature-icon">${icon('qr', 22)}</span><h3>كود لكل مخدوم</h3><p>كود كيو آر شخصي باسم المخدوم، يتطبع أو يتحفظ على الموبايل.</p></article>
    <article class="feature-card"><span class="feature-icon">${icon('camera', 22)}</span><h3>مسح بالكاميرا</h3><p>المخدوم يقرّب كوده من الكاميرا والحضور يتسجل فورًا.</p></article>
    <article class="feature-card"><span class="feature-icon">${icon('report', 22)}</span><h3>تقرير بعد الاجتماع</h3><p>راجع الحاضر والغايب، أكّد التقرير وابعته للمسؤول.</p></article>
  </section>
</main>
<footer class="landing-foot">© ${new Date().getFullYear()} ${settings.church_name} — نظام الحضور</footer>
</body></html>`;
}

/* --------------------------------------------------------------------- boot */
const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error('[error]', req.method, req.url, error);
    if (!res.headersSent) sendJson(res, { ok: false, error: 'server_error' }, 500);
    else res.end();
  });
});

db.getDB();
server.listen(PORT, HOST, () => {
  console.log(`حضور — server running on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`Database: ${db.DB_FILE}`);
});

module.exports = server;
