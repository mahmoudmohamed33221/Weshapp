// ===== الوسائط: ضغط الصور + تسجيل الصوت + تخزين/تحميل الملفات + مشغّل الصوت + عارض الصور =====
// الملفات بتتخزن على Firestore كقطع Base64 (قطعة ≤ 640KB) في chats/{chatId}/media/{fid}_{i}
// عشان تشتغل من غير Firebase Storage (محتاج خطة مدفوعة). لو عايز تنقل لـStorage بعدين: عدّل store.put/get بس.
(function (root) {
  'use strict';
  const Media = root.Media = {};
  const CHUNK = 640 * 1024, MAX_BYTES = 4 * 1024 * 1024;
  const now = Date.now;
  const mem = new Map();                       // fid -> {url, blob}
  let CS = null; try { CS = root.caches && root.caches.open ? root.caches.open('ws-media-v1') : null; } catch (e) { CS = null; }
  const el_ = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const ico = n => (typeof svg === 'function' ? svg(n) : '');

  Media.fid = () => 'f' + now().toString(36) + Math.random().toString(36).slice(2, 8);
  Media.cli = () => 'c' + now().toString(36) + Math.random().toString(36).slice(2, 8);

  const blobToB64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(b); });
  const b64ToBlob = (b64, mime) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime || 'application/octet-stream' }); };

  Media.remember = (fid, blob) => {
    if (!fid || !blob || mem.has(fid)) return;
    mem.set(fid, { url: URL.createObjectURL(blob), blob });
    if (CS) CS.then(c => c.put('/m/' + fid, new Response(blob, { headers: { 'Content-Type': blob.type } }))).catch(() => {});
  };

  // ---------- ضغط الصور ----------
  const loadBitmap = file => {
    if (root.createImageBitmap) { try { return root.createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => root.createImageBitmap(file)); } catch (e) {} }
    return new Promise((ok, no) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = u; });
  };
  Media.compress = file => loadBitmap(file).then(bm => {
    const w = bm.width || bm.naturalWidth, h = bm.height || bm.naturalHeight, tries = [[1280, .74], [1024, .66], [800, .58], [640, .5]];
    let i = 0;
    const once = () => {
      const t = tries[i], sc = Math.min(1, t[0] / Math.max(w, h)), cw = Math.max(1, Math.round(w * sc)), ch = Math.max(1, Math.round(h * sc)), cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch); g.drawImage(bm, 0, 0, cw, ch);
      return new Promise(ok => cv.toBlob(b => ok({ blob: b, w: cw, h: ch }), 'image/jpeg', t[1])).then(r => (r.blob && r.blob.size > 420000 && i < tries.length - 1) ? (i++, once()) : r);
    };
    return once();
  });

  // ---------- التخزين على Firestore ----------
  Media.store = db => {
    const path = (chatId, fid, i) => (chatId.indexOf('/') > 0 ? chatId : 'chats/' + chatId) + '/media/' + fid + '_' + i;   // chatId فيه / = مسار مخصص (للحالات)
    const withTo = (p, t) => Promise.race([p, new Promise((_, no) => setTimeout(() => no({ code: 'app/timeout' }), t))]);
    return {
      async put(chatId, uid, fid, blob) {
        if (blob.size > MAX_BYTES) throw { code: 'app/too-big' };
        const n = Math.max(1, Math.ceil(blob.size / CHUNK)), mime = (blob.type || 'application/octet-stream').split(';')[0];
        for (let i = 0; i < n; i++) {
          const data = await blobToB64(blob.slice(i * CHUNK, (i + 1) * CHUNK));
          await withTo(db.doc(path(chatId, fid, i)).set({ i, n, mime, from: uid, data }), 60000);
        }
        Media.remember(fid, blob);
      },
      async get(chatId, fid, mime) {
        if (mem.has(fid)) return mem.get(fid);
        if (CS) {
          try { const c = await CS, r = await c.match('/m/' + fid); if (r) { const b = await r.blob(); mem.set(fid, { url: URL.createObjectURL(b), blob: b }); return mem.get(fid); } } catch (e) {}
        }
        const d0 = await withTo(db.doc(path(chatId, fid, 0)).get(), 45000);
        if (!d0.exists) throw { code: 'app/gone' };
        const a = d0.data(), parts = [a.data];
        if (a.n > 1) {
          const rest = await Promise.all(Array.from({ length: a.n - 1 }, (_, k) => withTo(db.doc(path(chatId, fid, k + 1)).get(), 45000)));
          rest.forEach(r => parts.push(r.data().data));
        }
        const blob = new Blob(parts.map(p => b64ToBlob(p, a.mime || mime)), { type: a.mime || mime });
        Media.remember(fid, blob);
        return mem.get(fid);
      },
      async del(chatId, fid) {
        try { const d0 = await db.doc(path(chatId, fid, 0)).get(); const n = d0.exists ? d0.data().n : 1; for (let i = 0; i < n; i++) await db.doc(path(chatId, fid, i)).delete(); } catch (e) {}
      },
    };
  };

  // ---------- طابور تحميل (اتنين مع بعض بس) ----------
  const Q = []; let busy = 0;
  const pump = () => { while (busy < 2 && Q.length) { const f = Q.shift(); busy++; f().finally(() => { busy--; pump(); }); } };
  const queue = fn => new Promise((ok, no) => { Q.push(() => fn().then(ok, no)); pump(); });

  // ---------- عرض الصورة جوه الفقاعة ----------
  let io = null;
  Media.hookImage = (m, row, ctx) => {
    const box = row.querySelector('.im'); if (!box) return;
    const img = box.querySelector('img'), sk = box.querySelector('.sk'), up = box.querySelector('.up');
    const show = src => { img.onload = () => { img.classList.add('ld'); sk.classList.add('off'); }; img.src = src; };
    if (m.local) { show(m.local.url); if (m.pending && !m.fail) up.classList.add('on'); return; }
    if (!m.fid) return;
    const go = () => {
      sk.classList.remove('err'); sk.textContent = '';
      queue(() => ctx.get(m.fid, m.mime)).then(r => show(r.url)).catch(() => { sk.classList.add('err'); sk.textContent = 'اضغط لإعادة التحميل'; sk.onclick = e => { e.stopPropagation(); go(); }; });
    };
    box._go = go;
    if (!io && root.IntersectionObserver) io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); en.target._go && en.target._go(); } }), { rootMargin: '400px' });
    if (io) io.observe(box); else go();
  };

  Media.hookVideo = (m, row, ctx) => {
    const box = row.querySelector('.im'); if (!box) return;
    const vd = box.querySelector('video'), sk = box.querySelector('.sk'), up = box.querySelector('.up');
    const show = src => { vd.onloadedmetadata = () => sk.classList.add('off'); vd.src = src; };
    if (m.local) { show(m.local.url); if (m.pending && !m.fail) up.classList.add('on'); return; }
    if (!m.fid) return;
    const go = () => { queue(() => ctx.get(m.fid, m.mime || 'video/webm')).then(r => show(r.url)).catch(() => { sk.classList.add('err'); sk.textContent = 'اضغط لإعادة التحميل'; sk.onclick = e => { e.stopPropagation(); sk.classList.remove('err'); sk.textContent = ''; go(); }; }); };
    box._go = go;
    if (!io && root.IntersectionObserver) io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); en.target._go && en.target._go(); } }), { rootMargin: '400px' });
    if (io) io.observe(box); else go();
  };

  // ---------- مشغّل الصوت ----------
  let curAudio = null;
  Media.stopAudio = () => { try { curAudio && curAudio.pause(); } catch (e) {} };
  Media.hookAudio = (m, row, ctx) => {
    const btn = row.querySelector('.ap'), wave = row.querySelector('.aw'), wb = row.querySelector('.wb'), tm = row.querySelector('.ad'), spd = row.querySelector('.as');
    let au = null, loading = null, want = false, rate = 1, raf = 0, scrub = false, sp = 0;
    const total = () => au && isFinite(au.duration) && au.duration ? au.duration : (m.dur || 1);
    const prog = p => wb.style.setProperty('--p', (p * 100).toFixed(2) + '%');
    const ui = pl => { btn.innerHTML = ico(pl ? 'pause' : 'play'); row.classList.toggle('playing', pl); if (pl) row.classList.add('heard'); };
    const loop = () => { if (!au || au.paused) { raf = 0; return; } if (!scrub) { prog(Math.min(1, au.currentTime / total())); tm.textContent = (typeof dur === 'function' ? dur(au.currentTime) : ''); } raf = requestAnimationFrame(loop); };
    const attach = r => {
      au = new Audio(); au.preload = 'auto'; au.src = r.url;
      au.addEventListener('play', () => { ui(true); if (!raf) raf = requestAnimationFrame(loop); });
      au.addEventListener('pause', () => ui(false));
      au.addEventListener('ended', () => { ui(false); prog(0); tm.textContent = dur(m.dur); row.classList.add('heard'); });
      au.addEventListener('error', () => { ui(false); au = null; if (ctx.toast) ctx.toast('الجهاز مش بيدعم تشغيل الرسالة دي'); });
    };
    const load = () => {
      if (au) return Promise.resolve(au);
      if (loading) return loading;
      btn.classList.add('busy');
      const src = m.local ? Promise.resolve(m.local) : m.fid ? queue(() => ctx.get(m.fid, m.mime)) : Promise.reject();
      loading = src.then(r => { btn.classList.remove('busy'); loading = null; attach(r); return au; })
        .catch(() => { btn.classList.remove('busy'); loading = null; want = false; if (ctx.toast) ctx.toast('تعذّر تحميل الرسالة الصوتية'); return null; });
      return loading;
    };
    const playNow = a => { if (curAudio && curAudio !== a) { try { curAudio.pause(); } catch (e) {} } curAudio = a; a.playbackRate = rate; const p = a.play(); if (p && p.catch) p.catch(() => ui(false)); };
    btn.onclick = e => {
      e.stopPropagation();
      if (au) { au.paused ? playNow(au) : au.pause(); return; }
      want = true; load().then(a => { if (a && want) { want = false; playNow(a); } });
    };
    const pAt = x => { const r = wave.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left - 7) / (r.width - 14))); };
    wave.addEventListener('pointerdown', e => { e.stopPropagation(); scrub = true; sp = pAt(e.clientX); prog(sp); try { wave.setPointerCapture(e.pointerId); } catch (x) {} if (!au) load(); });
    wave.addEventListener('pointermove', e => { if (scrub) { sp = pAt(e.clientX); prog(sp); tm.textContent = dur(total() * sp); } });
    const endS = () => { if (!scrub) return; scrub = false; const set = () => { if (au) { try { au.currentTime = total() * sp; } catch (x) {} } }; au ? set() : load().then(set); };
    wave.addEventListener('pointerup', endS); wave.addEventListener('pointercancel', endS);
    spd.onclick = e => { e.stopPropagation(); rate = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1; spd.textContent = rate === 1 ? '١×' : rate === 1.5 ? '١٫٥×' : '٢×'; if (au) au.playbackRate = rate; };
    if (m.local || m.fid) load();   // تحميل مسبق
  };

  // ---------- تسجيل صوتي ----------
  const pickMime = () => {
    const c = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    if (!root.MediaRecorder) return '';
    for (const t of c) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (e) {} }
    return '';
  };
  Media.canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && root.MediaRecorder);
  // يرجّع controller: { stop(send) -> Promise<{blob,dur,pk,mime}|null> } أو يرمي خطأ
  Media.record = async ({ onLevel, onTick, onMax }) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const mime = pickMime();
    let rec; try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined); } catch (e) { stream.getTracks().forEach(t => t.stop()); throw e; }
    const R = { chunks: [], peaks: [], t0: now(), mime: mime || rec.mimeType || 'audio/webm', send: false }, MAXS = 180;
    let an = null, ctx = null; const buf = [];
    try { const AC = root.AudioContext || root.webkitAudioContext; ctx = new AC(); const src = ctx.createMediaStreamSource(stream); an = ctx.createAnalyser(); an.fftSize = 512; src.connect(an); buf.push(new Uint8Array(an.fftSize)); } catch (e) {}
    rec.ondataavailable = e => { if (e.data && e.data.size) R.chunks.push(e.data); };
    const iv = setInterval(() => {
      let p = 8;
      if (an) { const b = buf[0]; an.getByteTimeDomainData(b); let s = 0; for (let i = 0; i < b.length; i++) { const v = (b[i] - 128) / 128; s += v * v; } p = Math.min(100, Math.round(Math.sqrt(s / b.length) * 260)); }
      R.peaks.push(p); onLevel && onLevel(p);
    }, 90);
    const tk = setInterval(() => { const s = (now() - R.t0) / 1000; onTick && onTick(s); if (s >= MAXS) onMax && onMax(); }, 250);
    rec.start(250);
    return {
      stop(send) {
        return new Promise(res => {
          clearInterval(iv); clearInterval(tk);
          const fin = () => {
            try { stream.getTracks().forEach(t => t.stop()); } catch (e) {} try { ctx && ctx.close(); } catch (e) {}
            const secs = (now() - R.t0) / 1000;
            if (!send || !R.chunks.length || secs < 1) return res(send && secs < 1 ? { short: true } : null);
            const blob = new Blob(R.chunks, { type: R.mime }), n = 36, pk = []; let mx = 1; R.peaks.forEach(p => { if (p > mx) mx = p; });
            for (let i = 0; i < n; i++) { const a = Math.floor(i * R.peaks.length / n), b = Math.max(a + 1, Math.floor((i + 1) * R.peaks.length / n)); let s = 0, c = 0; for (let j = a; j < b && j < R.peaks.length; j++) { s += R.peaks[j]; c++; } pk.push(Math.max(8, Math.round((c ? s / c : 8) / mx * 100))); }
            res({ blob, dur: Math.round(secs), pk, mime: R.mime.split(';')[0] });
          };
          rec.onstop = fin;
          try { rec.state !== 'inactive' ? rec.stop() : fin(); } catch (e) { fin(); }
        });
      },
    };
  };

  // ---------- طبقات (نوافذ فوق الشاشة) ----------
  const layers = [];
  Media.pushLayer = (node, onClose) => { layers.push({ node, onClose }); document.body.appendChild(node); requestAnimationFrame(() => node.classList.add('on')); };
  Media.popLayer = () => {
    const l = layers.pop(); if (!l) return false;
    l.node.classList.remove('on'); setTimeout(() => l.node.remove(), 200);
    if (l.onClose) try { l.onClose(); } catch (e) {}
    return true;
  };
  Media.hasLayer = () => layers.length > 0;
  Media.closeAll = () => { while (layers.length) Media.popLayer(); };

  // ---------- عارض الصور (تكبير بالإصبعين + دبل تاب) ----------
  Media.view = src => {
    const v = el_('div', 'wlay view', `<button class="vc" aria-label="إغلاق">${ico('close')}</button><div class="vs"><img alt="" draggable="false"></div>`);
    const vi = v.querySelector('img'), vs = v.querySelector('.vs'); vi.src = src;
    const st = { s: 1, x: 0, y: 0 }, pts = {}; let pd = 0, last = 0, drag = null;
    const ap = () => { vi.style.transform = `translate(${st.x}px,${st.y}px) scale(${st.s})`; };
    v.querySelector('.vc').onclick = () => Media.popLayer();
    vs.addEventListener('pointerdown', e => {
      pts[e.pointerId] = e; try { vs.setPointerCapture(e.pointerId); } catch (x) {}
      const ks = Object.keys(pts);
      if (ks.length === 2) pd = Math.hypot(pts[ks[0]].clientX - pts[ks[1]].clientX, pts[ks[0]].clientY - pts[ks[1]].clientY);
      else { drag = { x: e.clientX - st.x, y: e.clientY - st.y }; const t = now(); if (t - last < 300) { st.s = st.s > 1 ? 1 : 2.5; if (st.s === 1) { st.x = 0; st.y = 0; } ap(); } last = t; }
    });
    vs.addEventListener('pointermove', e => {
      if (!pts[e.pointerId]) return; pts[e.pointerId] = e; const ks = Object.keys(pts);
      if (ks.length === 2) { const d = Math.hypot(pts[ks[0]].clientX - pts[ks[1]].clientX, pts[ks[0]].clientY - pts[ks[1]].clientY); if (pd) { st.s = Math.max(1, Math.min(5, st.s * d / pd)); ap(); } pd = d; }
      else if (drag && st.s > 1) { st.x = e.clientX - drag.x; st.y = e.clientY - drag.y; ap(); }
    });
    const up = e => { delete pts[e.pointerId]; pd = 0; drag = null; if (st.s <= 1.02) { st.s = 1; st.x = 0; st.y = 0; ap(); } };
    vs.addEventListener('pointerup', up); vs.addEventListener('pointercancel', up);
    Media.pushLayer(v);
  };

  // ---------- معاينة الصور قبل الإرسال (مع تعليق) ----------
  // onSend(items:[{blob,w,h,url}], caption)
  Media.preview = (files, onSend, toast, opts) => {
    opts = opts || {};
    const arr = Array.from(files || []).slice(0, 6).filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name || ''));
    if (!arr.length) { toast && toast('اختار صورة'); return; }
    // زرار "إعادة التقاط" (رجوع للكاميرا) بيظهر بس لو الصورة جاية من تصوير مباشر: X تبقى على الشمال وزرار الرجوع على اليمين
    const retakeBtn = opts.retake ? `<button class="vc" data-p="rt" aria-label="إعادة التصوير">${ico('back')}</button>` : '';
    const pv = el_('div', 'wlay prev', `<div class="ph">${retakeBtn}<b>معاينة</b><button class="vc" data-p="x" aria-label="إلغاء">${ico('close')}</button></div><div class="pm"><div class="spin big"></div></div><div class="pt" hidden></div><div class="pb"><div class="pin"><textarea rows="1" placeholder="أضف تعليقاً…" maxlength="300"></textarea></div><button class="onceb" data-p="o" aria-label="مرة واحدة">①</button><button class="sendb go" data-p="s" aria-label="إرسال" disabled>${ico('send')}</button></div>`);
    let once = false;
    let items = [], cur = 0; const pm = pv.querySelector('.pm'), pt = pv.querySelector('.pt'), sb = pv.querySelector('[data-p="s"]');
    const draw = () => {
      if (!items.length) { Media.popLayer(); return; } if (cur >= items.length) cur = items.length - 1;
      pm.innerHTML = '<img alt="" draggable="false">'; pm.firstChild.src = items[cur].url;
      pt.hidden = items.length < 2;
      pt.innerHTML = items.map((it, i) => `<div class="th${i === cur ? ' on' : ''}" data-i="${i}"><img src="${it.url}" alt="" draggable="false"><button data-d="${i}" aria-label="حذف">${ico('close')}</button></div>`).join('');
    };
    pv.addEventListener('click', e => {
      const d = e.target.closest('[data-d]'); if (d) { const i = +d.dataset.d; items.splice(i, 1); draw(); return; }
      const t = e.target.closest('[data-i]'); if (t) { cur = +t.dataset.i; draw(); return; }
      const p = e.target.closest('[data-p]'); if (!p) return;
      if (p.dataset.p === 'x') { Media.popLayer(); return; }
      if (p.dataset.p === 'rt') { Media.popLayer(); opts.retake(); return; }
      if (p.dataset.p === 'o') { once = !once; p.classList.toggle('on', once); if (toast) toast(once ? 'هتتبعت لمرة واحدة بس' : 'صورة عادية'); return; }
      if (!items.length) return;
      const cap = pv.querySelector('textarea').value.trim(), list = items.slice(); items = []; Media.popLayer(); onSend(list, cap, once);
    });
    Media.pushLayer(pv);
    Promise.all(arr.map(f => Media.compress(f).then(r => { r.url = URL.createObjectURL(r.blob); return r; }).catch(() => null))).then(rs => {
      items = rs.filter(Boolean); if (!items.length) { toast && toast('تعذّر قراءة الصورة'); Media.popLayer(); return; }
      sb.disabled = false; draw();
    });
  };
})(window);
