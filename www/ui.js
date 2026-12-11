// ===== واجهة المحادثات (شكل واتساب) — دوال بتبني الـDOM بس، من غير Firebase =====
const ICONS = {
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20z',
  dots: 'M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  call: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z',
  video: 'M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z',
  emoji: 'M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z',
  kbd: 'M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z',
  clip: 'M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5c0-1.38 1.12-2.5 2.5-2.5s2.5 1.12 2.5 2.5v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6z',
  camera: 'M9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8.2a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z',
  mic: 'M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72z',
  send: 'M2.01 21 23 12 2.01 3 2 10l15 2-15 2z',
  down: 'M18 6.41 16.59 5 12 9.58 7.41 5 6 6.41l6 6zM18 13l-1.41-1.41L12 16.17l-4.59-4.58L6 13l6 6z',
  chat: 'M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.17L4 17.17V4h16zM6 12h12v2H6zm0-3h12v2H6zm0-3h12v2H6z',
  status: 'M11 2v20c-5.07-.5-9-4.79-9-10s3.93-9.5 9-10zm2.03 0v8.99H22c-.47-4.74-4.24-8.52-8.97-8.99zm0 11.01V22c4.74-.47 8.5-4.25 8.97-8.99z',
  gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  newchat: 'M21.99 4c0-1.1-.89-2-1.99-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4zM17 11h-4v4h-2v-4H7V9h4V5h2v4h4z',
  pen: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75z',
  person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
};
const svg = (n, c) => `<svg viewBox="0 0 24 24"${c ? ` class="${c}"` : ''} aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const paintIcons = (root = document) => root.querySelectorAll('[data-i]:not([data-p])').forEach(e => { e.innerHTML = svg(e.dataset.i); e.dataset.p = 1; });

// علامات الإرسال: p = ساعة (لسه بيتبعت)، 1 = ✓، 2 = ✓✓ وصلت، r = ✓✓ زرقا (اتقرت)
const tick = s => s === 'p' ? '<svg class="tk pn" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.8"/><path d="M6 3.4V6l1.8 1.1"/></svg>'
  : s === '1' ? '<svg class="tk" viewBox="0 0 18 12"><path d="M1.5 6.4l3.4 3.4L12 1.8"/></svg>'
  : `<svg class="tk${s === 'r' ? ' rd' : ''}" viewBox="0 0 18 12"><path d="M1.2 6.4l3.4 3.4L11.7 1.8M6.3 8.2l1.6 1.6L16.8 1.8"/></svg>`;

// صورة بالحرف الأول بلون ثابت لكل اسم
const AVG = [['#12b8f0','#1fe6a0'],['#8b7bff','#12b8f0'],['#ff7eb3','#ffb86b'],['#ffd166','#1fe6a0'],['#ff8a65','#ffc371'],['#4dd0e1','#7c8cff']];
const avatar = (name, cls = '') => {
  const n = String(name || '').trim(), h = Array.from(n).reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7), g = AVG[h % AVG.length];
  const d = el('div', 'av lt ' + cls); d.style.setProperty('--g', `linear-gradient(135deg,${g[0]},${g[1]})`); d.textContent = Array.from(n)[0] || '?';
  return d;
};
// ---------- تواريخ وأوقات بالعربي ----------
const nf = new Intl.NumberFormat('ar-EG', { useGrouping: false }), num = n => nf.format(n);
const clockOf = d => d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
const dayDiff = (d, now = new Date()) => Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
const weekday = d => d.toLocaleDateString('ar-EG', { weekday: 'long' });
const listTime = (d, now) => { const n = dayDiff(d, now); return n <= 0 ? clockOf(d) : n === 1 ? 'أمس' : n < 7 ? weekday(d) : `${num(d.getFullYear())}/${num(d.getMonth() + 1)}/${num(d.getDate())}`; };
const dayLabel = (d, now) => { const n = dayDiff(d, now); return n <= 0 ? 'اليوم' : n === 1 ? 'أمس' : n < 7 ? weekday(d) : d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }); };

// ---------- نص الرسالة ----------
const EMO_ONLY = /^(?:\p{Extended_Pictographic}[️\u{1F3FB}-\u{1F3FF}]?(?:‍\p{Extended_Pictographic}️?)*\s*){1,3}$/u;
const RTL_CH = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const isLtr = t => { const m = t.match(/\p{L}/u); return !!m && !RTL_CH.test(m[0]); };   // أول حرف إنجليزي => الرسالة LTR (والوقت يروح يمين زي واتساب)
const linkify = t => {
  const f = document.createDocumentFragment();
  t.split(/(https?:\/\/[^\s]+|www\.[^\s]+)/g).forEach((p, i) => {
    if (i % 2) { const a = document.createElement('a'); a.textContent = p; a.href = /^www\./.test(p) ? 'https://' + p : p; a.target = '_blank'; a.rel = 'noopener'; f.append(a); }
    else if (p) f.append(p);
  });
  return f;
};
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

// msgs: [{text, from, at: Date, pending}]   o: {me, peerRead, delivered, unreadN}
function buildMessages(msgs, o) {
  const f = document.createDocumentFragment();
  let firstUn = -1;
  if (o.unreadN) { let n = o.unreadN, i = msgs.length; while (i-- > 0) if (msgs[i].from !== o.me && --n === 0) { firstUn = i; break; } }
  let prev = null;
  msgs.forEach((m, i) => {
    const newDay = !prev || dayDiff(m.at, prev.at) !== 0;
    if (newDay) f.append(el('div', 'dp', `<span>${dayLabel(m.at)}</span>`));
    const un = i === firstUn;
    if (un) f.append(el('div', 'ud', o.unreadN === 1 ? 'رسالة غير مقروءة' : o.unreadN === 2 ? 'رسالتين غير مقروءتين' : `${num(o.unreadN)} ${o.unreadN < 11 ? 'رسائل' : 'رسالة'} غير مقروءة`));
    const mine = m.from === o.me, grp = newDay || un || !prev || prev.from !== m.from;
    const row = el('div', 'mr ' + (mine ? 'me' : 'th') + (grp ? ' g' : '')), b = el('div', 'bb' + (isLtr(m.text) ? ' ltr' : '') + (EMO_ONLY.test(m.text) ? ' emo' : ''));
    const tx = el('span', 'tx'); tx.dir = 'auto'; tx.append(linkify(m.text));
    const mt = el('span', 'mt'), tm = el('time', '', clockOf(m.at)); mt.append(tm);
    if (mine) mt.insertAdjacentHTML('beforeend', tick(m.pending ? 'p' : o.peerRead >= m.at.getTime() ? 'r' : o.delivered >= m.at.getTime() ? '2' : '1'));
    b.append(tx, mt); row.append(b); f.append(row);
    prev = m;
  });
  return f;
}

// صف في قائمة المحادثات: {name, last, mine, status, at: Date|null, unread}
function buildChatRow(c) {
  const li = el('li', 'ch' + (c.unread ? ' un' : ''));
  li.innerHTML = `<div class="avh"></div><div class="bd"><div class="l1"><span class="nm"></span><span class="tm"></span></div><div class="l2"><span class="pv">${c.mine && c.last ? tick(c.status) : ''}<span></span></span>${c.unread ? `<b class="bg">${c.unread > 99 ? '+' + num(99) : num(c.unread)}</b>` : ''}</div></div>`;
  li.querySelector('.avh').replaceWith(avatar(c.name));
  li.querySelector('.nm').textContent = c.name;
  li.querySelector('.tm').textContent = c.at ? listTime(c.at) : '';
  const pv = li.querySelector('.pv > span'); pv.textContent = c.last || 'ابدأ الكلام'; pv.dir = 'auto';
  return li;
}

if (typeof module !== 'undefined') module.exports = { listTime, dayLabel, isLtr };
