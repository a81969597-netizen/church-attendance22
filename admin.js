'use strict';
const { esc, icon, initials } = require('../html.js');
const fmt = require('../format.js');
const { pageHead, statCard, avatar, statusChip, kindChip, emptyState, progress } = require('./components.js');

/* ------------------------------------------------------------------ dashboard */
function dashboard({ user, settings, stats, chart, openMeetings, recentReports, todayMeetings }) {
  const chartMax = Math.max(1, ...chart.map((c) => c.roster || 1));
  const bars = chart.length
    ? chart.map((c) => {
        const h = c.present > 0 ? Math.max(6, Math.round((c.present / chartMax) * 100)) : 0;
        return `<div class="bar-col" title="${esc(c.label)} — ${c.present}/${c.roster}">
          <span class="bar-value">${c.present}</span>
          <div class="bar-track"><span class="bar-fill" style="height:${h}%"></span></div>
          <span class="bar-label">${esc(c.short)}</span>
        </div>`;
      }).join('')
    : `<p class="muted">لا يوجد سجل اجتماعات بعد.</p>`;

  const openCards = openMeetings.length
    ? openMeetings.map((m) => `
      <a class="live-card" href="/admin/meetings/${m.id}">
        <div class="live-head">
          <span class="chip chip-live"><i class="dot"></i> جارٍ الآن</span>
          <span class="muted small">${esc(fmt.clock(m.meeting_time ? `${m.meeting_date}T${m.meeting_time}:00` : m.meeting_date))}</span>
        </div>
        <h3>${esc(m.title)}</h3>
        <p class="muted small">${esc(fmt.longDate(m.meeting_date))}${m.location ? ` · ${esc(m.location)}` : ''}</p>
        <div class="live-stats">
          <span><strong>${m.presentCount}</strong> حاضر</span>
          <span class="muted">من ${m.rosterCount}</span>
        </div>
        ${progress(m.presentCount, m.rosterCount)}
        <span class="live-cta">متابعة الحضور ${icon('chevron', 16)}</span>
      </a>`).join('')
    : `<div class="empty slim">
        <span class="empty-icon">${icon('calendar', 26)}</span>
        <h3>مفيش اجتماع مفتوح دلوقتي</h3>
        <p>افتح اجتماع جديد علشان المخدومين يقدروا يسجلوا حضورهم.</p>
        <button class="btn btn-primary" data-modal-open="new-meeting">${icon('plus', 18)} إنشاء اجتماع</button>
      </div>`;

  const reportRows = recentReports.length
    ? recentReports.map((r) => `
      <a class="list-row" href="/admin/reports/${r.id}">
        <span class="list-icon tone-gold">${icon('report', 18)}</span>
        <span class="list-main">
          <strong>${esc(r.title)}</strong>
          <small>${esc(fmt.longDate(r.meeting_date))} · أُرسل ${esc(fmt.relative(r.sent_at))}</small>
          ${r.names && r.names.length
            ? `<small class="names-line">${esc(r.names.slice(0, 4).join('، '))}${r.names.length > 4 ? ` +${r.names.length - 4}` : ''}</small>`
            : ''}
        </span>
        <span class="list-meta">
          <span class="pill">${r.present_count} حاضر</span>
          <span class="pill pill-muted">${r.absent_count} غائب</span>
        </span>
        ${icon('chevron', 16, 'muted')}
      </a>`).join('')
    : `<p class="muted">لسه مفيش تقارير مُرسلة.</p>`;

  return `${pageHead({
    eyebrow: 'لوحة التحكم',
    title: `أهلاً ${esc(user.display_name || 'بك')}`,
    sub: `${fmt.todayLong()} — نظرة سريعة على حضور الخدمة`,
    actions: `<button class="btn btn-primary" data-modal-open="new-person">${icon('plus', 18)} إضافة مخدوم</button>
      <button class="btn btn-soft" data-modal-open="new-meeting">${icon('calendar', 18)} اجتماع جديد</button>`,
  })}
  <section class="stats-grid">
    ${statCard({ icon: 'people', label: 'عدد المخدومين', value: stats.people, hint: `<span class="up">${stats.activePeople} نشط</span>` })}
    ${statCard({ icon: 'calendar', label: 'الاجتماعات', value: stats.meetings, hint: `${stats.openCount} مفتوح الآن`, tone: 'ink' })}
    ${statCard({ icon: 'check', label: 'حضور اليوم', value: stats.todayPresent, hint: `من ${stats.todayRoster} متوقع`, tone: 'gold' })}
    ${statCard({ icon: 'report', label: 'متوسط الحضور', value: `${stats.attendanceRate}%`, hint: 'آخر 5 اجتماعات', tone: 'teal' })}
  </section>

  <section class="grid-2">
    <div class="card">
      <div class="card-head">
        <h2>الاجتماعات المفتوحة</h2>
        <a class="link" href="/admin/meetings">كل الاجتماعات ${icon('chevron', 14)}</a>
      </div>
      <div class="live-list">${openCards}</div>
    </div>
    <div class="card">
      <div class="card-head">
        <h2>منحنى الحضور</h2>
        <span class="muted small">آخر ${chart.length} اجتماع</span>
      </div>
      <div class="chart">${bars}</div>
    </div>
  </section>

  <section class="card">
    <div class="card-head">
      <h2>آخر التقارير المُرسلة</h2>
      <a class="link" href="/admin/reports">كل التقارير ${icon('chevron', 14)}</a>
    </div>
    <div class="list">${reportRows}</div>
  </section>

  ${newPersonModal()}
  ${newMeetingModal()}`;
}

