'use strict';
const TZ = process.env.TZ || 'Africa/Cairo';

const AR_DATE = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ,
});
const AR_DATE_SHORT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  day: 'numeric', month: 'short', timeZone: TZ,
});
const AR_TIME = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  hour: '2-digit', minute: '2-digit', hour12: true, timeZone: TZ,
});
const AR_DATETIME = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: TZ,
});

function parseDate(value) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T12:00:00`);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function longDate(value) {
  const d = parseDate(value);
  return d ? AR_DATE.format(d) : '';
}
function shortDate(value) {
  const d = parseDate(value);
  return d ? AR_DATE_SHORT.format(d) : '';
}
function clock(value) {
  const d = parseDate(value);
  return d ? AR_TIME.format(d) : '';
}
function dateTime(value) {
  const d = parseDate(value);
  return d ? AR_DATETIME.format(d) : '';
}

/** "منذ 3 دقائق" style relative label for timestamps. */
function relative(value) {
  const d = parseDate(value);
  if (!d) return '';
  const diff = Date.now() - d.getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'الآن';
  if (min < 60) return `منذ ${min} دقيقة`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `منذ ${hours} ساعة`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'أمس';
  if (days < 30) return `منذ ${days} يوم`;
  return shortDate(value);
}

function todayLong() {
  return AR_DATE.format(new Date());
}

module.exports = { longDate, shortDate, clock, dateTime, relative, todayLong, TZ };
