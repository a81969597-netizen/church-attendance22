'use strict';
const { esc, icon } = require('../html.js');

const APP_NAME = 'حضور';

function navFor(user) {
  if (!user) return [];
  if (user.role === 'admin') {
    return [
      { key: 'dashboard', href: '/admin', label: 'الرئيسية', icon: 'dashboard' },
      { key: 'people', href: '/admin/people', label: 'المخدومون', icon: 'people' },
      { key: 'meetings', href: '/admin/meetings', label: 'الاجتماعات', icon: 'calendar' },
      { key: 'reports', href: '/admin/reports', label: 'التقارير', icon: 'report' },
      { key: 'scan', href: '/admin/scan', label: 'الكشك', icon: 'scan' },
      { key: 'settings', href: '/admin/settings', label: 'الإعدادات', icon: 'settings' },
    ];
  }
  return [
    { key: 'home', href: '/app', label: 'كودي', icon: 'qr' },
    { key: 'scan', href: '/app/scan', label: 'تحضير', icon: 'scan' },
    { key: 'history', href: '/app/history', label: 'سجلي', icon: 'clock' },
  ];
}

function shell({ title, user, active, settings, body, bodyClass = '', flash = null, extraHead = '', extraScripts = '' }) {
  const nav = navFor(user);
  const churchName = settings.church_name || 'الكنيسة';
  const sidebarNav = nav.map((item) => `
      <a class="nav-item ${active === item.key ? 'is-active' : ''}" href="${item.href}">
        ${icon(item.icon, 21)}
        <span>${esc(item.label)}</span>
      </a>`).join('');

  const bottomNav = nav.slice(0, 5).map((item) => `
      <a class="tabbar-item ${active === item.key ? 'is-active' : ''}" href="${item.href}">
        ${icon(item.icon, 22)}
        <span>${esc(item.label)}</span>
      </a>`).join('');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b3b2e">
<title>${esc(title)} · ${esc(churchName)}</title>
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/app.css">
${extraHead}
</head>
<body class="${esc(bodyClass)}">
<div class="shell">
  <aside class="sidebar">
    <a class="brand" href="${user.role === 'admin' ? '/admin' : '/app'}">
      <span class="brand-mark">${icon('qr', 22)}</span>
      <span class="brand-text">
        <strong>${esc(APP_NAME)}</strong>
        <small>${esc(churchName)}</small>
      </span>
    </a>
    <nav class="side-nav">${sidebarNav}</nav>
    <div class="side-foot">
      <div class="user-chip">
        <span class="avatar">${esc((user.display_name || user.username || '؟').slice(0, 2))}</span>
        <span class="user-chip-text">
          <strong>${esc(user.display_name || user.username)}</strong>
          <small>${user.role === 'admin' ? 'مسؤول النظام' : 'مخدوم'}</small>
        </span>
      </div>
      <form method="post" action="/logout" class="logout-form">
        <button class="btn btn-ghost btn-sm" type="submit">${icon('logout', 18)} خروج</button>
      </form>
    </div>
  </aside>
  <main class="content">
    ${body}
  </main>
</div>
<nav class="tabbar">${bottomNav}</nav>
${flash ? `<div class="toast toast-${flash.type}" data-autohide>${icon(flash.type === 'error' ? 'close' : 'check', 18)}<span>${esc(flash.message)}</span></div>` : ''}
<script src="/js/app.js" defer></script>
${extraScripts}
</body>
</html>`;
}

function authPage({ mode, settings, error = '', bodyClass = '' }) {
  const isAdmin = mode === 'admin';
  const churchName = settings.church_name || 'الكنيسة';
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b3b2e">
<title>${isAdmin ? 'دخول المسؤول' : 'دخول المخدوم'} · ${esc(churchName)}</title>
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/app.css">
</head>
<body class="auth-body ${esc(bodyClass)}">
<div class="auth-split">
  <section class="auth-panel">
    <a class="auth-back" href="/">${icon('chevron', 18)} رجوع</a>
    <div class="auth-card reveal">
      <div class="auth-head">
        <span class="auth-mark">${icon(isAdmin ? 'settings' : 'qr', 26)}</span>
        <h1>${isAdmin ? 'دخول المسؤول' : 'دخول المخدوم'}</h1>
        <p>${isAdmin ? 'لوحة إدارة الحضور والاجتماعات' : 'شوف كودك وسجّل حضورك'}</p>
      </div>
      <form method="post" action="/api/login" class="form" data-ajax-login data-mode="${mode}">
        <input type="hidden" name="mode" value="${mode}">
        <label class="field">
          <span>اسم المستخدم</span>
          <input name="username" autocomplete="username" required autofocus placeholder="${isAdmin ? 'admin' : 'user'}">
        </label>
        <label class="field">
          <span>كلمة المرور</span>
          <input name="password" type="password" autocomplete="current-password" required placeholder="••••••••">
        </label>
        <div class="form-error" data-login-error ${error ? '' : 'hidden'}>${esc(error)}</div>
        <button class="btn btn-primary btn-block btn-lg" type="submit">دخول</button>
      </form>
      <p class="auth-alt">
        ${isAdmin ? 'مخدوم؟ <a href="/user/login">دخول المخدومين</a>' : 'مسؤول؟ <a href="/login">دخول المسؤول</a>'}
      </p>
    </div>
  </section>
  <section class="auth-art">
    <div class="art-glow"></div>
    <div class="art-grid"></div>
    <div class="art-content">
      <span class="art-badge">${icon('sparkle', 16)} نظام الحضور بالكيو آر</span>
      <h2>${esc(churchName)}</h2>
      <p class="art-sub">${esc(settings.church_subtitle || 'حضور الاجتماعات')}</p>
      <div class="art-card">
        <div class="art-qr">${qrMiniPattern()}</div>
        <div>
          <strong>امسح كودك</strong>
          <small>وسجّل حضورك في ثانية</small>
        </div>
      </div>
    </div>
  </section>
</div>
<script src="/js/app.js" defer></script>
</body>
</html>`;
}

/** Decorative QR-like pattern for the login artwork. */
function qrMiniPattern() {
  const cells = [];
  const size = 9;
  let seed = 7;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const finder = (r < 3 && c < 3) || (r < 3 && c > size - 4) || (r > size - 4 && c < 3);
      const on = finder ? !(r === 1 && c === 1) && !(r === 1 && c === size - 2) && !(r === size - 2 && c === 1) : seed % 3 === 0;
      if (on) cells.push(`<rect x="${c}" y="${r}" width="1" height="1"/>`);
    }
  }
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-hidden="true"><g fill="currentColor">${cells.join('')}</g></svg>`;
}

module.exports = { shell, authPage, navFor };