/* --------------------------------------------------------------------- people */
function peoplePage({ people, groups, q, group }) {
  const rows = people.map((p) => `
    <li class="person-row" data-person-row data-name="${esc(p.name)}" data-group="${esc(p.group_name || '')}">
      ${avatar(p.name)}
      <div class="person-main">
        <strong>${esc(p.name)}</strong>
        <div class="person-sub">
          ${p.group_name ? `<span class="chip chip-muted">${esc(p.group_name)}</span>` : ''}
          <code class="code-chip">${esc(p.code)}</code>
        </div>
      </div>
      <span class="person-phone hide-sm">${p.phone ? esc(p.phone) : '—'}</span>
      <div class="cell-actions">
        <button class="icon-btn" title="عرض الكود" data-qr-open data-person='${esc(JSON.stringify({ id: p.id, name: p.name, code: p.code, group: p.group_name || '' }))}'>${icon('qr', 18)}</button>
        <button class="icon-btn" title="تعديل" data-person-edit data-person='${esc(JSON.stringify({ id: p.id, name: p.name, phone: p.phone || '', group: p.group_name || '', notes: p.notes || '' }))}'>${icon('edit', 18)}</button>
        <button class="icon-btn danger" title="حذف" data-person-delete="${p.id}" data-person-name="${esc(p.name)}">${icon('trash', 18)}</button>
      </div>
    </li>`).join('');

  const groupChips = ['', ...groups].map((g) => `
    <a class="chip-filter ${group === g ? 'is-active' : ''}" href="/admin/people${g ? `?group=${encodeURIComponent(g)}` : ''}">${g ? esc(g) : 'الكل'}</a>`).join('');

  return `${pageHead({
    eyebrow: 'المخدومون',
    title: 'قائمة المخدومين',
    sub: `${people.length} مخدوم — لكل واحد كود كيو آر خاص بيه`,
    actions: `<a class="btn btn-soft" href="/admin/people/print${group ? `?group=${encodeURIComponent(group)}` : ''}" target="_blank">${icon('print', 18)} طباعة الكروت</a>
      <button class="btn btn-primary" data-modal-open="new-person">${icon('plus', 18)} إضافة مخدوم</button>`,
  })}
  <div class="toolbar card">
    <label class="search">
      ${icon('search', 18)}
      <input type="search" placeholder="ابحث بالاسم أو الكود..." data-table-search>
    </label>
    <div class="chip-row">${groupChips}</div>
  </div>
  <div class="card">
    ${people.length
      ? `<ul class="person-list">${rows}</ul>`
      : emptyState({ icon: 'people', title: 'لسه مفيش مخدومين', text: 'ابدأ بإضافة أول مخدوم، والنظام هيعمل له كود كيو آر تلقائيًا.' })}
  </div>
  ${newPersonModal()}
  ${qrModal()}`;
}

