'use strict';
const { esc, icon } = require('../html.js');
const fmt = require('../format.js');
const { pageHead, statCard, emptyState, statusChip, progress } = require('./components.js');
const { passwordModal } = require('./admin.js');

/* ---------------------------------------------------------------- user home */
function userHome({ user, person, qrSvg, openMeetings, history, stats }) {
  const meetingCards = openMeetings.map((m) => `
    <a class="scan-cta reveal" href="/app/scan?meeting=${m.id}">
      <span class="scan-cta-icon">${icon('camera', 24)}</span>
      <span class="scan-cta-body">
        <strong>${esc(m.title)}</strong>
        <small>${esc(fmt.longDate(m.meeting_date))}${m.meeting_time ? ` · ${esc(fmt.clock(`${m.meeting_date}T${m.meeting_time}:00`))}` : ''}</small>
      </span>
      <span class="scan-cta-go">${icon('chevron', 18)}</span>
    </a>`).join('');

  const historyRows = history.slice(0, 5).map((h) => `
    <li class="list-row static">
      <span class="list-icon tone-green">${icon('check', 16)}</span>
      <span class="list-main">
        <strong>${esc(h.title)}</strong>
        <small>${esc(fmt.longDate(h.meeting_date))}</small>
      </span>
      <span class="pill">${esc(fmt.clock(h.created_at))}</span>
    </li>`).join('');

  return `${pageHead({
    eyebrow: 'كودي',
    title: `أهلاً ${esc(person ? person.name : user.username)}`,
    sub: 'الكود ده هو حضورك — اعرضه على الكاميرا في أي اجتماع.',
    actions: `<a class="btn btn-primary" href="/app/scan">${icon('camera', 18)} تسجيل الحضور</a>
      <button class="btn btn-ghost btn-sm" data-pw-self>${icon('settings', 16)} تغيير كلمة المرور</button>`,
  })}
  <section class="qr-hero">
    <div class="qr-hero-card reveal">
      <div class="qr-hero-top">
        <span class="chip chip-gold">${icon('qr', 14)} كود الحضور</span>
        <span class="chip chip-muted" dir="ltr">${esc(person ? person.code : '')}</span>
      </div>
      <div class="qr-hero-qr" data-qr-hero>${qrSvg}</div>
      <h2>${esc(person ? person.name : '')}</h2>
      <p class="muted">${esc(person && person.group_name ? person.group_name : '')}</p>
      <div class="qr-hero-actions">
        <a class="btn btn-soft btn-sm" href="/qr/${esc(person ? person.code : '')}.png?size=900" download>${icon('download', 16)} تحميل</a>
        <a class="btn btn-ghost btn-sm" href="/app/print" target="_blank">${icon('print', 16)} طباعة</a>
      </div>
    </div>
    <div class="qr-hero-side">
      <div class="stats-grid stats-2">
        ${statCard({ icon: 'check', label: 'مرات الحضور', value: stats.total })}
        ${statCard({ icon: 'sparkle', label: 'آخر 30 يوم', value: stats.last30, tone: 'gold' })}
      </div>
      <div class="card">
        <div class="card-head"><h2>اجتماعات مفتوحة</h2></div>
        ${meetingCards || `<p class="muted pad">مفيش اجتماع مفتوح حاليًا. استنى المسؤول يفتح اجتماع.</p>`}
      </div>
      <div class="card">
        <div class="card-head">
          <h2>آخر حضور</h2>
          <a class="link" href="/app/history">الكل ${icon('chevron', 14)}</a>
        </div>
        <ul class="list">${historyRows || '<li class="muted pad">لسه مسجلتش حضور.</li>'}</ul>
      </div>
    </div>
  </section>`;
}

