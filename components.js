'use strict';
const { esc, icon, initials } = require('../html.js');

function pageHead({ eyebrow = '', title, sub = '', actions = '' }) {
  return `<header class="page-head reveal">
  <div class="page-head-text">
    ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}
    <h1>${title}</h1>
    ${sub ? `<p class="sub">${esc(sub)}</p>` : ''}
  </div>
  ${actions ? `<div class="head-actions">${actions}</div>` : ''}
</header>`;
}

function statCard({ icon: iconName, label, value, hint = '', tone = 'green' }) {
  return `<article class="stat-card tone-${tone} reveal">
  <span class="stat-icon">${icon(iconName, 22)}</span>
  <div class="stat-body">
    <span class="stat-value">${esc(value)}</span>
    <span class="stat-label">${esc(label)}</span>
    ${hint ? `<span class="stat-hint">${hint}</span>` : ''}
  </div>
</article>`;
}

function avatar(name, size = '') {
  return `<span class="avatar ${size}">${esc(initials(name))}</span>`;
}

function statusChip(status) {
  if (status === 'open') return `<span class="chip chip-live"><i class="dot"></i> مفتوح</span>`;
  if (status === 'closed') return `<span class="chip chip-muted">مغلق</span>`;
  return `<span class="chip chip-muted">${esc(status)}</span>`;
}

function kindChip(kind) {
  if (!kind) return '';
  return `<span class="chip chip-gold">${esc(kind)}</span>`;
}

function emptyState({ icon: iconName = 'sparkle', title, text = '', action = '' }) {
  return `<div class="empty reveal">
  <span class="empty-icon">${icon(iconName, 30)}</span>
  <h3>${esc(title)}</h3>
  ${text ? `<p>${esc(text)}</p>` : ''}
  ${action}
</div>`;
}

function progress(value, max) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return `<div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>`;
}

module.exports = { pageHead, statCard, avatar, statusChip, kindChip, emptyState, progress };