function newPersonModal(person = null) {
  const editing = Boolean(person);
  return `<div class="modal" id="modal-new-person" data-modal="new-person" hidden>
  <div class="modal-card">
    <div class="modal-head">
      <h2>${editing ? 'تعديل بيانات' : 'إضافة مخدوم جديد'}</h2>
      <button class="icon-btn" data-modal-close>${icon('close', 18)}</button>
    </div>
    <form class="form" data-person-form>
      <input type="hidden" name="id" value="${editing ? person.id : ''}">
      <label class="field">
        <span>الاسم بالكامل</span>
        <input name="name" required placeholder="مثال: مريم سمير" value="${editing ? esc(person.name) : ''}">
      </label>
      <div class="field-row">
        <label class="field">
          <span>الموبايل (اختياري)</span>
          <input name="phone" inputmode="tel" placeholder="01xxxxxxxxx" value="${editing ? esc(person.phone) : ''}">
        </label>
        <label class="field">
          <span>المجموعة</span>
          <select name="group">
            ${['ثانوي', 'إعدادي', 'خدمة', 'ابتدائي', 'جامعة', 'أخرى'].map((g) => `<option ${editing && person.group === g ? 'selected' : ''}>${g}</option>`).join('')}
          </select>
        </label>
      </div>
      <label class="field">
        <span>ملاحظات (اختياري)</span>
        <input name="notes" placeholder="أي ملاحظة عن المخدوم" value="${editing ? esc(person.notes) : ''}">
      </label>
      <p class="hint">${icon('qr', 16)} هيتولّد كود كيو آر خاص بالمخدوم تلقائيًا بعد الحفظ.</p>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-modal-close>إلغاء</button>
        <button type="submit" class="btn btn-primary">حفظ</button>
      </div>
    </form>
  </div>
</div>`;
}

function qrModal() {
  return `<div class="modal" id="modal-qr" data-modal="qr" hidden>
  <div class="modal-card qr-modal">
    <div class="modal-head">
      <h2>كود المخدوم</h2>
      <button class="icon-btn" data-modal-close>${icon('close', 18)}</button>
    </div>
    <div class="qr-preview">
      <div class="qr-box" data-qr-target></div>
      <h3 data-qr-name></h3>
      <p class="code-line">الكود: <code data-qr-code></code></p>
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-modal-close>إغلاق</button>
      <a class="btn btn-soft" data-qr-png href="#" download>${icon('download', 18)} تحميل PNG</a>
      <a class="btn btn-primary" data-qr-print href="#" target="_blank">${icon('print', 18)} طباعة</a>
    </div>
  </div>
</div>`;
}

/* ------------------------------------------------------------------- meetings */
function meetingsPage({ meetings, openMeetings }) {
  const cards = meetings.map((m) => `
    <article class="meeting-card reveal ${m.status === 'open' ? 'is-open' : ''}">
      <div class="meeting-date">
        <span class="md-day">${esc(String(new Date(`${m.meeting_date}T12:00:00`).getDate()))}</span>
        <span class="md-month">${esc(fmt.shortDate(m.meeting_date).split(' ').slice(-1)[0])}</span>
      </div>
      <div class="meeting-body">
        <div class="meeting-top">
          <h3>${esc(m.title)}</h3>
          ${kindChip(m.kind)}
          ${statusChip(m.status)}
        </div>
        <p class="muted small">${esc(fmt.longDate(m.meeting_date))}${m.meeting_time ? ` · ${esc(fmt.clock(`${m.meeting_date}T${m.meeting_time}:00`))}` : ''}${m.location ? ` · ${esc(m.location)}` : ''}</p>
        <div class="meeting-metrics">
          <span><strong>${m.presentCount}</strong> حاضر</span>
          <span class="muted">/ ${m.rosterCount} متوقع</span>
          ${m.reportId ? `<span class="chip chip-gold">تقرير مُرسل</span>` : ''}
        </div>
        ${progress(m.presentCount, m.rosterCount)}
      </div>
      <div class="meeting-actions">
        <a class="btn btn-soft btn-sm" href="/admin/meetings/${m.id}">${icon('chevron', 16)} فتح</a>
        ${m.status === 'open' ? `<a class="btn btn-primary btn-sm" href="/admin/scan?meeting=${m.id}">${icon('scan', 16)} مسح</a>` : ''}
      </div>
    </article>`).join('');

  return `${pageHead({
    eyebrow: 'الاجتماعات',
    title: 'الاجتماعات',
    sub: `${meetings.length} اجتماع · ${openMeetings} مفتوح الآن`,
    actions: `<button class="btn btn-primary" data-modal-open="new-meeting">${icon('plus', 18)} اجتماع جديد</button>`,
  })}
  <div class="meeting-list">
    ${cards || emptyState({ icon: 'calendar', title: 'مفيش اجتماعات', text: 'أنشئ أول اجتماع وحدد المخدومين المتوقعين.' })}
  </div>
  ${newMeetingModal()}`;
}

