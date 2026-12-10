/* حضور — shared client behaviour (no framework, no build step). */
(function () {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ------------------------------------------------------------------ toast */
  let toastTimer = null;
  function toast(message, type = 'ok') {
    let el = $('.toast');
    if (el) el.remove();
    el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.innerHTML = `<span>${message}</span>`;
    document.body.appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add('hide');
      setTimeout(() => el.remove(), 320);
    }, type === 'error' ? 4200 : 2800);
  }

  const existing = $('[data-autohide]');
  if (existing) setTimeout(() => existing.remove(), 3200);

  /* -------------------------------------------------------------------- api */
  async function api(path, options = {}) {
    const res = await fetch(path, {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
      body: options.body ? JSON.stringify(options.body) : undefined,
      credentials: 'same-origin',
    });
    let data = {};
    try {
      data = await res.json();
    } catch (_) { /* empty body */ }
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || 'حدث خطأ، جرّب تاني');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  /* ----------------------------------------------------------------- modals */
  function openModal(name) {
    const el = document.querySelector(`.modal[data-modal="${name}"]`);
    if (!el) return;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
    const focusable = el.querySelector('input, select, button');
    if (focusable) setTimeout(() => focusable.focus(), 60);
  }

  function closeModal(el) {
    if (!el) return;
    el.hidden = true;
    document.body.style.overflow = '';
  }

  document.addEventListener('click', (event) => {
    const opener = event.target.closest('[data-modal-open]');
    if (opener) {
      event.preventDefault();
      openModal(opener.getAttribute('data-modal-open'));
      return;
    }
    const closer = event.target.closest('[data-modal-close]');
    if (closer) {
      event.preventDefault();
      closeModal(closer.closest('.modal'));
      return;
    }
    if (event.target.classList.contains('modal')) closeModal(event.target);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      $$('.modal:not([hidden])').forEach(closeModal);
    }
  });

  /* ------------------------------------------------------------------ login */
  const loginForm = $('[data-ajax-login]');
  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target;
      const button = form.querySelector('button[type="submit"]');
      const errorBox = form.querySelector('[data-login-error]');
      button.disabled = true;
      button.textContent = 'جاري الدخول...';
      try {
        const data = await api('/api/login', {
          method: 'POST',
          body: {
            mode: form.dataset.mode,
            username: form.username.value,
            password: form.password.value,
          },
        });
        window.location.href = data.redirect || '/';
      } catch (error) {
        if (errorBox) {
          errorBox.textContent = error.message;
          errorBox.hidden = false;
        }
        button.disabled = false;
        button.textContent = 'دخول';
        form.password.select();
      }
    });
  }

  /* ----------------------------------------------------------------- people */
  const personForm = $('[data-person-form]');
  if (personForm) {
    personForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target;
      const id = form.id.value;
      const payload = {
        name: form.name.value,
        phone: form.phone.value,
        group: form.group.value,
        notes: form.notes.value,
      };
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        if (id) {
          await api(`/api/people/${id}`, { method: 'POST', body: payload });
          toast('تم تحديث البيانات');
          setTimeout(() => window.location.reload(), 600);
        } else {
          const data = await api('/api/people', { method: 'POST', body: payload });
          toast(`تمت إضافة ${data.person.name} وتوليد كوده`);
          setTimeout(() => window.location.reload(), 700);
        }
      } catch (error) {
        toast(error.message, 'error');
        button.disabled = false;
      }
    });
  }

  $$('[data-person-edit]').forEach((button) => {
    button.addEventListener('click', () => {
      const person = JSON.parse(button.getAttribute('data-person'));
      const form = $('[data-person-form]');
      form.id.value = person.id;
      form.name.value = person.name;
      form.phone.value = person.phone || '';
      form.group.value = person.group || 'ثانوي';
      form.notes.value = person.notes || '';
      const title = document.querySelector('#modal-new-person h2');
      if (title) title.textContent = 'تعديل بيانات المخدوم';
      openModal('new-person');
    });
  });

  $$('[data-person-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      const name = button.getAttribute('data-person-name');
      if (!confirm(`متأكد من حذف ${name}؟ سيتم حذف سجل حضوره أيضًا.`)) return;
      try {
        await api(`/api/people/${button.getAttribute('data-person-delete')}`, { method: 'DELETE' });
        toast('تم الحذف');
        setTimeout(() => window.location.reload(), 500);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  $$('[data-qr-open]').forEach((button) => {
    button.addEventListener('click', async () => {
      const person = JSON.parse(button.getAttribute('data-person'));
      const modal = document.querySelector('.modal[data-modal="qr"]');
      const target = modal.querySelector('[data-qr-target]');
      target.innerHTML = '<p class="muted">جاري التحميل...</p>';
      modal.querySelector('[data-qr-name]').textContent = person.name;
      modal.querySelector('[data-qr-code]').textContent = person.code;
      modal.querySelector('[data-qr-png]').href = `/qr/${person.code}.png?size=900`;
      modal.querySelector('[data-qr-print]').href = `/admin/people/print?ids=${person.id}`;
      openModal('qr');
      try {
        const res = await fetch(`/qr/${person.code}.svg`, { credentials: 'same-origin' });
        target.innerHTML = await res.text();
      } catch (_) {
        target.innerHTML = '<p class="muted">تعذر تحميل الكود</p>';
      }
    });
  });

  /* ---------------------------------------------------------------- meetings */
  const meetingForm = $('[data-meeting-form]');
  if (meetingForm) {
    meetingForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target;
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        const data = await api('/api/meetings', {
          method: 'POST',
          body: {
            title: form.title.value,
            kind: form.kind.value,
            date: form.date.value,
            time: form.time.value,
            location: form.location.value,
            notes: form.notes.value,
          },
        });
        toast('تم إنشاء الاجتماع وفتحه');
        setTimeout(() => { window.location.href = data.redirect; }, 500);
      } catch (error) {
        toast(error.message, 'error');
        button.disabled = false;
      }
    });
  }

  $$('[data-meeting-status]').forEach((button) => {
    button.addEventListener('click', async () => {
      const status = button.getAttribute('data-meeting-status');
      try {
        await api(`/api/meetings/${window.__MEETING_ID__}/status`, { method: 'POST', body: { status } });
        toast(status === 'closed' ? 'تم إغلاق الاجتماع' : 'تم إعادة فتح الاجتماع');
        setTimeout(() => window.location.reload(), 500);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  const assignForm = $('[data-assign-form]');
  if (assignForm) {
    assignForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const ids = $$('input[name="personIds"]:checked', assignForm).map((input) => Number(input.value));
      try {
        await api(`/api/meetings/${window.__MEETING_ID__}/assign`, { method: 'POST', body: { personIds: ids } });
        toast(`تم حفظ القائمة (${ids.length})`);
        setTimeout(() => window.location.reload(), 600);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  /* ------------------------------------------------------------- attendance */
  $$('[data-mark]').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await api(`/api/meetings/${window.__MEETING_ID__}/mark`, {
          method: 'POST',
          body: { personId: Number(button.getAttribute('data-mark')) },
        });
        toast('تم تسجيل الحضور');
        setTimeout(() => window.location.reload(), 400);
      } catch (error) {
        toast(error.message, 'error');
        button.disabled = false;
      }
    });
  });

  $$('[data-unmark]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await api(`/api/meetings/${window.__MEETING_ID__}/attendance/${button.getAttribute('data-unmark')}`, { method: 'DELETE' });
        toast('تم إلغاء الحضور');
        setTimeout(() => window.location.reload(), 400);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  const manualSearch = $('[data-manual-search]');
  if (manualSearch && window.__PEOPLE__) {
    const results = $('[data-manual-results]');
    const render = (list) => {
      results.innerHTML = list.slice(0, 6).map((p) => `
        <div class="manual-item">
          <strong>${p.name}</strong>
          <span class="muted small">${p.group || ''}</span>
          <button class="btn btn-soft btn-sm" data-manual-mark="${p.id}">تحضير</button>
        </div>`).join('') || '<p class="muted small">مفيش نتائج</p>';
      $$('[data-manual-mark]', results).forEach((button) => {
        button.addEventListener('click', async () => {
          try {
            await api(`/api/meetings/${window.__MEETING_ID__}/mark`, { method: 'POST', body: { personId: Number(button.getAttribute('data-manual-mark')) } });
            toast('تم تسجيل الحضور');
            setTimeout(() => window.location.reload(), 400);
          } catch (error) {
            toast(error.message, 'error');
          }
        });
      });
    };
    manualSearch.addEventListener('input', () => {
      const q = manualSearch.value.trim().toLowerCase();
      if (!q) { results.innerHTML = ''; return; }
      render(window.__PEOPLE__.filter((p) => p.name.toLowerCase().includes(q)));
    });
  }

  /* ----------------------------------------------------------------- report */
  const reportButton = $('[data-report-send]');
  if (reportButton) {
    reportButton.addEventListener('click', () => {
      if (reportButton.dataset.needsClose === '1') {
        if (!confirm('الاجتماع لسه مفتوح. تحب تقفله وترسل التقرير؟')) return;
      }
      openModal('confirm-report');
    });
  }

  const reportConfirm = $('[data-report-confirm]');
  if (reportConfirm) {
    reportConfirm.addEventListener('click', async () => {
      reportConfirm.disabled = true;
      reportConfirm.textContent = 'جاري الإرسال...';
      try {
        const data = await api(`/api/meetings/${window.__MEETING_ID__}/report`, { method: 'POST', body: {} });
        toast(`تم إرسال التقرير — ${data.presentCount} حاضر و${data.absentCount} غائب`);
        setTimeout(() => { window.location.href = data.redirect; }, 700);
      } catch (error) {
        toast(error.message, 'error');
        reportConfirm.disabled = false;
        reportConfirm.textContent = 'إرسال التقرير';
      }
    });
  }

  /* ------------------------------------------------------------------- tabs */
  $$('[data-tabs]').forEach((group) => {
    const tabs = $$('[data-tab]', group);
    const panels = $$('[data-tab-panel]', group.parentElement);
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach((t) => t.classList.toggle('is-active', t === tab));
        panels.forEach((panel) => { panel.hidden = panel.getAttribute('data-tab-panel') !== tab.getAttribute('data-tab'); });
      });
    });
  });

  /* ---------------------------------------------------------- table filtering */
  const searchInput = $('[data-table-search]');
  if (searchInput) {
    const rows = $$('[data-person-row]');
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      rows.forEach((row) => {
        const haystack = `${row.dataset.name} ${row.dataset.group}`.toLowerCase();
        row.style.display = !q || haystack.includes(q) ? '' : 'none';
      });
    });
  }

  /* ---------------------------------------------------------------- settings */
  const settingsForm = $('[data-settings-form]');
  if (settingsForm) {
    settingsForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target;
      try {
        await api('/api/settings', {
          method: 'POST',
          body: {
            church_name: form.church_name.value,
            church_subtitle: form.church_subtitle.value,
            priest_name: form.priest_name.value,
            base_url: form.base_url.value,
          },
        });
        toast('تم حفظ الإعدادات');
        setTimeout(() => window.location.reload(), 700);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  const userForm = $('[data-user-form]');
  if (userForm) {
    userForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target;
      try {
        await api('/api/users', {
          method: 'POST',
          body: { username: form.username.value, password: form.password.value, person_id: form.person_id.value },
        });
        toast('تم إنشاء الحساب');
        setTimeout(() => window.location.reload(), 600);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  const pwForm = $('[data-pw-form]');
  if (pwForm) {
    const targetLabel = pwForm.querySelector('[data-pw-target]');
    const currentField = pwForm.querySelector('[data-pw-current]');

    const openPassword = ({ id, name, self }) => {
      pwForm.dataset.userId = id || '';
      pwForm.dataset.self = self ? '1' : '';
      pwForm.reset();
      targetLabel.textContent = name;
      currentField.hidden = !self;
      currentField.querySelector('input').required = Boolean(self);
      openModal('password');
    };

    $$('[data-pw-open]').forEach((button) => {
      button.addEventListener('click', () => openPassword({
        id: button.getAttribute('data-pw-id'),
        name: button.getAttribute('data-pw-name'),
      }));
    });

    $$('[data-pw-self]').forEach((button) => {
      button.addEventListener('click', () => openPassword({
        id: '',
        name: 'حسابك',
        self: true,
      }));
    });

    pwForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target;
      if (form.password.value !== form.confirm.value) {
        toast('كلمتا المرور غير متطابقتين', 'error');
        return;
      }
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        if (form.dataset.self) {
          await api('/api/account/password', {
            method: 'POST',
            body: { current: form.current.value, password: form.password.value },
          });
        } else {
          await api(`/api/users/${form.dataset.userId}/password`, {
            method: 'POST',
            body: { password: form.password.value },
          });
        }
        toast('تم تغيير كلمة المرور');
        closeModal(form.closest('.modal'));
      } catch (error) {
        toast(error.message, 'error');
      } finally {
        button.disabled = false;
      }
    });
  }

  $$('[data-user-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!confirm(`حذف حساب ${button.getAttribute('data-user-name')}؟`)) return;
      try {
        await api(`/api/users/${button.getAttribute('data-user-delete')}`, { method: 'DELETE' });
        toast('تم حذف الحساب');
        setTimeout(() => window.location.reload(), 500);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  const resetButton = $('[data-reset-data]');
  if (resetButton) {
    resetButton.addEventListener('click', async () => {
      if (!confirm('هيتم حذف كل المخدومين والاجتماعات والتقارير نهائيًا. متأكد؟')) return;
      const typed = prompt('اكتب DELETE للتأكيد');
      if (typed !== 'DELETE') return;
      try {
        await api('/api/reset-data', { method: 'POST', body: { confirm: 'DELETE' } });
        toast('تم تصفير البيانات');
        setTimeout(() => window.location.reload(), 700);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  window.APP = { api, toast, openModal, closeModal };
})();