/* ---------------------------------------------------------------- user scan */
function userScan({ user, person, meetings, activeMeeting, qrSvg }) {
  const options = meetings.map((m) => `<option value="${m.id}" ${activeMeeting && activeMeeting.id === m.id ? 'selected' : ''}>${esc(m.title)} — ${esc(fmt.shortDate(m.meeting_date))}</option>`).join('');
  return `${pageHead({
    eyebrow: 'تسجيل الحضور',
    title: 'امسح كودك',
    sub: 'اختار الاجتماع، وبعدين قرّب الكود من الكاميرا.',
    actions: `<a class="btn btn-soft" href="/app">${icon('qr', 18)} كودي</a>`,
  })}
  ${meetings.length ? '' : `<div class="card">${emptyState({ icon: 'calendar', title: 'مفيش اجتماع مفتوح دلوقتي', text: 'المسؤول لسه مفتحش اجتماع للحضور. جرّب تاني بعد شوية.' })}</div>`}
  <section class="scan-layout ${meetings.length ? '' : 'is-empty'}">
    <div class="card scanner-card">
      <label class="field">
        <span>الاجتماع</span>
        <select data-kiosk-meeting data-self-scan>${options}</select>
      </label>
      <div class="scanner" data-scanner data-endpoint="/api/scan">
        <video data-scanner-video playsinline muted></video>
        <div class="scanner-frame"><span class="scan-line"></span></div>
        <div class="scanner-flash" data-scan-flash hidden></div>
        <div class="scanner-overlay" data-scanner-status>اضغط "تشغيل الكاميرا"</div>
      </div>
      <div class="scanner-actions">
        <button class="btn btn-primary btn-block btn-lg" data-scanner-start>${icon('camera', 20)} تشغيل الكاميرا</button>
        <label class="btn btn-soft btn-block">
          ${icon('qr', 18)} امسح من صورة
          <input type="file" accept="image/*" data-scanner-upload hidden>
        </label>
      </div>
      <form class="manual-code" data-scanner-manual>
        <input name="code" placeholder="أو اكتب كودك" dir="ltr" autocomplete="off">
        <button class="btn btn-soft" type="submit">تحضير</button>
      </form>
      <div class="scan-result" data-scan-result hidden></div>
    </div>
    <div class="card mini-qr-card">
      <div class="card-head"><h2>كودك السريع</h2></div>
      <div class="mini-qr" data-qr-hero>${qrSvg}</div>
      <p class="muted small center">${esc(person ? person.name : '')}</p>
    </div>
  </section>
  ${passwordModal()}
  <script>window.__KIOSK_MEETING__ = ${activeMeeting ? activeMeeting.id : 'null'};</script>`;
}

/* ------------------------------------------------------------- user history */
function userHistory({ person, rows }) {
  const list = rows.map((r) => `
    <li class="list-row static">
      <span class="list-icon tone-green">${icon('check', 16)}</span>
      <span class="list-main">
        <strong>${esc(r.title)}</strong>
        <small>${esc(fmt.longDate(r.meeting_date))}${r.location ? ` · ${esc(r.location)}` : ''}</small>
      </span>
      <span class="pill">${esc(fmt.clock(r.created_at))}</span>
    </li>`).join('');
  return `${pageHead({ eyebrow: 'سجلي', title: 'سجل حضوري', sub: `${rows.length} مرة حضور مسجلة` })}
  <div class="card">
    <ul class="list">${list || '<li class="muted pad">لسه مفيش حضور مسجل.</li>'}</ul>
  </div>`;
}

/* ------------------------------------------------------------ public card */
function personPublic({ person, settings }) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(person.name)} · ${esc(settings.church_name)}</title>
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/app.css">
</head>
<body class="public-body">
<div class="public-card reveal">
  <span class="auth-mark">${icon('qr', 26)}</span>
  <p class="eyebrow">${esc(settings.church_name)}</p>
  <h1>${esc(person.name)}</h1>
  <p class="muted">${esc(person.group_name || '')}</p>
  <div class="chip chip-ok big">${icon('check', 16)} كود حضور سليم</div>
  <p class="muted small">اعرض الكود ده على كاميرا الحضور في الاجتماع.</p>
  <a class="btn btn-primary btn-block" href="/user/login">دخول المخدومين</a>
</div>
</body>
</html>`;
}

function userPrint({ person, qrSvg, settings }) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>كود ${esc(person.name)}</title>
<link rel="stylesheet" href="/css/app.css">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;900&display=swap" rel="stylesheet">
</head>
<body class="print-body">
<div class="print-toolbar no-print">
  <span>كود الحضور — ${esc(person.name)}</span>
  <button class="btn btn-primary" onclick="window.print()">${icon('print', 18)} طباعة</button>
  <a class="btn btn-ghost" href="/app">رجوع</a>
</div>
<div class="print-sheet single">
  <div class="print-card">
    <div class="pc-church">${esc(settings.church_name)}</div>
    <div class="pc-qr">${qrSvg}</div>
    <div class="pc-name">${esc(person.name)}</div>
    <div class="pc-meta">${esc(person.group_name || '')}</div>
    <div class="pc-code" dir="ltr">${esc(person.code)}</div>
    <div class="pc-foot">امسح الكود لتسجيل الحضور</div>
  </div>
</div>
</body>
</html>`;
}

module.exports = { userHome, userScan, userHistory, personPublic, userPrint };
