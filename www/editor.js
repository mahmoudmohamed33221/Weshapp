/* محرر الوسائط الموحّد: صور وفيديو للحالات والشات
   WEdit.open({ files, multi, back, once, onDone(results, once) })
   results = [{ kind:'image'|'video', blob, w, h, dur, url, cap }] */
(function (root) {
  'use strict';
  const E = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const S = (d, x) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${x || ''}>${d}</svg>`;
  const IC = {
    pen: S('<path d="M4 20l4.2-1L19.5 7.7a2.1 2.1 0 000-3l-.2-.2a2.1 2.1 0 00-3 0L5 15.8z"/><path d="M14 6.5l3.5 3.5"/>'),
    shapes: S('<rect x="3" y="11" width="9" height="9" rx="2"/><circle cx="16" cy="8" r="5"/>'),
    text: S('<path d="M5 7V5h14v2M12 5v14M9 19h6"/>'),
    emoji: S('<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2.2 4 2.2 4-2.2 4-2.2M9 9.6h.01M15 9.6h.01"/>'),
    rect: S('<rect x="4" y="6.5" width="16" height="11" rx="2.2"/>'),
    ellipse: S('<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>'),
    line: S('<path d="M5 19L19 5"/>'),
    arrow: S('<path d="M5 19L19 5M9.5 5H19v9.5"/>'),
    undo: S('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>'),
    close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
    check: S('<path d="M4.5 12.5l5 5L19.5 7"/>', ' stroke-width="2.6"'),
    back: S('<path d="M4 12h15M13 6l6 6-6 6"/>'),
    rot: S('<path d="M20 12a8 8 0 11-2.6-5.9M20 3.5v5h-5"/>'),
    plus: S('<path d="M12 5v14M5 12h14"/>'),
    cam: S('<path d="M4 8h3l1.6-2.2h6.8L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.6"/>'),
    gal: S('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>'),
    trash: S('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5h10L18 7M9 7V4.5h6V7"/>'),
    send: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4l17.1-7.7a.8.8 0 000-1.4L3.4 3.6a.8.8 0 00-1.1.9L4 10.5l8.5 1.5L4 13.5l-1.7 6a.8.8 0 001.1.9z"/></svg>',
    once: S('<circle cx="12" cy="12" r="9"/><path d="M10.5 9.5L12.5 8v8"/>'),
  };
  const VMAX = 30, VSIDE = 640, IMAX = 1280;
  const even = n => Math.max(2, Math.round(n / 2) * 2);
  const sctx = E('canvas').getContext('2d');
  const FONT = 'Cairo,Tahoma,"Noto Sans Arabic",sans-serif', EFONT = '"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif';
  const EMO = '😀 😂 🤣 😊 😍 🥰 😘 😎 🤩 🥳 😜 🤪 😇 🙂 😉 😌 🤔 😴 😭 😢 😡 🤯 😱 🥺 🙏 👍 👎 👏 🙌 💪 👌 ✌️ 🤞 🤝 👀 🔥 ✨ ⭐ 💥 💯 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 💕 🎉 🎊 🎁 🎂 🏆 ⚽ 🎵 🎶 🌹 🌸 🌞 🌙 ☀️ ⛅ 🌈 🍕 🍔 🍟 ☕ 🍰 🚗 ✈️ 🏖️ 📸 💡 ✅ ❌ ⚠️ ➡️ 🔝 🆗'.split(' ');
  const HUES = [0, 20, 40, 60, 90, 130, 160, 190, 215, 245, 275, 305, 335];
  const LIGHT = [88, 72, 56, 42, 28];
  const hsl = (h, s, l) => { l /= 100; const a = s / 100 * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12, c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(255 * c).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
  const COLORS = [Array.from({ length: HUES.length }, (_, i) => { const v = Math.round(255 - i * 255 / (HUES.length - 1)).toString(16).padStart(2, '0'); return '#' + v + v + v; })].concat(LIGHT.map(l => HUES.map(h => hsl(h, 90, l))));

  // ---------- رسم الكائنات ----------
  function lines(o) { return String(o.txt || '').split('\n'); }
  function bbox(o) {
    if (o.t === 'rect' || o.t === 'ellipse') return [o.w / 2, o.h / 2];
    if (o.t === 'line' || o.t === 'arrow') return [o.w / 2, 14];
    if (o.t === 'text') { sctx.font = `700 ${o.size}px ${FONT}`; const L = lines(o); return [Math.max(...L.map(l => sctx.measureText(l).width)) / 2 + 6, L.length * o.size * .62 + 4]; }
    if (o.t === 'emoji') return [o.size * .62, o.size * .62];
    return [0, 0];
  }
  function drawObj(g, o) {
    g.save(); g.translate(o.x, o.y); g.rotate(o.r || 0); g.scale(o.s || 1, o.s || 1);
    g.strokeStyle = g.fillStyle = o.c; g.lineWidth = o.lw; g.lineCap = g.lineJoin = 'round';
    if (o.t === 'pen') { g.beginPath(); o.pts.forEach((q, k) => k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); if (o.pts.length === 1) g.lineTo(o.pts[0][0] + .1, o.pts[0][1]); g.stroke(); }
    else if (o.t === 'rect') g.strokeRect(-o.w / 2, -o.h / 2, o.w, o.h);
    else if (o.t === 'ellipse') { g.beginPath(); g.ellipse(0, 0, o.w / 2, o.h / 2, 0, 0, 7); g.stroke(); }
    else if (o.t === 'line' || o.t === 'arrow') {
      g.beginPath(); g.moveTo(-o.w / 2, 0); g.lineTo(o.w / 2, 0); g.stroke();
      if (o.t === 'arrow') { const L = o.lw * 4.5; g.beginPath(); g.moveTo(o.w / 2, 0); g.lineTo(o.w / 2 - L, -L * .8); g.moveTo(o.w / 2, 0); g.lineTo(o.w / 2 - L, L * .8); g.stroke(); }
    }
    else if (o.t === 'text') {
      g.font = `700 ${o.size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const L = lines(o), lh = o.size * 1.2, y0 = -(L.length - 1) * lh / 2;
      L.forEach((l, i) => { g.lineWidth = o.size / 8; g.strokeStyle = o.c === '#000000' || o.c === '#111111' ? '#fff' : '#000'; g.globalAlpha = .5; g.strokeText(l, 0, y0 + i * lh); g.globalAlpha = 1; g.fillText(l, 0, y0 + i * lh); });
    }
    else if (o.t === 'emoji') { g.font = `${o.size}px ${EFONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.ch, 0, 0); }
    g.restore();
  }

  function loadItem(file) {
    return new Promise(ok => {
      const isVid = /^video\//.test(file.type) || /\.(mp4|mov|webm|3gp|mkv|m4v)$/i.test(file.name || ''), url = URL.createObjectURL(file), it = { file, isVid, url, objs: [], hist: [], cap: '' };
      if (isVid) {
        const v = E('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
        v.onloadedmetadata = () => { const w = v.videoWidth || 640, h = v.videoHeight || 360, sc = Math.min(1, VSIDE / Math.max(w, h)); it.W = even(w * sc); it.H = even(h * sc); it.dur = isFinite(v.duration) && v.duration > 0 ? v.duration : VMAX; it.trim = [0, Math.min(it.dur, VMAX)]; it.el = v; ok(it); };
        v.onerror = () => { URL.revokeObjectURL(url); ok(null); }; v.src = url;
      } else {
        const im = new Image(); im.onload = () => { const sc = Math.min(1, IMAX / Math.max(im.naturalWidth, im.naturalHeight)); it.W = Math.max(1, Math.round(im.naturalWidth * sc)); it.H = Math.max(1, Math.round(im.naturalHeight * sc)); it.el = im; ok(it); };
        im.onerror = () => { URL.revokeObjectURL(url); ok(null); }; im.src = url;
      }
    });
  }

  function open(opts) {
    opts = opts || {};
    const toast = m => { try { root.WS && root.WS.toast(m); } catch (e) {} };
    const v = E('div', 'wlay edx', `
      <div class="xt">
        ${opts.back ? `<button class="vc" data-a="back" aria-label="رجوع">${IC.back}</button>` : ''}
        <button class="vc ok" data-a="done" aria-label="تم">${IC.check}</button>
        <i class="sp"></i>
        <button class="vc" data-a="undo" aria-label="تراجع">${IC.undo}</button>
        <button class="vc" data-a="x" aria-label="إغلاق">${IC.close}</button>
      </div>
      <div class="xtl">
        <button data-a="pen" aria-label="قلم">${IC.pen}</button>
        <button data-a="shp" aria-label="أشكال">${IC.shapes}</button>
        <button data-a="txt" aria-label="نص">${IC.text}</button>
        <button data-a="emo" aria-label="ملصقات">${IC.emoji}</button>
        <button data-a="col" class="cwb" aria-label="الألوان"><i></i></button>
      </div>
      <div class="xpop shp" hidden>${['rect', 'ellipse', 'line', 'arrow'].map(k => `<button data-s="${k}">${IC[k]}</button>`).join('')}</div>
      <div class="xpop emp" hidden>${EMO.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div>
      <div class="xpop cpp" hidden>${COLORS.map(r => `<div>${r.map(c => `<i data-c="${c}" style="background:${c}"></i>`).join('')}</div>`).join('')}</div>
      <div class="stg"><div class="wrp"></div></div>
      <div class="xtrim" hidden><span class="ta"></span><div class="tk"><u></u><input type="range" class="ra" min="0" max="1" step="0.1" value="0"><input type="range" class="rb" min="0" max="1" step="0.1" value="1"></div><span class="tb"></span></div>
      <div class="xth" hidden></div>
      <div class="xbt"><div class="cw"><input class="cin" maxlength="200" placeholder="أضف تعليقًا…"></div>${opts.once ? `<button class="onceb" data-a="once" aria-label="مرة واحدة">${IC.once}</button>` : ''}<button class="sendb go" data-a="send" aria-label="إرسال">${IC.send}</button></div>
      <div class="tin" hidden><textarea rows="2" maxlength="120" placeholder="اكتب النص…"></textarea><button data-a="tok" aria-label="تم">${IC.check}</button></div>
      <div class="eprog" hidden><div><b>جاري تجهيز الفيديو…</b><i><u></u></i><button data-a="cx">إلغاء</button></div></div>
      <input type="file" class="fg" accept="${opts.video === false ? 'image/*' : 'image/*,video/*'}" multiple hidden>
      <input type="file" class="fc" accept="image/*,video/*" capture="environment" hidden>`);
    const $ = s => v.querySelector(s);
    const wrp = $('.wrp'), stg = $('.stg'), cv = E('canvas'), g = cv.getContext('2d'), sel$ = E('div', 'xsel', `<button class="hnd del" data-h="del" aria-label="حذف">${IC.close}</button><button class="hnd rot" data-h="rot" aria-label="تدوير وتكبير">${IC.rot}</button>`);
    sel$.hidden = true; cv.className = 'xcv';
    const items = [], st = { c: '#ff3b30', pen: false };
    let cur = 0, sel = null, live = null, gest = null, cancel = false, once = false, closed = false, editing = null;
    const it = () => items[cur];
    const kk = () => it().W / Math.max(1, wrp.clientWidth);
    const lwBase = () => Math.max(4, Math.round(Math.min(it().W, it().H) * .012));
    const snap = () => JSON.stringify(it().objs);
    const pushH = () => { const i = it(); i.hist.push(snap()); if (i.hist.length > 40) i.hist.shift(); };
    const paintCol = () => { $('.cwb i').style.background = st.c; };
    paintCol();

    // ---------- العرض ----------
    function layout() {
      if (!items.length) return; const i = it(), sw = stg.clientWidth, sh = stg.clientHeight, s = Math.min(sw / i.W, sh / i.H);
      wrp.style.width = Math.max(10, Math.floor(i.W * s)) + 'px'; wrp.style.height = Math.max(10, Math.floor(i.H * s)) + 'px'; syncSel();
    }
    function redraw() { const i = it(); g.clearRect(0, 0, i.W, i.H); i.objs.forEach(o => drawObj(g, o)); if (live) drawObj(g, live); }
    function syncSel() {
      if (!sel || sel.t === 'pen') { sel$.hidden = true; return; }
      const [hw, hh] = bbox(sel), pad = 12, k = kk(), w = Math.max(34, (hw + pad) * 2 * sel.s / k), h = Math.max(34, (hh + pad) * 2 * sel.s / k);
      Object.assign(sel$.style, { width: w + 'px', height: h + 'px', left: (sel.x / k - w / 2) + 'px', top: (sel.y / k - h / 2) + 'px', transform: `rotate(${sel.r}rad)` }); sel$.hidden = false;
    }
    function show() {
      const i = it(); items.forEach(x => { if (x.isVid && x !== i) try { x.el.pause(); } catch (e) {} });
      wrp.innerHTML = ''; cv.width = i.W; cv.height = i.H; i.el.className = 'xmed'; wrp.append(i.el, cv, sel$); sel = null; live = null;
      if (i.isVid) { i.el.loop = false; i.el.currentTime = i.trim[0]; i.el.play().catch(() => {}); }
      $('.cin').value = i.cap || ''; layout(); redraw(); buildTrim(); buildThumbs();
    }
    function buildTrim() {
      const i = it(), tr = $('.xtrim'); tr.hidden = !i.isVid; if (!i.isVid) return;
      const a = $('.ra'), b = $('.rb'); a.max = b.max = i.dur.toFixed(1); a.value = i.trim[0]; b.value = i.trim[1]; paintTrim();
    }
    function paintTrim() {
      const i = it(), a = $('.ra'), b = $('.rb'), u = $('.tk u'), d = i.dur || 1;
      u.style.insetInlineStart = (i.trim[0] / d * 100) + '%'; u.style.width = ((i.trim[1] - i.trim[0]) / d * 100) + '%';
      const f = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
      $('.ta').textContent = f(i.trim[0]); $('.tb').textContent = f(i.trim[1]) + ' · ' + Math.round(i.trim[1] - i.trim[0]) + 's';
    }
    function buildThumbs() {
      const th = $('.xth'); th.hidden = !opts.multi && items.length < 2; if (th.hidden) return;
      th.innerHTML = items.map((x, n) => `<div class="t${n === cur ? ' on' : ''}" data-i="${n}"><img alt="" draggable="false" src="${x.isVid ? '' : x.url}">${x.isVid ? '<b>▶</b>' : ''}${items.length > 1 ? `<button data-d="${n}" aria-label="حذف">${IC.close}</button>` : ''}</div>`).join('') +
        (opts.multi && items.length < 8 ? `<button class="add" data-a="addg" aria-label="إضافة من المعرض">${IC.gal}</button><button class="add" data-a="addc" aria-label="كاميرا">${IC.cam}</button>` : '');
      items.forEach((x, n) => { if (x.isVid) { const im = th.querySelector(`.t[data-i="${n}"] img`); if (im) im.remove(); } });
    }
    async function addFiles(files) {
      let bad = 0; const room = 8 - items.length, start = items.length;
      for (const f of Array.from(files).slice(0, room)) { const x = await loadItem(f); if (x) { if (x.isVid && opts.video === false) { bad++; continue; } items.push(x); } else bad++; }
      if (bad) toast('في ملف مش مدعوم');
      if (items.length) { cur = Math.min(start, items.length - 1); show(); }
    }

    // ---------- الكائنات ----------
    function mk(t, extra) {
      const i = it(), u = Math.min(i.W, i.H), o = Object.assign({ t, c: st.c, x: i.W / 2, y: i.H / 2, r: 0, s: 1, lw: lwBase() }, extra);
      if (t === 'rect' || t === 'ellipse') { o.w = u * .5; o.h = u * .34; } else if (t === 'line' || t === 'arrow') o.w = u * .5;
      return o;
    }
    function add(o) { pushH(); it().objs.push(o); sel = o; st.pen = false; $('[data-a=pen]').classList.remove('on'); closePops(); syncSel(); redraw(); }
    function local(o, p) { const dx = p[0] - o.x, dy = p[1] - o.y, c = Math.cos(-o.r), s = Math.sin(-o.r); return [(dx * c - dy * s) / o.s, (dx * s + dy * c) / o.s]; }
    function hit(p) {
      const os = it().objs, k = kk();
      for (let n = os.length - 1; n >= 0; n--) { const o = os[n]; if (o.t === 'pen') continue; const [hw, hh] = bbox(o), q = local(o, p), pad = 18 * k / o.s; if (Math.abs(q[0]) <= hw + pad && Math.abs(q[1]) <= hh + pad) return o; }
      return null;
    }
    const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * it().W / r.width, (e.clientY - r.top) * it().H / r.height]; };
    const ptrs = new Map();
    cv.addEventListener('pointerdown', e => {
      closePops(); try { cv.setPointerCapture(e.pointerId); } catch (x) {} const p = pt(e); ptrs.set(e.pointerId, p);
      if (ptrs.size === 2 && sel && !st.pen) { const [a, b] = [...ptrs.values()]; if (gest && gest.type === 'move' && gest.moved === false) gest = null; gest = { type: 'pinch', d0: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, a0: Math.atan2(b[1] - a[1], b[0] - a[0]), s0: sel.s, r0: sel.r, pushed: false }; return; }
      if (ptrs.size > 1) return;
      if (st.pen) { live = { t: 'pen', c: st.c, lw: lwBase(), x: 0, y: 0, r: 0, s: 1, pts: [p] }; sel = null; syncSel(); redraw(); return; }
      const h = hit(p);
      if (h) { gest = { type: 'move', ox: p[0] - h.x, oy: p[1] - h.y, moved: false, was: sel === h }; sel = h; }
      else { sel = null; gest = null; }
      syncSel(); redraw();
    });
    cv.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return; const p = pt(e); ptrs.set(e.pointerId, p);
      if (gest && gest.type === 'pinch' && ptrs.size >= 2 && sel) {
        const [a, b] = [...ptrs.values()]; if (!gest.pushed) { pushH(); gest.pushed = true; }
        sel.s = Math.max(.15, Math.min(10, gest.s0 * (Math.hypot(b[0] - a[0], b[1] - a[1]) / gest.d0))); sel.r = gest.r0 + (Math.atan2(b[1] - a[1], b[0] - a[0]) - gest.a0); syncSel(); redraw(); return;
      }
      if (live) { live.pts.push(p); redraw(); return; }
      if (gest && gest.type === 'move' && sel) {
        const nx = p[0] - gest.ox, ny = p[1] - gest.oy; if (!gest.moved) { if (Math.hypot(nx - sel.x, ny - sel.y) < 5 * kk()) return; pushH(); gest.moved = true; }
        sel.x = nx; sel.y = ny; syncSel(); redraw();
      }
    });
    const up = e => {
      ptrs.delete(e.pointerId);
      if (live && ptrs.size === 0) {
        const o = live; live = null; const xs = o.pts.map(q => q[0]), ys = o.pts.map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        o.x = cx; o.y = cy; o.pts = o.pts.map(q => [q[0] - cx, q[1] - cy]); pushH(); it().objs.push(o); redraw(); return;
      }
      if (gest && gest.type === 'move' && !gest.moved && gest.was && sel && sel.t === 'text' && ptrs.size === 0) editText(sel);
      if (ptrs.size < 2 && gest && gest.type === 'pinch') gest = null;
      if (ptrs.size === 0 && gest && gest.type === 'move') gest = null;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    // مقبض التدوير + التكبير
    sel$.addEventListener('pointerdown', e => {
      const h = e.target.closest('[data-h]'); if (!h || !sel) return; e.stopPropagation(); e.preventDefault();
      if (h.dataset.h === 'del') { pushH(); const i = it(); i.objs = i.objs.filter(o => o !== sel); sel = null; syncSel(); redraw(); return; }
      try { h.setPointerCapture(e.pointerId); } catch (x) {} const p = pt(e), a0 = Math.atan2(p[1] - sel.y, p[0] - sel.x), d0 = Math.hypot(p[0] - sel.x, p[1] - sel.y) || 1, r0 = sel.r, s0 = sel.s; pushH();
      const mv = ev => { const q = pt(ev); sel.r = r0 + (Math.atan2(q[1] - sel.y, q[0] - sel.x) - a0); sel.s = Math.max(.15, Math.min(10, s0 * (Math.hypot(q[0] - sel.x, q[1] - sel.y) / d0))); syncSel(); redraw(); };
      const end = () => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', end); h.removeEventListener('pointercancel', end); };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
    });

    // ---------- نص ----------
    function editText(o) {
      editing = o; const t = $('.tin'), ta = t.querySelector('textarea'); t.hidden = false; ta.value = o ? o.txt : ''; setTimeout(() => ta.focus(), 60);
    }
    function textOk() {
      const t = $('.tin'), ta = t.querySelector('textarea'), s = ta.value.trim(); t.hidden = true; ta.blur();
      if (editing) { if (s) { pushH(); editing.txt = s; } else { pushH(); const i = it(); i.objs = i.objs.filter(o => o !== editing); sel = null; } editing = null; syncSel(); redraw(); return; }
      if (s) add(mk('text', { txt: s, size: Math.round(Math.min(it().W, it().H) * .09) }));
    }

    // ---------- النوافذ الصغيرة ----------
    function closePops() { v.querySelectorAll('.xpop').forEach(p => { p.hidden = true; }); v.querySelectorAll('.xtl button').forEach(b => { if (!b.matches('[data-a=pen]')) b.classList.remove('on'); }); }
    function togglePop(cls, btn) { const p = $('.xpop.' + cls), was = !p.hidden; closePops(); p.hidden = was; btn.classList.toggle('on', !was); }

    // ---------- تحويل الفيديو (قص + رسومات) ----------
    async function encodeVideo(i, setP) {
      const src = E('video'); src.src = i.url; src.playsInline = true; src.setAttribute('playsinline', ''); src.preload = 'auto';
      await new Promise((ok, no) => { src.onloadedmetadata = ok; src.onerror = no; });
      const s0 = i.trim[0], e0 = i.trim[1], total = Math.max(.5, e0 - s0), oc = E('canvas'); oc.width = i.W; oc.height = i.H; const og = oc.getContext('2d');
      src.currentTime = s0; await new Promise(ok => { src.onseeked = ok; setTimeout(ok, 1500); });
      const stream = oc.captureStream(30); let ac = null;
      try { ac = new (root.AudioContext || root.webkitAudioContext)(); const sn = ac.createMediaElementSource(src), ds = ac.createMediaStreamDestination(); sn.connect(ds); ds.stream.getAudioTracks().forEach(t => stream.addTrack(t)); await ac.resume(); } catch (e) { ac = null; }
      const mt = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm'].find(m => root.MediaRecorder && MediaRecorder.isTypeSupported(m));
      if (!mt) throw { code: 'app/novideo' };
      const rec = new MediaRecorder(stream, { mimeType: mt, videoBitsPerSecond: 800000, audioBitsPerSecond: 56000 }), chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      const done = new Promise(ok => { rec.onstop = ok; });
      const frame = () => { og.drawImage(src, 0, 0, i.W, i.H); i.objs.forEach(o => drawObj(og, o)); };
      frame(); rec.start(500); await src.play();
      await new Promise(ok => { const tick = () => { if (cancel) return ok(); frame(); setP(Math.min(1, (src.currentTime - s0) / total)); if (src.ended || src.currentTime >= e0) return ok(); requestAnimationFrame(tick); }; tick(); });
      const played = Math.max(.5, Math.min(total, src.currentTime - s0)); src.pause(); rec.state !== 'inactive' && rec.stop(); await done; stream.getTracks().forEach(t => t.stop()); ac && ac.close().catch(() => {});
      if (cancel) return null;
      return { blob: new Blob(chunks, { type: 'video/webm' }), dur: Math.max(1, Math.round(played)) };
    }
    async function imageBlob(i) {
      const oc = E('canvas'); oc.width = i.W; oc.height = i.H; const og = oc.getContext('2d'); og.fillStyle = '#000'; og.fillRect(0, 0, i.W, i.H); og.drawImage(i.el, 0, 0, i.W, i.H); i.objs.forEach(o => drawObj(og, o));
      let q = .8, b; do { b = await new Promise(ok => oc.toBlob(ok, 'image/jpeg', q)); q -= .1; } while (b && b.size > 420000 && q > .3);
      return b;
    }
    let busy = false;
    async function send() {
      if (busy || !items.length) return; busy = true; $('.cin').blur(); items[cur].cap = $('.cin').value.trim(); const out = [], pg = $('.eprog'), bar = pg.querySelector('u'), lab = pg.querySelector('b');
      try {
        for (let n = 0; n < items.length; n++) {
          const i = items[n];
          if (!i.isVid) { const b = await imageBlob(i); if (!b) throw new Error('img'); out.push({ kind: 'image', blob: b, w: i.W, h: i.H, cap: i.cap, url: URL.createObjectURL(b), mime: 'image/jpeg' }); continue; }
          i.el.pause(); pg.hidden = false; lab.textContent = items.length > 1 ? `جاري تجهيز الفيديو (${n + 1}/${items.length})…` : 'جاري تجهيز الفيديو…'; bar.style.width = '0%'; cancel = false;
          const r = await encodeVideo(i, p => { bar.style.width = Math.round(p * 100) + '%'; });
          if (!r) { pg.hidden = true; busy = false; i.el.play().catch(() => {}); return; }
          out.push({ kind: 'video', blob: r.blob, w: i.W, h: i.H, dur: r.dur, cap: i.cap, url: URL.createObjectURL(r.blob), mime: 'video/webm' });
        }
      } catch (e) { pg.hidden = true; busy = false; toast(e && e.code === 'app/novideo' ? 'الجهاز مش بيدعم معالجة الفيديو' : 'تعذّر تجهيز الملف'); return; }
      busy = false; const cb = opts.onDone; Media.popLayer(); cb && cb(out, once);
    }

    // ---------- الأحداث ----------
    v.addEventListener('click', async e => {
      const t = e.target;
      const th = t.closest('[data-d]'); if (th) { const n = +th.dataset.d; const x = items.splice(n, 1)[0]; try { URL.revokeObjectURL(x.url); } catch (z) {} if (!items.length) { Media.popLayer(); return; } cur = Math.min(cur, items.length - 1); show(); return; }
      const ti = t.closest('[data-i]'); if (ti) { items[cur].cap = $('.cin').value.trim(); cur = +ti.dataset.i; show(); return; }
      const sh = t.closest('[data-s]'); if (sh) { add(mk(sh.dataset.s)); return; }
      const em = t.closest('[data-e]'); if (em) { add(mk('emoji', { ch: em.dataset.e, size: Math.round(Math.min(it().W, it().H) * .22) })); return; }
      const co = t.closest('[data-c]'); if (co) { st.c = co.dataset.c; paintCol(); if (sel && sel.t !== 'emoji') { pushH(); sel.c = st.c; redraw(); } closePops(); return; }
      const a = t.closest('[data-a]'); if (!a) return; const k = a.dataset.a;
      if (k === 'x') Media.popLayer();
      else if (k === 'back') { const cb = opts.back; Media.popLayer(); cb && cb(); }
      else if (k === 'done') { sel = null; st.pen = false; $('[data-a=pen]').classList.remove('on'); closePops(); syncSel(); redraw(); }
      else if (k === 'undo') { const i = it(); if (i.hist.length) { i.objs = JSON.parse(i.hist.pop()); sel = null; syncSel(); redraw(); } }
      else if (k === 'pen') { st.pen = !st.pen; a.classList.toggle('on', st.pen); sel = null; closePops(); syncSel(); }
      else if (k === 'shp') togglePop('shp', a);
      else if (k === 'emo') togglePop('emp', a);
      else if (k === 'col') togglePop('cpp', a);
      else if (k === 'txt') { closePops(); st.pen = false; $('[data-a=pen]').classList.remove('on'); editText(null); }
      else if (k === 'tok') textOk();
      else if (k === 'once') { once = !once; a.classList.toggle('on', once); toast(once ? 'هتتبعت لمرة واحدة بس' : 'عادية'); }
      else if (k === 'addg') $('.fg').click();
      else if (k === 'addc') $('.fc').click();
      else if (k === 'cx') { cancel = true; }
      else if (k === 'send') send();
    });
    $('.fg').onchange = e => { const f = Array.from(e.target.files || []); e.target.value = ''; if (f.length) { items[cur].cap = $('.cin').value.trim(); addFiles(f); } };
    $('.fc').onchange = e => { const f = Array.from(e.target.files || []); e.target.value = ''; if (f.length) { items[cur].cap = $('.cin').value.trim(); addFiles(f); } };
    $('.cin').addEventListener('input', () => { if (items.length) items[cur].cap = $('.cin').value; });
    // قص الفيديو
    const trimIn = which => () => {
      const i = it(), a = $('.ra'), b = $('.rb'); let s = +a.value, e = +b.value;
      if (which === 'a') { if (s > e - 1) s = Math.max(0, e - 1); if (e - s > VMAX) e = Math.min(i.dur, s + VMAX); } else { if (e < s + 1) e = Math.min(i.dur, s + 1); if (e - s > VMAX) s = Math.max(0, e - VMAX); }
      i.trim = [s, e]; a.value = s; b.value = e; paintTrim(); try { i.el.currentTime = which === 'a' ? s : Math.max(s, e - .3); } catch (x) {}
    };
    $('.ra').addEventListener('input', trimIn('a')); $('.rb').addEventListener('input', trimIn('b'));
    const loopT = setInterval(() => { const i = items[cur]; if (i && i.isVid && !busy && i.el.readyState > 1 && (i.el.currentTime >= i.trim[1] || i.el.currentTime < i.trim[0] - .3)) { i.el.currentTime = i.trim[0]; i.el.play().catch(() => {}); } }, 120);
    $('.tin textarea').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); textOk(); } });
    const rs = () => layout(); root.addEventListener('resize', rs);
    Media.pushLayer(v, () => { closed = true; clearInterval(loopT); root.removeEventListener('resize', rs); items.forEach(x => { try { x.isVid && x.el.pause(); URL.revokeObjectURL(x.url); } catch (e) {} }); });
    (async () => { await addFiles(opts.files || []); if (!items.length) { toast('الملف مش مدعوم'); if (!closed) Media.popLayer(); } })();
    return { el: v };
  }
  root.WEdit = { open };
})(window);