function newMeetingModal() {
  return `<div class="modal" id="modal-new-meeting" data-modal="new-meeting" hidden>
  <div class="modal-card">
    <div class="modal-head">
      <h2>اجتماع جديد</h2>
      <button class="icon-btn" data-modal-close>${icon('close', 18)}</button>
    </div>
    <form class="form" data-meeting-form>
      <label class="field">
        <span>عنوان الاجتماع</span>
        <input name="title" required placeholder="مثال: اجتماع ثانوي" value="اجتماع ثانوي">
      </label>
      <div class="field-row">
        <label class="field">
          <span>النوع</span>
          <select name="kind">
            ${['ثانوي', 'إعدادي', 'خدمة', 'ابتدائي', 'جامعة', 'قداس', 'أخرى'].map((g) => `<option ${g === 'ثانوي' ? 'selected' : ''}>${g}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>التاريخ</span>
          <input name="date" type="date" required value="${esc(require('../db.js').todayISO())}">
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>الوقت</span>
          <input name="time" type="time" value="18:30">
        </label>
        <label class="field">
          <span>المكان</span>
          <input name="location" placeholder="قاعة الكنيسة">
        </label>
      </div>
      <label class="field">
        <span>ملاحظات (اختياري)</span>
        <input name="notes" placeholder="موضوع الاجتماع">
      </label>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-modal-close>إلغاء</button>
        <button type="submit" class="btn btn-primary">إنشاء وفتح</button>
      </div>
    </form>
  </div>
</div>`;
}

/* -------------------------------------------------------------- meeting detail */
function meetingDetail({ meeting, present, absent, roster, assignedCount, presentCount, absentCount, rosterCount, rate, report, allPeople, assignedIds }) {
  const presentRows = present.map((p) => `
    <li class="attendee">
      ${avatar(p.name)}
      <div class="attendee-main">
        <strong>${esc(p.name)}</strong>
        <small>${esc(p.group_name || '')}</small>
      </div>
      <span class="attendee-meta">
        <span class="chip chip-ok">${icon('check', 14)} ${p.method === 'manual' ? 'يدوي' : 'مسح'}</span>
        <small class="muted">${esc(fmt.clock(p.at))}</small>
      </span>
      <button class="icon-btn danger" title="إلغاء الحضور" data-unmark="${p.id}">${icon('close', 16)}</button>
    </li>`).join('');

  const absentRows = absent.map((p) => `
    <li class="attendee is-absent">
      ${avatar(p.name)}
      <div class="attendee-main">
        <strong>${esc(p.name)}</strong>
        <small>${esc(p.group_name || '')}</small>
      </div>
      <button class="btn btn-ghost btn-sm" data-mark="${p.id}">${icon('check', 16)} تحضير</button>
    </li>`).join('');

  const assignList = allPeople.map((p) => `
    <label class="check-row">
      <input type="checkbox" name="personIds" value="${p.id}" ${assignedIds.includes(p.id) ? 'checked' : ''}>
      <span class="check-name">${esc(p.name)}</span>
      <span class="muted small">${esc(p.group_name || '')}</span>
    </label>`).join('');

  const unassignedNote = assignedCount === 0
    ? `<p class="hint warn">${icon('sparkle', 16)} مفيش قائمة محددة للاجتماع، فالحساب بيشمل كل المخدومين النشطين (${allPeople.length}).</p>`
    : '';

  return `${pageHead({
    eyebrow: fmt.longDate(meeting.meeting_date),
    title: esc(meeting.title),
    sub: `${meeting.meeting_time ? fmt.clock(`${meeting.meeting_date}T${meeting.meeting_time}:00`) : ''}${meeting.location ? ` · ${meeting.location}` : ''} ${meeting.notes ? ` · ${meeting.notes}` : ''}`,
    actions: `<a class="btn btn-soft" href="/admin/scan?meeting=${meeting.id}">${icon('scan', 18)} مسح مباشر</a>
      <a class="btn btn-soft" href="/admin/meetings/${meeting.id}/print" target="_blank">${icon('print', 18)} طباعة</a>
      ${meeting.status === 'open'
        ? `<button class="btn btn-ghost" data-meeting-status="closed">${icon('close', 18)} إغلاق الاجتماع</button>`
        : `<button class="btn btn-ghost" data-meeting-status="open">${icon('calendar', 18)} إعادة الفتح</button>`}`,
  })}
  <section class="stats-grid stats-4">
    ${statCard({ icon: 'check', label: 'حاضر', value: presentCount })}
    ${statCard({ icon: 'close', label: 'غائب', value: absentCount, tone: 'gold' })}
    ${statCard({ icon: 'users', label: 'المتوقع', value: rosterCount, tone: 'ink' })}
    ${statCard({ icon: 'report', label: 'نسبة الحضور', value: `${rate}%`, tone: 'teal' })}
  </section>

  <section class="grid-2 wide-left">
    <div class="card">
      <div class="card-head">
        <h2>الحضور <span class="count-badge">${presentCount}</span></h2>
        ${statusChip(meeting.status)}
      </div>
      <div class="tabs" data-tabs>
        <button class="tab is-active" data-tab="present">حاضر (${presentCount})</button>
        <button class="tab" data-tab="absent">غائب (${absentCount})</button>
      </div>
      <ul class="attendee-list" data-tab-panel="present">
        ${presentRows || `<li class="muted pad">لسه محدش سجل حضور.</li>`}
      </ul>
      <ul class="attendee-list" data-tab-panel="absent" hidden>
        ${absentRows || `<li class="muted pad">كل المتوقعين حضروا</li>`}
      </ul>
      ${unassignedNote}
    </div>

    <div class="side-stack">
      <div class="card">
        <div class="card-head"><h2>تقرير الاجتماع</h2></div>
        ${report
          ? `<div class="report-done">
              <span class="chip chip-gold">${icon('check', 14)} مُرسل ${esc(fmt.relative(report.sent_at))}</span>
              <p class="muted small">التقرير اتأكد واترسل، وموجود في صفحة التقارير.</p>
              <a class="btn btn-soft btn-block" href="/admin/reports/${report.id}">عرض التقرير ${icon('chevron', 16)}</a>
              <button class="btn btn-ghost btn-block" data-report-send>إعادة إرسال تقرير محدّث</button>
            </div>`
          : `<p class="muted small">راجع الحضور والغياب، وبعدها أكّد التقرير وابعته.</p>
            <button class="btn btn-primary btn-block btn-lg" data-report-send ${meeting.status === 'open' ? 'data-needs-close="1"' : ''}>${icon('report', 18)} مراجعة وإرسال التقرير</button>
            ${meeting.status === 'open' ? `<p class="hint">${icon('sparkle', 14)} الأفضل تقفل الاجتماع الأول قبل إرسال التقرير.</p>` : ''}`}
      </div>

      <details class="card details-card">
        <summary>
          <span>قائمة المتوقعين (${assignedIds.length || 'الكل'})</span>
          ${icon('chevron', 16)}
        </summary>
        <form data-assign-form>
          <p class="muted small">اختار المخدومين المتوقع حضورهم في الاجتماع ده.</p>
          <div class="check-list">${assignList}</div>
          <button class="btn btn-soft btn-block" type="submit">حفظ القائمة</button>
        </form>
      </details>

      <div class="card">
        <div class="card-head"><h2>تحضير يدوي</h2></div>
        <label class="search">
          ${icon('search', 18)}
          <input type="search" placeholder="اكتب اسم المخدوم..." data-manual-search>
        </label>
        <div class="manual-results" data-manual-results></div>
      </div>
    </div>
  </section>
  <div class="modal" data-modal="confirm-report" hidden>
    <div class="modal-card">
      <div class="modal-head">
        <h2>تأكيد وإرسال التقرير</h2>
        <button class="icon-btn" data-modal-close>${icon('close', 18)}</button>
      </div>
      <p>هيتم إرسال تقرير <strong>${esc(meeting.title)}</strong> بتاريخ ${esc(fmt.longDate(meeting.meeting_date))}.</p>
      <div class="confirm-grid">
        <div><strong>${presentCount}</strong><span>حاضر</span></div>
        <div><strong>${absentCount}</strong><span>غائب</span></div>
        <div><strong>${rate}%</strong><span>النسبة</span></div>
      </div>
      <p class="muted small">بعد الإرسال التقرير هيظهر في لوحة التحكم وصفحة التقارير.</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-modal-close>رجوع</button>
        <button class="btn btn-primary" data-report-confirm>${icon('report', 18)} إرسال التقرير</button>
      </div>
    </div>
  </div>
  <script>window.__MEETING_ID__ = ${meeting.id}; window.__PEOPLE__ = ${JSON.stringify(allPeople.map((p) => ({ id: p.id, name: p.name, group: p.group_name || '' })))};</script>`;
}

/* -------------------------------------------------------------------- reports */
function reportsPage({ reports }) {
  const cards = reports.map((r) => `
    <a class="report-card reveal" href="/admin/reports/${r.id}">
      <div class="report-top">
        <span class="report-icon">${icon('report', 20)}</span>
        <div>
          <h3>${esc(r.title)}</h3>
          <p class="muted small">${esc(fmt.longDate(r.meeting_date))} · أُرسل ${esc(fmt.dateTime(r.sent_at))}</p>
        </div>
      </div>
      <div class="report-metrics">
        <span><strong>${r.present_count}</strong> حاضر</span>
        <span><strong>${r.absent_count}</strong> غائب</span>
        <span class="rate">${r.roster_count ? Math.round((r.present_count / r.roster_count) * 100) : 0}%</span>
      </div>
      <span class="report-link">عرض التفاصيل ${icon('chevron', 16)}</span>
    </a>`).join('');

  return `${pageHead({
    eyebrow: 'التقارير',
    title: 'تقارير الاجتماعات',
    sub: `${reports.length} تقرير مُرسل ومحفوظ`,
  })}
  <div class="report-grid">
    ${cards || emptyState({ icon: 'report', title: 'مفيش تقارير لسه', text: 'بعد أي اجتماع، راجع الحضور وأرسل التقرير وهيتحفظ هنا.' })}
  </div>`;
}

function reportDetail({ report, snapshot, meeting }) {
  const presentRows = (snapshot.present || []).map((p, i) => `
    <tr><td>${i + 1}</td><td>${esc(p.name)}</td><td class="hide-sm">${esc(p.group_name || '')}</td><td>${esc(fmt.clock(p.at))}</td><td class="hide-sm">${p.method === 'manual' ? 'يدوي' : 'كيو آر'}</td></tr>`).join('');
  const absentRows = (snapshot.absent || []).map((p, i) => `
    <tr><td>${i + 1}</td><td>${esc(p.name)}</td><td class="hide-sm">${esc(p.group_name || '')}</td><td>—</td><td class="hide-sm">غائب</td></tr>`).join('');

  return `${pageHead({
    eyebrow: 'تقرير مُرسل',
    title: esc(report.title),
    sub: `${fmt.longDate(report.meeting_date)} · أُرسل ${fmt.dateTime(report.sent_at)}`,
    actions: `<a class="btn btn-soft" href="/admin/reports">${icon('chevron', 16)} كل التقارير</a>
      <button class="btn btn-primary" onclick="window.print()">${icon('print', 18)} طباعة</button>`,
  })}
  <article class="report-doc card">
    <header class="report-doc-head">
      <div>
        <p class="eyebrow">تقرير حضور</p>
        <h2>${esc(report.title)}</h2>
        <p class="muted">${esc(fmt.longDate(report.meeting_date))}${meeting && meeting.location ? ` · ${esc(meeting.location)}` : ''}</p>
      </div>
      <div class="report-seal">
        <span>${report.roster_count ? Math.round((report.present_count / report.roster_count) * 100) : 0}%</span>
        <small>نسبة الحضور</small>
      </div>
    </header>
    <div class="report-summary">
      <div><strong>${report.present_count}</strong><span>حاضر</span></div>
      <div><strong>${report.absent_count}</strong><span>غائب</span></div>
      <div><strong>${report.roster_count}</strong><span>المتوقع</span></div>
    </div>
    <h3 class="section-title">الحاضرون (${report.present_count})</h3>
    <table class="table compact">
      <thead><tr><th>#</th><th>الاسم</th><th class="hide-sm">المجموعة</th><th>وقت الحضور</th><th class="hide-sm">الطريقة</th></tr></thead>
      <tbody>${presentRows || '<tr><td colspan="5" class="muted">لا يوجد</td></tr>'}</tbody>
    </table>
    <h3 class="section-title">الغائبون (${report.absent_count})</h3>
    <table class="table compact">
      <thead><tr><th>#</th><th>الاسم</th><th class="hide-sm">المجموعة</th><th>الحالة</th><th class="hide-sm"></th></tr></thead>
      <tbody>${absentRows || '<tr><td colspan="5" class="muted">لا يوجد</td></tr>'}</tbody>
    </table>
    <footer class="report-foot">
      <span>تم الإرسال بواسطة ${esc(report.created_by || 'admin')} — ${esc(fmt.dateTime(report.sent_at))}</span>
      <span class="sign">توقيع المسؤول: ____________________</span>
    </footer>
  </article>`;
}

function passwordModal() {
  return `<div class="modal" data-modal="password" hidden>
  <div class="modal-card">
    <div class="modal-head"><h2>تغيير كلمة المرور</h2><button class="icon-btn" data-modal-close>${icon('close', 18)}</button></div>
    <form class="form" data-pw-form>
      <p class="muted small">الحساب: <strong data-pw-target></strong></p>
      <label class="field" data-pw-current hidden><span>كلمة المرور الحالية</span><input name="current" type="password" autocomplete="current-password"></label>
      <label class="field"><span>كلمة المرور الجديدة</span><input name="password" type="password" required minlength="6" autocomplete="new-password" placeholder="6 أحرف على الأقل"></label>
      <label class="field"><span>تأكيد كلمة المرور</span><input name="confirm" type="password" required minlength="6" autocomplete="new-password"></label>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-modal-close>إلغاء</button>
        <button class="btn btn-primary" type="submit">حفظ كلمة المرور</button>
      </div>
    </form>
  </div>
</div>`;
}

/* ------------------------------------------------------------------- settings */
function settingsPage({ settings, users, baseUrl }) {
  const userRows = users.map((u) => `
    <tr>
      <td><strong>${esc(u.username)}</strong> <span class="chip ${u.role === 'admin' ? 'chip-gold' : 'chip-muted'}">${u.role === 'admin' ? 'مسؤول' : 'مخدوم'}</span></td>
      <td class="hide-sm">${esc(u.display_name || '—')}</td>
      <td class="cell-actions">
        <button class="icon-btn" title="تغيير كلمة المرور" data-pw-open data-pw-id="${u.id}" data-pw-name="${esc(u.username)}">${icon('edit', 18)}</button>
        ${u.role === 'admin' ? '' : `<button class="icon-btn danger" title="حذف الحساب" data-user-delete="${u.id}" data-user-name="${esc(u.username)}">${icon('trash', 18)}</button>`}
      </td>
    </tr>`).join('');

  return `${pageHead({ eyebrow: 'الإعدادات', title: 'الإعدادات', sub: 'بيانات الكنيسة، الحسابات، وروابط التشغيل' })}
  <section class="grid-2">
    <div class="card">
      <div class="card-head"><h2>بيانات الكنيسة</h2></div>
      <form class="form" data-settings-form>
        <label class="field"><span>اسم الكنيسة</span><input name="church_name" value="${esc(settings.church_name)}" required></label>
        <label class="field"><span>وصف مختصر</span><input name="church_subtitle" value="${esc(settings.church_subtitle || '')}"></label>
        <label class="field"><span>اسم الكاهن / المسؤول</span><input name="priest_name" value="${esc(settings.priest_name || '')}"></label>
        <label class="field"><span>رابط الموقع العام (للأكواد)</span><input name="base_url" dir="ltr" placeholder="https://attendance.example.com" value="${esc(settings.base_url || '')}"></label>
        <p class="hint">${icon('qr', 16)} الرابط الحالي المستخدم: <code dir="ltr">${esc(baseUrl)}</code></p>
        <button class="btn btn-primary">حفظ الإعدادات</button>
      </form>
    </div>
    <div class="card">
      <div class="card-head">
        <h2>حسابات الدخول</h2>
        <button class="btn btn-soft btn-sm" data-modal-open="new-user">${icon('plus', 16)} حساب جديد</button>
      </div>
      <table class="table compact">
        <thead><tr><th>المستخدم</th><th class="hide-sm">الاسم</th><th></th></tr></thead>
        <tbody>${userRows}</tbody>
      </table>
      <div class="danger-zone">
        <h3>منطقة الخطر</h3>
        <p class="muted small">حذف كل المخدومين والاجتماعات والتقارير والبدء من جديد (الحسابات هتفضل موجودة).</p>
        <button class="btn btn-danger btn-sm" data-reset-data>${icon('trash', 16)} تصفير البيانات</button>
      </div>
    </div>
  </section>
  ${passwordModal()}
  <div class="modal" data-modal="new-user" hidden>
    <div class="modal-card">
      <div class="modal-head"><h2>حساب دخول جديد</h2><button class="icon-btn" data-modal-close>${icon('close', 18)}</button></div>
      <form class="form" data-user-form>
        <label class="field"><span>اسم المستخدم</span><input name="username" dir="ltr" required placeholder="maryam"></label>
        <label class="field"><span>كلمة المرور</span><input name="password" type="text" required minlength="6" placeholder="6 أحرف على الأقل"></label>
        <label class="field"><span>مرتبط بمخدوم (اختياري)</span>
          <select name="person_id"><option value="">بدون ربط</option>${users.peopleOptions}</select>
        </label>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-close>إلغاء</button>
          <button class="btn btn-primary" type="submit">إنشاء</button>
        </div>
      </form>
    </div>
  </div>`;
}

/* ---------------------------------------------------------------------- kiosk */
function kioskPage({ meetings, activeMeeting, present, rosterCount, presentCount }) {
  const options = meetings.map((m) => `<option value="${m.id}" ${activeMeeting && activeMeeting.id === m.id ? 'selected' : ''}>${esc(m.title)} — ${esc(fmt.shortDate(m.meeting_date))}</option>`).join('');
  const rows = present.slice(0, 12).map((p) => `
    <li class="attendee compact-row">
      ${avatar(p.name)}
      <div class="attendee-main"><strong>${esc(p.name)}</strong><small>${esc(fmt.clock(p.at))}</small></div>
      <span class="chip chip-ok">${icon('check', 14)}</span>
    </li>`).join('');

  return `${pageHead({
    eyebrow: 'وضع الكشك',
    title: 'مسح سريع على باب القاعة',
    sub: 'سيبه مفتوح على تابلت أو موبايل، وكل واحد يمرر كوده قدام الكاميرا.',
    actions: activeMeeting ? `<a class="btn btn-soft" href="/admin/meetings/${activeMeeting.id}">${icon('chevron', 16)} صفحة الاجتماع</a>` : '',
  })}
  <div class="kiosk-grid">
    <div class="card scanner-card">
      <label class="field">
        <span>الاجتماع</span>
        <select data-kiosk-meeting>${options || '<option value="">مفيش اجتماعات</option>'}</select>
      </label>
      <div class="scanner" data-scanner data-endpoint="/api/scan">
        <video data-scanner-video playsinline muted></video>
        <div class="scanner-frame"><span class="scan-line"></span></div>
        <div class="scanner-flash" data-scan-flash hidden></div>
        <div class="scanner-overlay" data-scanner-status>جاهز للمسح</div>
      </div>
      <div class="scanner-actions">
        <button class="btn btn-primary btn-block" data-scanner-start>${icon('camera', 18)} تشغيل الكاميرا</button>
        <label class="btn btn-soft btn-block">
          ${icon('qr', 18)} امسح من صورة
          <input type="file" accept="image/*" data-scanner-upload hidden>
        </label>
      </div>
      <form class="manual-code" data-scanner-manual>
        <input name="code" placeholder="أو اكتب الكود يدويًا" dir="ltr" autocomplete="off">
        <button class="btn btn-soft" type="submit">تحضير</button>
      </form>
    </div>
    <div class="card">
      <div class="card-head">
        <h2>آخر الحضور</h2>
        <span class="count-badge" data-kiosk-count>${presentCount} من ${rosterCount}</span>
      </div>
      <ul class="attendee-list" data-kiosk-list>${rows || '<li class="muted pad">لسه محدش سجل.</li>'}</ul>
    </div>
  </div>
  <script>window.__KIOSK_MEETING__ = ${activeMeeting ? activeMeeting.id : 'null'};</script>`;
}

/* --------------------------------------------------------------- print sheets */
function printCards({ people, settings, baseUrl }) {
  const cards = people.map((p) => `
    <div class="print-card">
      <div class="pc-church">${esc(settings.church_name)}</div>
      <div class="pc-qr"><img src="/qr/${esc(p.code)}.png?size=420" alt="QR ${esc(p.name)}" width="200" height="200"></div>
      <div class="pc-name">${esc(p.name)}</div>
      <div class="pc-meta">${esc(p.group_name || '')}</div>
      <div class="pc-code" dir="ltr">${esc(p.code)}</div>
      <div class="pc-foot">امسح الكود لتسجيل الحضور</div>
    </div>`).join('');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>كروت الكيو آر — ${esc(settings.church_name)}</title>
<link rel="stylesheet" href="/css/app.css">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;900&display=swap" rel="stylesheet">
</head>
<body class="print-body">
<div class="print-toolbar no-print">
  <span>${people.length} كارت جاهز للطباعة</span>
  <button class="btn btn-primary" onclick="window.print()">${icon('print', 18)} طباعة</button>
  <a class="btn btn-ghost" href="/admin/people">رجوع</a>
</div>
<div class="print-sheet">${cards}</div>
</body>
</html>`;
}

module.exports = {
  dashboard, peoplePage, newPersonModal, qrModal,
  meetingsPage, newMeetingModal, meetingDetail,
  reportsPage, reportDetail, settingsPage, kioskPage, printCards, passwordModal,
};
