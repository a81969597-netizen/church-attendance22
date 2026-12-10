/* حضور — camera QR scanner (jsQR) with image upload and manual entry fallback. */
(function () {
  'use strict';

  const scanner = document.querySelector('[data-scanner]');
  if (!scanner) return;

  const video = scanner.querySelector('[data-scanner-video]');
  const statusEl = scanner.querySelector('[data-scanner-status]');
  const startBtn = document.querySelector('[data-scanner-start]');
  const uploadInput = document.querySelector('[data-scanner-upload]');
  const manualForm = document.querySelector('[data-scanner-manual]');
  const meetingSelect = document.querySelector('[data-kiosk-meeting]');
  const resultBox = document.querySelector('[data-scan-result]');
  const endpoint = scanner.getAttribute('data-endpoint') || '/api/scan';
  const flashEl = scanner.querySelector('[data-scan-flash]');

  let stream = null;
  let rafId = null;
  let canvas = document.createElement('canvas');
  let ctx = canvas.getContext('2d', { willReadFrequently: true });
  let lastCode = null;
  let lastAt = 0;
  let busy = false;
  let flashTimer = null;

  const setStatus = (text, mode) => {
    statusEl.textContent = text;
    scanner.classList.toggle('is-scanning', mode === 'scanning');
  };

  function beep(ok) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const audio = new AudioCtx();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.frequency.value = ok ? 880 : 220;
      gain.gain.value = 0.06;
      osc.start();
      setTimeout(() => { osc.stop(); audio.close(); }, ok ? 110 : 220);
    } catch (_) { /* audio is a nicety */ }
  }

  function currentMeeting() {
    if (window.__KIOSK_MEETING__ && !meetingSelect) return window.__KIOSK_MEETING__;
    return meetingSelect && meetingSelect.value ? Number(meetingSelect.value) : window.__KIOSK_MEETING__ || null;
  }

  async function submitPayload(payload) {
    if (busy) return;
    const meetingId = currentMeeting();
    if (!meetingId) {
      showResult({ ok: false, error: 'اختار الاجتماع الأول' }, 'error');
      return;
    }
    busy = true;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
        credentials: 'same-origin',
        body: JSON.stringify({ meetingId, payload }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        showResult({ ok: false, error: data.error || 'تعذر تسجيل الحضور' }, data.code === 'not_yours' ? 'warn' : 'error');
        beep(false);
        if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
      } else {
        showResult(data, data.already ? 'warn' : 'ok');
        beep(!data.already);
        if (navigator.vibrate) navigator.vibrate(data.already ? 40 : 90);
        refreshKioskList();
      }
    } catch (error) {
      showResult({ ok: false, error: 'مشكلة في الاتصال بالسيرفر' }, 'error');
      beep(false);
    } finally {
      setTimeout(() => { busy = false; }, 350);
    }
  }

  function showResult(data, mode) {
    const failed = data.ok === false;
    const tone = failed ? (mode === 'warn' ? 'warn' : 'error') : (data.already ? 'warn' : 'ok');
    const name = data.person ? data.person.name : '';
    const counts = `${data.presentCount} من ${data.rosterCount}`;

    if (resultBox) {
      resultBox.hidden = false;
      resultBox.className = `scan-result ${tone === 'error' ? 'is-error' : tone === 'warn' ? 'is-warn' : ''}`;
      if (failed) {
        resultBox.innerHTML = `<strong>${data.error}</strong>`;
      } else if (data.already) {
        resultBox.innerHTML = `<strong>${name} مسجل قبل كده</strong><small>${counts} حاضر</small>`;
      } else {
        const time = new Date(data.at).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
        resultBox.innerHTML = `<strong>أهلاً ${name}</strong><small>اتسجل حضورك ${time} · ${counts} حاضر</small>`;
      }
    }

    if (failed) {
      flash(tone, `<span class="flash-icon">✕</span><strong>${data.error}</strong>`);
    } else if (data.already) {
      flash('warn', `<span class="flash-icon">✓</span><strong>${name}</strong><small>مسجل قبل كده · ${counts}</small>`);
    } else {
      flash('ok', `<span class="flash-icon">✓</span><strong>أهلاً ${name}</strong><small>تم تسجيل الحضور · ${counts}</small>`);
    }
    setStatus(failed ? data.error : `تم — ${name}`, null);
  }

  function flash(kind, html) {
    if (!flashEl) return;
    flashEl.className = `scanner-flash is-${kind}`;
    flashEl.innerHTML = html;
    flashEl.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flashEl.hidden = true; }, kind === 'error' ? 3200 : 2600);
  }

  /* ------------------------------------------------------------ camera loop */
  function tick() {
    if (!video.videoWidth) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    const w = video.videoWidth;
    const h = video.videoHeight;
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(video, 0, 0, w, h);
    const image = ctx.getImageData(0, 0, w, h);
    if (window.jsQR) {
      const found = window.jsQR(image.data, w, h, { inversionAttempts: 'dontInvert' });
      if (found && found.data) {
        const now = Date.now();
        if (found.data !== lastCode || now - lastAt > 15000) {
          lastCode = found.data;
          lastAt = now;
          submitPayload(found.data);
        }
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  async function startCamera() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      video.srcObject = stream;
      await video.play();
      scanner.classList.remove('is-idle');
      setStatus('وجّه الكاميرا ناحية الكود', 'scanning');
      if (startBtn) startBtn.textContent = 'إيقاف الكاميرا';
      if (startBtn) startBtn.dataset.running = '1';
      tick();
    } catch (error) {
      const secure = window.isSecureContext;
      setStatus(secure ? 'تعذر تشغيل الكاميرا — استخدم رفع صورة أو الكود' : 'الكاميرا تحتاج HTTPS', null);
      if (resultBox) {
        resultBox.hidden = false;
        resultBox.className = 'scan-result is-error';
        resultBox.innerHTML = secure
          ? '<strong>مفيش صلاحية كاميرا</strong><small>اسمح بالكاميرا من إعدادات المتصفح، أو ارفع صورة الكود.</small>'
          : '<strong>الكاميرا محتاجة HTTPS</strong><small>افتح الموقع بالـ https، أو ارفع صورة الكود من الزرار اللي تحت.</small>';
      }
    }
  }

  function stopCamera() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    scanner.classList.add('is-idle');
    setStatus('الكاميرا متوقفة', null);
    if (startBtn) { startBtn.textContent = 'تشغيل الكاميرا'; startBtn.dataset.running = ''; }
  }

  if (startBtn) {
    startBtn.addEventListener('click', () => {
      if (startBtn.dataset.running === '1') stopCamera();
      else startCamera();
    });
  }

  scanner.classList.add('is-idle');

  /* ------------------------------------------------------------ image upload */
  if (uploadInput) {
    uploadInput.addEventListener('change', () => {
      const file = uploadInput.files && uploadInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          canvas.width = img.width;
          canvas.height = img.height;
          ctx.drawImage(img, 0, 0);
          const image = ctx.getImageData(0, 0, img.width, img.height);
          const found = window.jsQR ? window.jsQR(image.data, img.width, img.height, { inversionAttempts: 'attemptBoth' }) : null;
          if (found && found.data) {
            setStatus('قريت الكود من الصورة', null);
            submitPayload(found.data);
          } else {
            showResult({ ok: false, error: 'مقدرتش أقرأ كود من الصورة دي' }, 'error');
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
      uploadInput.value = '';
    });
  }

  /* ------------------------------------------------------------ manual entry */
  if (manualForm) {
    manualForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const code = manualForm.code.value.trim();
      if (!code) return;
      submitPayload(code);
      manualForm.code.value = '';
    });
  }

  /* --------------------------------------------------------- kiosk live list */
  const kioskList = document.querySelector('[data-kiosk-list]');
  const kioskCount = document.querySelector('[data-kiosk-count]');

  async function refreshKioskList() {
    const meetingId = currentMeeting();
    if (!kioskList || !meetingId) return;
    try {
      const res = await fetch(`/api/meetings/${meetingId}/attendance`, { credentials: 'same-origin' });
      const data = await res.json();
      if (!data.ok) return;
      kioskList.innerHTML = data.present.slice(0, 12).map((p) => {
        const time = new Date(p.at).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
        return `<li class="attendee compact-row"><div class="attendee-main"><strong>${p.name}</strong><small>${time}</small></div><span class="chip chip-ok">✓</span></li>`;
      }).join('') || '<li class="muted pad">لسه محدش سجل.</li>';
      if (kioskCount) kioskCount.textContent = `${data.presentCount} من ${data.rosterCount}`;
    } catch (_) { /* ignore transient errors */ }
  }

  if (meetingSelect) {
    meetingSelect.addEventListener('change', () => {
      if (meetingSelect.hasAttribute('data-self-scan')) {
        const id = meetingSelect.value;
        window.history.replaceState({}, '', `/app/scan?meeting=${id}`);
      } else {
        window.location.href = `/admin/scan?meeting=${meetingSelect.value}`;
      }
    });
  }

  if (kioskList) setInterval(refreshKioskList, 5000);

  window.addEventListener('beforeunload', stopCamera);
})();
