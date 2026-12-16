// ===== إضافات Weshapp: الحالات (24 ساعة) + سجل المكالمات + قفل PIN + تعديل/تحويل/بحث/رسايل مؤقتة/حظر =====
// بيتحمّل بعد app.js ويستخدم واجهة window.WS اللي app.js بيكشفها.
(function () {
  'use strict';
  const W = window.WS; if (!W || !W.db) return;
  const $ = id => document.getElementById(id);
  const db = W.db, FV = W.FV, now = Date.now;
  const E = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sheet = (html, onClick) => { const s = E('div', 'wlay sheet', '<div class="sh"><i class="gr"></i>' + html + '</div>'); s.addEventListener('click', e => { if (e.target === s) return Media.popLayer(); onClick && onClick(e, s); }); Media.pushLayer(s); return s; };
  const nameOf = uid => { for (const c of W.chats()) { if (c.members.includes(uid)) return (c.names || {})[uid] || ''; } return ''; };

  // =====================================================================
  //  إجراءات الرسايل: تعديل / تحويل
  // =====================================================================
  W.msgActions.push(
    { id: 'edit', icon: 'pen', label: 'تعديل', show: m => m.from === W.me().uid && m.kind === 'text' && m.id && !m.pending && now() - m.at.getTime() < 15 * 60000,
      run: (m, c) => {
        // شاشة تعديل زي واتساب: هيدر "تعديل الرسالة" + السهم يمين + فقاعة الرسالة + خانة نص وزرار ✓ أخضر
        const v = E('div', 'wlay edtl', `<div class="eh"><button class="ib" data-a="x" aria-label="رجوع"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16M14 6l6 6-6 6"/></svg></button><b>تعديل الرسالة</b></div><div class="eb2"><div class="bub"></div></div><div class="ef"><div class="efd"><textarea rows="1" maxlength="5000" placeholder="عدّل رسالتك"></textarea></div><button class="ok" data-a="ok" aria-label="حفظ"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5L19.500 7"/></svg></button></div>`);
        const ta = v.querySelector('textarea'); ta.value = m.text; v.querySelector('.bub').textContent = m.text; v.querySelector('.bub').dir = 'auto';
        const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 150) + 'px'; }; ta.oninput = () => { fit(); v.querySelector('.bub').textContent = ta.value || ' '; }; 
        const save = () => { const t = ta.value.trim(); if (!t) return; Media.popLayer(); if (t === m.text) return; c.ref.collection('messages').doc(m.id).update({ text: t, edited: firebase.firestore.FieldValue.increment(1) }).then(() => W.sync({ action: 'editmsg', chatId: c.id, msgId: m.id, prev: m.text })).catch(W.fail); };
        v.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'x') Media.popLayer(); else save(); });
        Media.pushLayer(v); fit(); setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 250);
      } },
    { id: 'fwd', icon: 'send', label: 'تحويل', show: m => !m.once && ['text', 'image', 'audio'].includes(m.kind),
      run: (m, c) => {
        const rows = W.chats().slice().sort((a, b) => W.ms(b.lastAt) - W.ms(a.lastAt)).map(x => { const o = x.members.find(y => y !== W.me().uid); return { o, n: (x.names || {})[o] || '' }; });
        const s = sheet('<h4 class="sht">تحويل إلى…</h4><ul class="pick">' + rows.map((r, i) => `<li data-i="${i}">${esc(r.n)}</li>`).join('') + '</ul>', async e => {
          const li = e.target.closest('[data-i]'); if (!li) return; const r = rows[+li.dataset.i]; Media.popLayer();
          try {
            const t = await W.ensureChat(r.o, r.n);
            if (m.kind === 'text') await W.sendRaw(t, { kind: 'text', text: m.text, fwd: true }, m.text);
            else {
              const rr = m.local || await W.MS.get(c.id, m.fid, m.mime), fid = Media.fid();
              await W.MS.put(t.id, W.me().uid, fid, rr.blob);
              const d = { kind: m.kind, text: m.text || '', fid, mime: m.mime, fwd: true }; ['w', 'h', 'dur', 'pk'].forEach(k => { if (m[k] != null) d[k] = m[k]; });
              await W.sendRaw(t, d, m.kind === 'image' ? '📷 صورة' : '🎤 رسالة صوتية');
            }
            W.toast('اتحوّلت لـ ' + r.n);
          } catch (x) { W.fail(x); }
        });
        s.querySelector('.pick').style.maxHeight = '55vh';
      } }
  );

  // =====================================================================
  //  إجراءات المحادثة: بحث / رسايل مؤقتة / حظر
  // =====================================================================
  const TTLS = [[0, 'إيقاف'], [86400, '٢٤ ساعة'], [604800, '٧ أيام']];
  W.chatActions.push(
    { id: 'search', icon: 'search', label: 'بحث في المحادثة', run: c => {
        const s = sheet('<input class="sin" placeholder="اكتب كلمة للبحث" autocomplete="off"><ul class="pick res"></ul>', e => {
          const li = e.target.closest('[data-k]'); if (li) { Media.popLayer(); setTimeout(() => W.jumpTo(li.dataset.k), 250); }
        });
        const inp = s.querySelector('input'), ul = s.querySelector('.res'); ul.style.maxHeight = '45vh';
        inp.oninput = () => {
          const q = inp.value.trim().toLowerCase(); if (!q) { ul.innerHTML = ''; return; }
          const hits = (c.list || []).filter(m => m.kind === 'text' && !m.deleted && m.text.toLowerCase().includes(q)).slice(-40).reverse();
          ul.innerHTML = hits.length ? hits.map(m => `<li data-k="${esc(m.key)}"><b>${esc(m.at.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }))}</b> ${esc(m.text.slice(0, 80))}</li>`).join('') : '<li class="none">مفيش نتايج</li>';
        };
        setTimeout(() => inp.focus(), 250);
      } },
    { id: 'ttl', icon: 'down', label: c => { const t = ((W.chatMeta.get(c.id) || {}).ttl) || 0; return 'رسائل مؤقتة (' + (TTLS.find(x => x[0] === t) || TTLS[0])[1] + ')'; }, run: c => {
        sheet('<h4 class="sht">الرسايل بتختفي بعد…</h4><div class="ops list">' + TTLS.map(t => `<button data-t="${t[0]}">${t[1]}</button>`).join('') + '</div>', e => {
          const b = e.target.closest('[data-t]'); if (!b) return; Media.popLayer();
          c.ref.update({ ttl: +b.dataset.t }).then(() => W.toast(+b.dataset.t ? 'الرسايل الجديدة هتختفي بعد ' + b.textContent : 'اتقفلت الرسايل المؤقتة')).catch(W.fail);
        });
      } },
    { id: 'block', icon: 'block', bad: true, label: c => ((((W.chatMeta.get(c.id) || {}).blocked) || {})[W.me().uid]) ? 'إلغاء الحظر' : 'حظر', run: c => {
        const mine = (((W.chatMeta.get(c.id) || {}).blocked) || {})[W.me().uid];
        c.ref.update({ ['blocked.' + W.me().uid]: mine ? FV.delete() : Date.now() }).then(() => W.toast(mine ? 'اتفك الحظر' : 'اتحظر')).catch(W.fail);
      } }
  );

  // الرسايل المؤقتة: بنخفي المنتهي، وصاحب الرسالة بيمسحها من السيرفر
  setInterval(() => {
    const c = W.cur(); if (!c) return; W.draw();
    (c.docs || []).forEach(m => { if (m.exp && m.exp < now() && m.from === W.me().uid && m.id) { c.ref.collection('messages').doc(m.id).delete().catch(() => {}); if (m.fid) W.MS.del(c.id, m.fid); } });
  }, 30000);

  // =====================================================================
  //  الحالات (Stories) — بتختفي بعد 24 ساعة
  // =====================================================================
  const SLIFE = 24 * 3600 * 1000, BGS = ['#0f7fb0', '#0a7560', '#7b3fe4', '#c2185b', '#ef6c00', '#37474f'];
  let sts = new Map(), stUn = [], stKey = null;   // null = لسه مشتركناش (مهم: حتى لو مفيش محادثات لازم نشوف حالاتنا)
  const pane = $('p-status');
  const stRing = (items, viewed) => `ring${viewed ? ' seen' : ''}`;

  function subscribeStatuses() {
    const me = W.me(); if (!me) return;
    const peers = [...new Set(W.chats().map(c => c.members.find(x => x !== me.uid)).filter(Boolean))], key = peers.join(',');
    if (key === stKey) return; stKey = key; stUn.forEach(u => u()); stUn = []; sts = new Map();
    const groups = [[me.uid]]; for (let i = 0; i < peers.length; i += 10) groups.push(peers.slice(i, i + 10));
    groups.forEach((g, gi) => {
      stUn.push(db.collection('statuses').where('uid', 'in', g).onSnapshot({ includeMetadataChanges: true }, s => {
        s.docChanges().forEach(ch => { if (ch.type === 'removed' || ch.doc.data().kind === 'avatar') sts.delete(ch.doc.id); else sts.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data({ serverTimestamps: 'estimate' }) }); });
        cleanOwn(); renderStatus();
      }, e => { if (e && e.code === 'permission-denied') W.toast('الحالات: انشر Rules الجديدة في Firebase'); }));
    });
  }
  function cleanOwn() {
    const me = W.me(); sts.forEach((s, id) => { if (s.exp < now() && s.uid === me.uid) { db.doc('statuses/' + id).delete().catch(() => {}); if (s.fid) W.MS.del('statuses/' + id, s.fid); sts.delete(id); } });
  }
  // حالة لسه متبعتتش للسيرفر (at لسه فاضي) بتظهر برضه بوقت الجهاز، فمتختفيش لحظة النشر
  const tmo = s => s.at && s.at.toMillis ? s.at.toMillis() : (s.cat || now());
  const alive = () => [...sts.values()].filter(s => s.exp > now() && (() => { const me = W.me(); if (!me || s.uid === me.uid) return true; if ((((W.chatMeta.get([me.uid, s.uid].sort().join('_')) || {}).blocked) || {})[s.uid]) return false; return (!s.allow || s.allow.includes(me.uid)) && !(s.deny || []).includes(me.uid); })()).sort((a, b) => tmo(a) - tmo(b));
  const stErr = e => { const c = e && (e.code || e.message) || ''; return c === 'permission-denied' ? 'الحالة اترفضت: انشر Rules الجديدة (firestore.rules) في Firebase' : c === 'app/timeout' ? 'النت بطيء، الحالة لسه بتترفع' : c === 'app/too-big' ? 'الملف كبير' : 'تعذّر نشر الحالة: ' + c; };

  // حلقة مقسّمة بعدد الحالات: الجديدة بلون التطبيق والمشاهَدة رمادي
  const ring = flags => {
    const n = flags.length, R = 30, C = 2 * Math.PI * R, gap = n > 1 ? 7 : 0, seg = C / n - gap;
    return '<svg viewBox="0 0 64 64">' + flags.map((un, i) => `<circle cx="32" cy="32" r="${R}" fill="none" stroke-width="3.5" style="stroke:${un ? 'var(--acc)' : '#3a4a50'}" stroke-dasharray="${seg} ${C - seg}" stroke-dashoffset="${-(i * C / n + gap / 2)}" transform="rotate(-90 32 32)"/>`).join('') + '</svg>';
  };
  // صورة مصغرة للحالة (نص: لونها وأول كلماتها، صورة: الصورة نفسها)
  const VT = new Map();
  const vthumb = s => { if (VT.has(s.id)) return VT.get(s.id); const pr = W.MS.get('statuses/' + s.id, s.fid, 'video/webm').then(r => new Promise((ok, no) => {
    const v = E('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = r.url;
    v.onloadeddata = () => { v.currentTime = .1; }; v.onseeked = () => { const c = E('canvas'); c.width = 96; c.height = Math.max(1, Math.round(96 * (v.videoHeight || 1) / (v.videoWidth || 1))); try { c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .7)); } catch (e) { no(e); } };
    v.onerror = no; })); VT.set(s.id, pr); pr.catch(() => VT.delete(s.id)); return pr; };
  const thumb = s => {
    const d = E('div', 'stt');
    if (s.kind === 'text') { d.style.background = s.bg || BGS[0]; d.innerHTML = '<span>' + esc(String(s.text || '').slice(0, 18)) + '</span>'; }
    else if (s.kind === 'video') { d.style.background = '#1b2a30'; vthumb(s).then(u => { d.style.backgroundImage = 'url(' + u + ')'; }).catch(() => { d.innerHTML = '<span style="font-size:16px">▶</span>'; }); }
    else { d.style.background = '#1b2a30'; W.MS.get('statuses/' + s.id, s.fid, 'image/jpeg').then(r => { d.style.backgroundImage = 'url(' + r.url + ')'; }).catch(() => {}); }
    return d;
  };
  function renderStatus() {
    const me = W.me(); if (!me) return;
    const all = alive(), mine = all.filter(s => s.uid === me.uid), by = new Map();
    all.filter(s => s.uid !== me.uid).forEach(s => { (by.get(s.uid) || by.set(s.uid, []).get(s.uid)).push(s); });
    const people = [...by.entries()].map(([uid, items]) => ({ uid, items, name: items[0].name || nameOf(uid), t: tmo(items[items.length - 1]), unseen: items.some(s => !(s.viewers || {})[me.uid]) })).sort((a, b) => (b.unseen - a.unseen) || (b.t - a.t));
    pane.innerHTML = '';
    const my = E('div', 'mystat', `<div class="avw"><div class="av ${mine.length ? 'hasst' : ''}" id="mav"></div><span class="plus">+</span></div><div class="bd"><b>حالتي</b><span>${mine.length ? mine.length + ' · ' + mine.reduce((n, s) => n + Object.keys(s.viewers || {}).length, 0) + ' مشاهدة' : 'بتختفي بعد ٢٤ ساعة'}</span></div>`);
    $('p-status').append(my); my.querySelector('#mav').replaceWith(Object.assign(avatar(W.prof().name, '', W.me().uid), { id: 'mav' }));
    if (mine.length) { const aw = my.querySelector('.avw'); aw.classList.add('st2'); aw.querySelector('#mav').replaceWith(thumb(mine[mine.length - 1])); aw.insertAdjacentHTML('afterbegin', ring(mine.map(() => true))); }
    my.querySelector('.plus').onclick = e => { e.stopPropagation(); addSheet(); };
    my.onclick = () => mine.length ? viewer(mine, W.prof().name, true) : addSheet();
    pane.append(E('h2', 'sec', 'الحالات الحديثة'));
    if (!people.length) pane.append(E('div', 'stempty', '<b>مفيش حالات جديدة</b><p>لما صحابك يضيفوا حالات هتظهر هنا</p>'));
    people.forEach(p => {
      const r = E('div', 'mystat', `<div class="avw st2"></div><div class="bd"><b></b><span>${esc(new Date(p.t).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }))}</span></div>`);
      { const aw = r.querySelector('.avw'); aw.insertAdjacentHTML('afterbegin', ring(p.items.map(s => !(s.viewers || {})[me.uid]))); aw.append(thumb(p.items[p.items.length - 1])); } r.querySelector('b').textContent = p.name; r.onclick = () => viewer(p.items, p.name, false); pane.append(r);
    });
    const f1 = E('button', 'fab2', ''); f1.innerHTML = svg('pen'); f1.onclick = textComposer;
    const f2 = E('button', 'fab', ''); f2.innerHTML = PLUS; f2.onclick = addSheet;
    pane.append(f1, f2);
  }
  // =====================================================================
  //  إضافة حالة: المعرض / الكاميرا / فيديو  ->  محرر (رسم/أشكال/نص)  ->  نشر
  // =====================================================================
  const PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5h3l1.5-2h6l1.5 2h1.5"/><path d="M20 12v5.5a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 17.500v-9"/><circle cx="12" cy="13" r="3.200"/><path d="M19 3v5M16.500 5.500h5"/></svg>';
  function addSheet() {
    sheet(`<div class="ops grid"><button data-o="g"><span class="oi t">${svg('image')}</span>المعرض</button><button data-o="c"><span class="oi g">${svg('camera')}</span>الكاميرا</button><button data-o="v"><span class="oi c">${svg('video')}</span>فيديو</button></div>`, e => {
      const b = e.target.closest('[data-o]'); if (!b) return; Media.popLayer();
      setTimeout(() => pick(b.dataset.o), 60);
    });
  }
  function pick(mode) {
    const i = E('input'); i.type = 'file'; i.hidden = true;
    i.accept = mode === 'g' ? 'image/*,video/*' : mode === 'v' ? 'video/*' : 'image/*';
    if (mode === 'g') i.multiple = true;
    if (mode === 'c' || mode === 'v') i.capture = 'environment';
    document.body.append(i);
    i.onchange = () => { const f = Array.from(i.files || []); i.remove(); if (f.length) statusEdit(f, mode === 'g'); };
    i.click();
  }
  function statusEdit(files, multi) {
    WEdit.open({ files, multi: true, onDone: async (res) => {
      W.toast('جاري رفع الحالة…');
      for (const r of res) {
        try { await postStatus(r.kind === 'video' ? { kind: 'video', w: r.w, h: r.h, dur: r.dur, ...(r.cap ? { cap: r.cap } : {}) } : { kind: 'image', w: r.w, h: r.h, ...(r.cap ? { cap: r.cap } : {}) }, r.blob); } catch (e) { W.toast(stErr(e)); }
      }
    } });
  }
  const VMAX = 30, VSIDE = 640;
  const even = n => Math.max(2, Math.round(n / 2) * 2);
  const PAL = ['#ffffff', '#111111', '#ff3b30', '#ff9500', '#ffd60a', '#34c759', '#0a84ff', '#bf5af2'];
  const TOOLS = [['pen', 'قلم', '✏️'], ['line', 'خط', '╱'], ['arrow', 'سهم', '➜'], ['rect', 'مربع', '▭'], ['ellipse', 'دايرة', '◯'], ['text', 'نص', 'T']];
  // بيرسم كل العمليات على كانفاس بإحداثيات الصورة النهائية
  function drawOps(g, ops) {
    ops.forEach(o => {
      g.save(); g.strokeStyle = g.fillStyle = o.c; g.lineWidth = o.w; g.lineCap = g.lineJoin = 'round';
      if (o.t === 'pen') { g.beginPath(); o.p.forEach((q, k) => k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); if (o.p.length === 1) g.lineTo(o.p[0][0] + .1, o.p[0][1]); g.stroke(); }
      else if (o.t === 'line' || o.t === 'arrow') {
        g.beginPath(); g.moveTo(o.a, o.b); g.lineTo(o.x, o.y); g.stroke();
        if (o.t === 'arrow') { const an = Math.atan2(o.y - o.b, o.x - o.a), L = o.w * 5; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(o.x - L * Math.cos(an - .45), o.y - L * Math.sin(an - .45)); g.moveTo(o.x, o.y); g.lineTo(o.x - L * Math.cos(an + .45), o.y - L * Math.sin(an + .45)); g.stroke(); }
      }
      else if (o.t === 'rect') g.strokeRect(Math.min(o.a, o.x), Math.min(o.b, o.y), Math.abs(o.x - o.a), Math.abs(o.y - o.b));
      else if (o.t === 'ellipse') { g.beginPath(); g.ellipse((o.a + o.x) / 2, (o.b + o.y) / 2, Math.max(1, Math.abs(o.x - o.a) / 2), Math.max(1, Math.abs(o.y - o.b) / 2), 0, 0, 7); g.stroke(); }
      else if (o.t === 'text') {
        g.font = `700 ${o.s}px Cairo,Tahoma,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'auto';
        g.lineWidth = o.s / 8; g.strokeStyle = o.c === '#111111' ? '#fff' : '#000'; g.globalAlpha = .55; g.strokeText(o.txt, o.a, o.b); g.globalAlpha = 1; g.fillText(o.txt, o.a, o.b);
      }
      g.restore();
    });
  }
  function editor(file) {
    const isVid = /^video\//.test(file.type) || /\.(mp4|mov|webm|3gp|mkv)$/i.test(file.name || '');
    const url = URL.createObjectURL(file);
    const v = E('div', 'wlay edt', `<div class="et"><button class="vc" data-a="x">${svg('close')}</button><div class="tl"></div><button class="vc" data-a="u" title="تراجع">↶</button><button class="vc" data-a="z" title="مسح الكل">${svg('trash')}</button></div><div class="stg"><div class="wrp"></div></div><div class="capw"><input class="cin" maxlength="200" placeholder="أضف تعليقًا…"></div><div class="eb"><div class="pal"></div><button class="sendb go" data-a="s">${svg('send')}</button></div><div class="tin" hidden><input maxlength="60" placeholder="اكتب النص…"><button data-a="tok">${svg('check')}</button></div><div class="eprog" hidden><div><b>جاري تجهيز الفيديو…</b><i><u></u></i><button data-a="cx">إلغاء</button></div></div>`);
    const wrp = v.querySelector('.wrp'), stg = v.querySelector('.stg'), ops = [], st = { tool: 'pen', c: PAL[2] };
    let W0 = 0, H0 = 0, el = null, cv = null, g = null, live = null, cancel = false, dur = 0;
    const clean = () => { cancel = true; try { URL.revokeObjectURL(url); } catch (e) {} };
    const layout = () => {
      if (!W0) return; const sw = stg.clientWidth, sh = stg.clientHeight, s = Math.min(sw / W0, sh / H0);
      wrp.style.width = Math.floor(W0 * s) + 'px'; wrp.style.height = Math.floor(H0 * s) + 'px';
    };
    const redraw = () => { g.clearRect(0, 0, W0, H0); drawOps(g, ops); if (live) drawOps(g, [live]); };
    const lw = () => Math.max(3, Math.round(Math.max(W0, H0) * .007));
    const setup = (w, h) => {
      const mx = isVid ? VSIDE : 1280, sc = Math.min(1, mx / Math.max(w, h)); W0 = isVid ? even(w * sc) : Math.round(w * sc); H0 = isVid ? even(h * sc) : Math.round(h * sc);
      cv = E('canvas'); cv.width = W0; cv.height = H0; g = cv.getContext('2d'); wrp.append(cv); layout(); addEventListener('resize', layout);
      const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W0 / r.width, (e.clientY - r.top) * H0 / r.height]; };
      let a = 0, b = 0, down = false;
      cv.onpointerdown = e => {
        const [x, y] = pt(e);
        if (st.tool === 'text') { askText(x, y); return; }
        down = true; a = x; b = y; cv.setPointerCapture(e.pointerId);
        live = st.tool === 'pen' ? { t: 'pen', c: st.c, w: lw(), p: [[x, y]] } : { t: st.tool, c: st.c, w: lw(), a, b, x, y }; redraw();
      };
      cv.onpointermove = e => { if (!down || !live) return; const [x, y] = pt(e); if (live.t === 'pen') live.p.push([x, y]); else { live.x = x; live.y = y; } redraw(); };
      const up = () => { if (!down) return; down = false; if (live) { const o = live; live = null; const tiny = o.t !== 'pen' && Math.hypot(o.x - o.a, o.y - o.b) < 6; if (!tiny) ops.push(o); } redraw(); };
      cv.onpointerup = up; cv.onpointercancel = up;
    };
    const askText = (x, y) => {
      const t = v.querySelector('.tin'), inp = t.querySelector('input'); t.hidden = false; inp.value = ''; setTimeout(() => inp.focus(), 50);
      t._ok = () => { const s = inp.value.trim(); t.hidden = true; inp.blur(); if (s) { ops.push({ t: 'text', c: st.c, a: x, b: y, s: Math.round(Math.max(W0, H0) * .055), txt: s }); redraw(); } };
    };
    // أدوات + ألوان
    const tl = v.querySelector('.tl'), pal = v.querySelector('.pal');
    tl.innerHTML = TOOLS.map(t => `<button data-t="${t[0]}" title="${t[1]}" class="${t[0] === st.tool ? 'on' : ''}">${t[2]}</button>`).join('');
    pal.innerHTML = PAL.map(c => `<i data-c="${c}" style="background:${c}" class="${c === st.c ? 'on' : ''}"></i>`).join('');
    // الوسيط نفسه
    if (isVid) {
      el = E('video'); el.src = url; el.muted = true; el.loop = true; el.autoplay = true; el.playsInline = true; el.setAttribute('playsinline', '');
      el.onloadedmetadata = () => { dur = el.duration || 0; setup(el.videoWidth || 640, el.videoHeight || 360); if (dur > VMAX) W.toast('الفيديو أطول من ' + VMAX + ' ثانية، هيتقص أول ' + VMAX + ' ثانية'); el.play().catch(() => {}); };
      el.onerror = () => { W.toast('الفيديو ده مش مدعوم'); Media.popLayer(); };
      wrp.append(el);
    } else {
      el = E('img'); el.onload = () => setup(el.naturalWidth, el.naturalHeight); el.onerror = () => { W.toast('تعذّر فتح الصورة'); Media.popLayer(); }; el.src = url; wrp.append(el);
    }
    // تحويل الفيديو: رسم كل إطار + الرسومات على كانفاس وتسجيله (حجم صغير يناسب Firestore)
    async function encodeVideo(setP) {
      const src = E('video'); src.src = url; src.playsInline = true; src.setAttribute('playsinline', ''); src.preload = 'auto';
      await new Promise((ok, no) => { src.onloadedmetadata = ok; src.onerror = no; });
      const total = Math.min(src.duration || VMAX, VMAX), oc = E('canvas'); oc.width = W0; oc.height = H0; const og = oc.getContext('2d');
      const stream = oc.captureStream(30); let ac = null;
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); const sn = ac.createMediaElementSource(src), ds = ac.createMediaStreamDestination(); sn.connect(ds); ds.stream.getAudioTracks().forEach(t => stream.addTrack(t)); await ac.resume(); } catch (e) { ac = null; }
      const mt = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
      if (!mt) throw { code: 'app/novideo' };
      const rec = new MediaRecorder(stream, { mimeType: mt, videoBitsPerSecond: 800000, audioBitsPerSecond: 56000 }), chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      const done = new Promise(ok => { rec.onstop = ok; });
      const frame = () => { og.drawImage(src, 0, 0, W0, H0); drawOps(og, ops); };
      frame(); rec.start(500); await src.play();
      await new Promise(ok => {
        const tick = () => { if (cancel) return ok(); frame(); setP(Math.min(1, src.currentTime / total)); if (src.ended || src.currentTime >= total) return ok(); requestAnimationFrame(tick); };
        tick();
      });
      src.pause(); rec.state !== 'inactive' && rec.stop(); await done; stream.getTracks().forEach(t => t.stop()); ac && ac.close().catch(() => {});
      if (cancel) return null;
      return { blob: new Blob(chunks, { type: 'video/webm' }), dur: Math.round(total) };
    }
    const capOf = () => { const t = v.querySelector('.cin').value.trim(); return t ? { cap: t } : {}; };
    async function post() {
      if (!W0) return;
      if (!isVid) {
        const oc = E('canvas'); oc.width = W0; oc.height = H0; const og = oc.getContext('2d'); og.fillStyle = '#000'; og.fillRect(0, 0, W0, H0); og.drawImage(el, 0, 0, W0, H0); drawOps(og, ops);
        let q = .8, b; do { b = await new Promise(ok => oc.toBlob(ok, 'image/jpeg', q)); q -= .12; } while (b && b.size > 420000 && q > .3);
        Media.popLayer(); W.toast('جاري رفع الحالة…'); try { await postStatus({ kind: 'image', w: W0, h: H0, ...capOf() }, b); } catch (e) { W.toast(stErr(e)); } return;
      }
      const pg = v.querySelector('.eprog'), bar = pg.querySelector('u'); pg.hidden = false; el.pause();
      try {
        const r = await encodeVideo(p => { bar.style.width = Math.round(p * 100) + '%'; });
        if (!r) return;
        Media.popLayer(); W.toast('جاري رفع الفيديو…'); await postStatus({ kind: 'video', w: W0, h: H0, dur: r.dur, ...capOf() }, r.blob);
      } catch (e) { pg.hidden = true; el.play().catch(() => {}); W.toast(e && e.code === 'app/novideo' ? 'الجهاز مش بيدعم معالجة الفيديو' : stErr(e)); }
    }
    v.addEventListener('click', e => {
      const t = e.target.closest('[data-t]'); if (t) { st.tool = t.dataset.t; tl.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); return; }
      const c = e.target.closest('[data-c]'); if (c) { st.c = c.dataset.c; pal.querySelectorAll('i').forEach(i => i.classList.toggle('on', i === c)); return; }
      const a = e.target.closest('[data-a]'); if (!a) return; const k = a.dataset.a;
      if (k === 'x') Media.popLayer(); else if (k === 'u') { ops.pop(); redraw(); } else if (k === 'z') { ops.length = 0; redraw(); }
      else if (k === 'tok') v.querySelector('.tin')._ok && v.querySelector('.tin')._ok(); else if (k === 'cx') { cancel = true; v.querySelector('.eprog').hidden = true; el.play().catch(() => {}); cancel = false; }
      else if (k === 's') post();
    });
    v.querySelector('.tin input').addEventListener('keydown', e => { if (e.key === 'Enter') { const t = v.querySelector('.tin'); t._ok && t._ok(); } });
    Media.pushLayer(v, () => { clean(); removeEventListener('resize', layout); });
  }
  async function postStatus(data, blob) {
    const me = W.me(), ref = db.collection('statuses').doc(), doc = { uid: me.uid, name: W.prof().name, ...(() => { const a = W.audOf('st'); const o = {}; if (a.allow) o.allow = a.allow; if (a.deny) o.deny = a.deny; return o; })(), at: W.now(), cat: now(), exp: now() + SLIFE, viewers: {}, ...data };
    if (blob) { doc.fid = Media.fid(); await W.MS.put('statuses/' + ref.id, me.uid, doc.fid, blob); }
    await Promise.race([ref.set(doc), new Promise((_, no) => setTimeout(() => no({ code: 'app/timeout' }), 25000))]);
    W.toast('اتنشرت الحالة ✓'); subscribeStatuses(); renderStatus();
  }
  function textComposer() {
    let bg = 0; const v = E('div', 'wlay stc', `<button class="vc" data-a="x">${svg('close')}</button><button class="vc cl" data-a="c">🎨</button><textarea maxlength="300" placeholder="اكتب حالتك…"></textarea><button class="sendb go" data-a="s">${svg('send')}</button>`);
    const paint = () => { v.style.background = BGS[bg]; }; paint();
    const ta = v.querySelector('textarea'), autosize = () => { let fs = 30; ta.style.fontSize = fs + 'px'; ta.style.height = 'auto'; const max = v.clientHeight - 260; while (fs > 16 && ta.scrollHeight > max) { fs -= 2; ta.style.fontSize = fs + 'px'; ta.style.height = 'auto'; } ta.style.height = Math.min(ta.scrollHeight, max) + 'px'; };
    ta.addEventListener('input', autosize); setTimeout(autosize, 50);
    v.addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'x') Media.popLayer(); else if (a.dataset.a === 'c') { bg = (bg + 1) % BGS.length; paint(); }
      else { const t = v.querySelector('textarea').value.trim(); if (!t) return; Media.popLayer(); postStatus({ kind: 'text', text: t, bg: BGS[bg] }).catch(e => W.toast(stErr(e))); } });
    Media.pushLayer(v); setTimeout(() => v.querySelector('textarea').focus(), 300);
  }
  // بنصغّر الخط لحد ما الكلام كله يتحط بين الهيدر والفوتر
  function fitText(p, box) { let fs = 30; p.style.fontSize = fs + 'px'; requestAnimationFrame(() => { while (fs > 14 && p.scrollHeight > box.clientHeight - 8) { fs -= 2; p.style.fontSize = fs + 'px'; } }); }
  function viewer(items, name, own) {
    let i = items.findIndex(s => !(s.viewers || {})[W.me().uid]); if (own || i < 0) i = 0;
    const v = E('div', 'wlay stv', `<div class="bars"></div><div class="hd"><div class="who2"></div><b></b><span class="eye"></span><button class="vc" data-a="x">${svg('close')}</button></div><div class="body"></div>${!own ? `<div class="rpl"><button data-a="q1">👍</button><button data-a="q2">❤️</button><input type="text" placeholder="رد" enterkeyhint="send" autocomplete="off"><button data-a="rs" class="rps" aria-label="إرسال">${svg('send')}</button></div>` : ''}${own ? `<div class="ft"><button data-a="v">👁 المشاهدين</button><button data-a="d" class="bad">${svg('trash')}</button></div>` : ''}`);
    let timer = null, t0 = 0, left = 5000, paused = false;
    v.querySelector('.who2').append(avatar(name, 'sm', own ? W.me().uid : items[0].uid)); v.querySelector('.hd b').textContent = own ? 'حالتي' : name;
    let vid = null;
    const stop = () => { clearInterval(timer); if (vid) { try { vid.pause(); } catch (e) {} vid = null; } };
    const go = n => { if (n < 0) n = 0; if (n >= items.length) return Media.popLayer(); i = n; show(); };
    async function show() {
      stop(); const s = items[i], body = v.querySelector('.body'); body.innerHTML = ''; body.style.background = ''; body.style.paddingBottom = ''; const oc = v.querySelector('.cap'); if (oc) oc.remove();
      if (s.cap && s.kind !== 'text') { const c = E('div', 'cap'); c.textContent = s.cap; c.dir = 'auto'; v.append(c); body.style.paddingBottom = (c.offsetHeight + (own ? 70 : 24)) + 'px'; c.style.bottom = (own ? 64 : 18) + 'px'; }
      v.querySelector('.bars').innerHTML = items.map((_, k) => `<i class="${k < i ? 'd' : ''}"><u></u></i>`).join('');
      v.querySelector('.eye').textContent = own ? Object.keys(s.viewers || {}).length + ' 👁' : '';
      if (s.kind === 'text') { body.style.background = s.bg || BGS[0]; const p = E('p', 'stx', esc(s.text)); body.append(p); fitText(p, body); }
      else if (s.kind === 'video') { body.style.background = '#000'; vid = E('video'); vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.className = 'stvid'; body.append(vid);
        try { const r = await W.MS.get('statuses/' + s.id, s.fid, 'video/webm'); if (items[i] !== s) return; vid.src = r.url; vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); }); } catch (e) { body.append(E('p', 'stx', 'تعذّر تحميل الفيديو')); } }
      else { const im = E('img'); im.draggable = false; body.append(im); body.style.background = '#000';
        try { const r = await W.MS.get('statuses/' + s.id, s.fid, 'image/jpeg'); if (items[i] === s) im.src = r.url; } catch (e) { body.append(E('p', 'stx', 'تعذّر تحميل الصورة')); } }
      if (!own && !(s.viewers || {})[W.me().uid]) db.doc('statuses/' + s.id).update({ ['viewers.' + W.me().uid]: now() }).catch(() => {});
      left = 5000; t0 = now(); const seg = v.querySelectorAll('.bars i')[i].querySelector('u'), cur = vid;
      if (cur) { timer = setInterval(() => { const d = isFinite(cur.duration) && cur.duration > 0 ? cur.duration : (s.dur || 10);
          if (paused) { if (!cur.paused) cur.pause(); } else if (cur.paused && !cur.ended && cur.readyState > 2) cur.play().catch(() => {});
          seg.style.width = Math.min(100, cur.currentTime / d * 100) + '%'; if (cur.ended || (cur.currentTime >= d && cur.readyState > 0)) go(i + 1); }, 80); return; }
      timer = setInterval(() => { if (paused) { t0 = now() - (5000 - left); return; } const p = (now() - t0) / 5000; left = 5000 - (now() - t0); seg.style.width = Math.min(100, p * 100) + '%'; if (p >= 1) go(i + 1); }, 60);
    }
    { const ri = v.querySelector('.rpl input'); if (ri) { ri.onfocus = () => { paused = true; }; ri.onblur = () => { paused = false; }; ri.onkeydown = e => { if (e.key === 'Enter') v.querySelector('.rps').click(); }; } }
    let holdT = 0, held = false;
    v.addEventListener('pointerdown', e0 => { if (e0.target.closest('.rpl')) return; clearTimeout(holdT); holdT = setTimeout(() => { held = true; paused = true; v.classList.add('held'); }, 220); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => v.addEventListener(n, () => { clearTimeout(holdT); if (held) { paused = false; v.classList.remove('held'); setTimeout(() => { held = false; }, 80); } }));
    v.addEventListener('click', e => {
      if (held) return;
      if (e.target.closest('.rpl input')) return;
      const a = e.target.closest('[data-a]');
      if (a) { if (a.dataset.a === 'x') Media.popLayer();
        else if (a.dataset.a === 'd') { const s = items[i]; Media.popLayer(); db.doc('statuses/' + s.id).delete().then(() => { if (s.fid) W.MS.del('statuses/' + s.id, s.fid); sts.delete(s.id); renderStatus(); }).catch(W.fail); }
        else if (a.dataset.a === 'v') { const vm = items[i].viewers || {}, vs = Object.keys(vm).sort((p, q) => (+vm[q] || 0) - (+vm[p] || 0));
          const sh = sheet('<h4 class="sht">المشاهدين <small>' + vs.length + '</small></h4><ul class="vwl">' + (vs.length ? vs.map(u => `<li data-u="${esc(u)}"><i></i><span><b>${esc(nameOf(u) || 'مستخدم')}</b><small>${esc(+vm[u] ? new Date(+vm[u]).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '')}</small></span></li>`).join('') : '<li class="none">لسه محدش شاف</li>') + '</ul>');
          document.querySelectorAll('.vwl li[data-u]').forEach(li => li.querySelector('i').replaceWith(avatar(nameOf(li.dataset.u) || '؟', 'sm', li.dataset.u))); }
        else if (a.dataset.a === 'q1' || a.dataset.a === 'q2' || a.dataset.a === 'rs') {
          const inp = v.querySelector('.rpl input'), s0 = items[i], txt = a.dataset.a === 'q1' ? '👍' : a.dataset.a === 'q2' ? '❤️' : inp.value.trim(); if (!txt) return;
          const rp = { id: s0.id, f: s0.uid, k: 'status', t: 'حالة · ' + (s0.kind === 'text' ? String(s0.text || '').slice(0, 40) : s0.kind === 'video' ? '🎬 فيديو' : '📷 صورة'), cid: 'statuses/' + s0.id };
          if (s0.kind === 'image' && s0.fid) { rp.fid = s0.fid; rp.mime = 'image/jpeg'; }
          inp.value = ''; inp.blur(); paused = false; W.replyStatus(s0.uid, name, txt, rp).then(ok => { if (ok) W.toast('تم إرسال ردك'); }); }
        return; }
      const x = e.clientX / innerWidth; go(x < .4 ? i + 1 : x > .6 ? i - 1 : i);      // يسار = التالي (عربي)
    });
    Media.pushLayer(v, stop); show();
  }

  // =====================================================================
  //  سجل المكالمات
  // =====================================================================
  async function loadCalls() {
    const me = W.me(), box = $('calllist'); if (!me || !box) return;
    // أول حاجة بنرسم من الكاش المحلي (لو موجود) عشان القائمة تبان فورًا، وبعدين بنحدّثها من السيرفر
    try {
      const [ca, cb] = await Promise.all([db.collection('calls').where('caller', '==', me.uid).limit(40).get({ source: 'cache' }), db.collection('calls').where('callee', '==', me.uid).limit(40).get({ source: 'cache' })]);
      if (ca.size || cb.size) paintCalls(me, box, [...ca.docs, ...cb.docs]);
    } catch (e) {}
    try {
      const [a, b] = await Promise.all([db.collection('calls').where('caller', '==', me.uid).limit(40).get(), db.collection('calls').where('callee', '==', me.uid).limit(40).get()]);
      paintCalls(me, box, [...a.docs, ...b.docs]);
    } catch (e) { if (!box.children.length) box.innerHTML = '<p class="hint">تعذّر تحميل السجل</p>'; }
  }
  function paintCalls(me, box, docs) {
    try {
      const rows = docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.state !== 'ringing' && c.ts).sort((x, y) => y.ts - x.ts).slice(0, 50);
      box.innerHTML = '';
      if (!rows.length) { box.append(E('p', 'hint', 'مفيش مكالمات لسه')); return; }
      rows.forEach(c => {
        const out = c.caller === me.uid, peer = out ? c.callee : c.caller, nm = (out ? c.calleeName : c.callerName) || nameOf(peer) || '—', missed = !out && ['missed', 'ended'].includes(c.state) && !c.startedAt;
        const st = c.state === 'declined' ? 'مرفوضة' : c.state === 'busy' ? 'مشغول' : !c.startedAt ? (out ? 'لم يتم الرد' : 'فائتة') : (out ? 'صادرة' : 'واردة');
        const li = E('li', 'ch', `<div class="avh"></div><div class="bd"><div class="l1"><span class="nm"></span><span class="tm"></span></div><div class="l2"><span class="pv ${missed ? 'bad' : ''}"><span>${svg(c.kind === 'video' ? 'video' : 'call')} ${st}</span></span></div></div><button class="ib cb2" aria-label="اتصال">${svg(c.kind === 'video' ? 'video' : 'call')}</button>`);
        li.querySelector('.avh').replaceWith(avatar(nm)); li.querySelector('.nm').textContent = nm; li.querySelector('.tm').textContent = listTime(new Date(c.ts));
        li.querySelector('.cb2').onclick = () => Calls.start(peer, nm, c.kind || 'audio'); box.append(li);
      });
    } catch (e) { box.innerHTML = '<p class="hint">تعذّر تحميل السجل</p>'; }
  }

  W.onTab = t => { if (t === 'status') { subscribeStatuses(); renderStatus(); } if (t === 'calls') loadCalls(); };

  // =====================================================================
  //  قفل التطبيق بـ PIN
  // =====================================================================
  const PK = 'wsPin', hasPin = () => { try { return !!localStorage.getItem(PK); } catch (e) { return false; } };
  const hashPin = p => sha256('ws:' + p);
  let lockEl = null, awayAt = 0, fails = 0, until = 0;
  function pinPad(title, sub, done, opts = {}) {
    let v = ''; const o = E('div', 'alock', `<h2>${title}</h2><p class="sb">${sub || ''}</p><div class="dots">${'<i></i>'.repeat(4)}</div><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => `<button data-k="${k}"${k === '' ? ' disabled' : ''}>${k}</button>`).join('')}</div>${opts.forgot ? '<button class="fg">نسيت الرمز؟ تسجيل خروج</button>' : ''}${opts.cancel ? '<button class="fg" data-c="1">إلغاء</button>' : ''}`);
    const dots = () => o.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('on', i < v.length));
    o.addEventListener('click', async e => {
      if (e.target.closest('.fg') && !e.target.closest('[data-c]')) { try { localStorage.removeItem(PK); } catch (x) {} unlock(); W.auth.signOut(); return; }
      if (e.target.closest('[data-c]')) { o.remove(); return; }
      const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k;
      if (k === '⌫') v = v.slice(0, -1); else if (v.length < 4) v += k; dots();
      if (v.length === 4) { const r = await done(v, o); if (r === false) { v = ''; dots(); o.classList.add('shake'); setTimeout(() => o.classList.remove('shake'), 400); } }
    });
    document.body.append(o); return o;
  }
  function lock() {
    if (!hasPin() || lockEl) return;
    lockEl = pinPad('أدخل رمز القفل', 'Weshapp مقفول', async (v, o) => {
      if (now() < until) { o.querySelector('.sb').textContent = 'استنى ' + Math.ceil((until - now()) / 1000) + ' ثانية'; return false; }
      const ok = (await hashPin(v)) === localStorage.getItem(PK);
      if (ok) { fails = 0; unlock(); return true; }
      if (++fails >= 5) { until = now() + 30000; fails = 0; o.querySelector('.sb').textContent = 'محاولات كتير — استنى ٣٠ ثانية'; } else o.querySelector('.sb').textContent = 'الرمز غلط'; return false;
    }, { forgot: true });
  }
  function unlock() { if (lockEl) { lockEl.remove(); lockEl = null; } }
  const paintLock = () => { const b = $('applock'); if (b) b.textContent = hasPin() ? 'مفعّل' : 'مقفول'; };
  function setupPin() {
    if (hasPin()) { sheet('<div class="ops list"><button data-o="off" class="bad">إيقاف قفل التطبيق</button></div>', e => { if (e.target.closest('[data-o]')) { Media.popLayer(); try { localStorage.removeItem(PK); } catch (x) {} paintLock(); W.toast('اتقفل القفل'); } }); return; }
    let first = '';
    const p = pinPad('اختار رمز من ٤ أرقام', '', async (v, o) => {
      if (!first) { first = v; o.querySelector('h2').textContent = 'أكّد الرمز'; return false; }
      if (v !== first) { first = ''; o.querySelector('h2').textContent = 'اختار رمز من ٤ أرقام'; o.querySelector('.sb').textContent = 'مش متطابق، ابدأ تاني'; return false; }
      localStorage.setItem(PK, await hashPin(v)); o.remove(); paintLock(); W.toast('تم تفعيل قفل التطبيق ✓');
    }, { cancel: true });
  }
  const lk = $('applock'); if (lk) lk.onclick = setupPin; paintLock();
  lock();                                                       // أول ما التطبيق يفتح
  document.addEventListener('visibilitychange', () => { if (document.hidden) awayAt = now(); else if (awayAt && now() - awayAt > 20000) lock(); });

  // =====================================================================
  //  اتاحة القفل للدردشات المقفولة (app.js بيستخدمهم)
  // =====================================================================
  W.hasPin = hasPin;
  W.askPin = cb => pinPad('أدخل رمز القفل', 'للدخول للدردشات المقفولة', async (v, o) => {
    if (now() < until) { o.querySelector('.sb').textContent = 'استنى ' + Math.ceil((until - now()) / 1000) + ' ثانية'; return false; }
    if ((await hashPin(v)) === localStorage.getItem(PK)) { fails = 0; o.remove(); cb(); return true; }
    if (++fails >= 5) { until = now() + 30000; fails = 0; o.querySelector('.sb').textContent = 'محاولات كتير — استنى ٣٠ ثانية'; } else o.querySelector('.sb').textContent = 'الرمز غلط';
    return false;
  }, { cancel: true });

  // =====================================================================
  //  صفحة بيانات الشخص (زي واتساب): بتفتح لما تدوس على صورته أو اسمه فوق في الشات
  // =====================================================================
  const fmtPhone = p => { p = String(p || '').replace(/\D/g, ''); if (!p) return ''; return '+' + (p.replace(/^(20)(\d{2})(\d{4})(\d{4})$/, '$1 $2 $3 $4')); };
  W.contact = c => {
    if (!c) return;
    const meta = () => W.chatMeta.get(c.id) || {}, act = id => W.chatActions.find(z => z.id === id);
    const info = (meta().info || {})[c.other] || {}, hint = W.HINT[c.other] || {};
    const theyBlk = !!((meta().blocked || {})[c.other]);
    const phone = theyBlk ? '' : fmtPhone(info.phone || hint.phone), handle = info.handle || hint.handle || '';
    const imgs = (c.list || []).filter(m => m.kind === 'image' && !m.once && !m.deleted && (m.local || m.fid)).slice().reverse();
    const links = (c.list || []).filter(m => m.kind === 'text' && !m.deleted && /https?:\/\/|www\./i.test(m.text || '')).length;
    const voices = (c.list || []).filter(m => m.kind === 'audio' && !m.deleted).length;
    const v = E('div', 'wlay cinfo', `
      <div class="ct"><button class="ib cx" data-a="x" aria-label="رجوع">${svg('back')}</button><button class="ib" data-a="m" aria-label="المزيد">${svg('dots')}</button></div>
      <div class="hero"><div class="avh"></div><h2></h2><div class="ph"></div><div class="pidl" dir="ltr"></div><div class="ps"></div></div>
      <div class="acts"><button data-a="a">${svg('call')}صوتية</button><button data-a="v">${svg('video')}فيديو</button><button data-a="s">${svg('search')}بحث</button></div>
      <div class="card2">
        <div class="mh"><b>وسائط وروابط ومستندات</b><span>${num(imgs.length + links + voices)}</span></div>
        <div class="strip"></div>
      </div>
      <div class="card2">
        <button class="row2" data-a="mute">${svg('bellOff')}<span class="rt">كتم الإشعارات<small>جوه التطبيق</small></span><i class="sw"></i></button>
        <button class="row2" data-a="ttl">${svg('timer')}<span class="rt">رسائل ذاتية الاختفاء<small class="ttlv"></small></span></button>
        <button class="row2" data-a="lock">${svg('lock')}<span class="rt">قفل الدردشة<small>اقفل الدردشة دي وخبّيها في "الدردشات المقفولة"</small></span><i class="sw"></i></button>
        <button class="row2" data-a="fav">${svg('star')}<span class="rt">إضافة إلى المفضلة</span><i class="sw"></i></button>
      </div>
      <div class="card2">
        <button class="row2 bad" data-a="clr">${svg('trash')}<span class="rt">مسح محتوى الدردشة</span></button>
        <button class="row2 bad" data-a="blk">${svg('block')}<span class="rt blk"></span></button>
      </div>`);
    const hero = v.querySelector('.hero'); hero.querySelector('.avh').replaceWith(avatar(c.name, '', c.other));
    if (!theyBlk) { hero.querySelector('.av') && (hero.querySelector('.av').style.cursor = 'pointer'); }
    hero.querySelector('.avh, .av') && hero.addEventListener('click', ev => { if (ev.target.closest('.av') && !theyBlk) W.viewAvatar(c.other); });
    upAv(hero, c.other);
    hero.querySelector('h2').textContent = c.name;
    hero.querySelector('.ph').textContent = phone || (handle ? '@' + handle : '');
    hero.querySelector('.pidl').textContent = handle ? 'ID: @' + handle : '';
    const strip = v.querySelector('.strip');
    if (!imgs.length) strip.append(E('div', 'none', links || voices ? 'مفيش صور في المحادثة دي' : 'لسه مفيش وسائط أو روابط'));
    imgs.slice(0, 16).forEach(m => {
      const tb = E('div', 'tb', '<img alt="" draggable="false">'), im = tb.firstChild; strip.append(tb); let url = '';
      (m.local ? Promise.resolve(m.local) : W.MS.get(c.id, m.fid, m.mime)).then(r => { url = r.url; im.src = url; }).catch(() => {});
      tb.onclick = () => { if (url) Media.view(url); };
    });
    const ttlName = () => { const t = meta().ttl || 0; return (TTLS.find(x => x[0] === t) || TTLS[0])[1]; };
    const paint = () => {
      const ps = v.querySelector('.ps'), sub = $('psub'); ps.textContent = sub ? sub.textContent : ''; ps.className = 'ps' + (sub && sub.className === 'on' ? ' on' : '');
      [['mute', 'mute'], ['lock', 'lock'], ['fav', 'fav']].forEach(([a, k]) => v.querySelector(`[data-a="${a}"] .sw`).classList.toggle('on', W.flagOn(c.other, k)));
      v.querySelector('.ttlv').textContent = ttlName();
      const bl = act('block'); v.querySelector('.blk').textContent = bl ? (typeof bl.label === 'function' ? bl.label(c) : bl.label) + ' ' + c.name : '';
    };
    if (theyBlk) v.querySelectorAll('.acts [data-a=a],.acts [data-a=v]').forEach(b => { b.classList.add('off'); b.disabled = true; });
    paint(); const iv = setInterval(paint, 1000);
    v.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'x') return Media.popLayer();
      if (a === 'a' || a === 'v') { Media.popLayer(); return Calls.start(c.other, c.name, a === 'a' ? 'audio' : 'video'); }
      if (a === 's') { Media.popLayer(); const s = act('search'); return s && setTimeout(() => s.run(c), 250); }
      if (a === 'ttl') { const t = act('ttl'); return t && t.run(c); }
      if (a === 'mute' || a === 'fav' || a === 'lock') { W.toggleFlag(c.other, a); return paint(); }
      if (a === 'clr') return W.confirmSheet('مسح كل الرسايل من عندك؟', 'مسح', () => W.clearChat(c));
      if (a === 'blk') { const bl = act('block'); if (bl) bl.run(c); return; }
      if (a === 'm') return sheet('<div class="ops list"><button data-o="clr" class="bad">' + svg('trash') + 'مسح محتوى الدردشة</button><button data-o="blk" class="bad">' + svg('block') + 'حظر / إلغاء الحظر</button></div>', ev => {
        const o = ev.target.closest('[data-o]'); if (!o) return; Media.popLayer();
        if (o.dataset.o === 'clr') W.confirmSheet('مسح كل الرسايل من عندك؟', 'مسح', () => W.clearChat(c)); else { const bl = act('block'); bl && bl.run(c); }
      });
    });
    Media.pushLayer(v, () => clearInterval(iv));
  };


  // =====================================================================
  //  بطاقة الشخص المنبثقة (زي واتساب): بتظهر لما تدوس على صورته في قايمة الدردشات
  // =====================================================================
  const bigAv = uid => { const v = (typeof AVOF === 'function' && AVOF(uid)) || ''; return v.startsWith('i:') ? v.slice(2) : ''; };
  W.viewPhoto = url => { if (url) Media.view(url); };
  // عرض صورة الحساب بحجمها الكامل الأصلي (بتحمّل النسخة الكاملة، ولو مش موجودة بتعرض المصغّرة)
  W.viewAvatar = async uid => {
    const cur = (typeof AVOF === 'function' && AVOF(uid)) || ''; if (!cur.startsWith('i:')) return;
    W.toast('جاري تحميل الصورة…'); let r = null; try { r = await W.avFull(uid); } catch (e) {}
    Media.view((r && r.url) || cur.slice(2));
  };
  // بيبدّل الدايرة المصغّرة بالنسخة الكاملة لما تتحمّل (للكارت وصفحة البيانات)
  const upAv = (box, uid) => { const el = box && box.querySelector('.av.pho'); if (!el) return; W.avFull(uid).then(r => { if (r && r.url && box.isConnected) el.style.backgroundImage = `url("${r.url}")`; }).catch(() => {}); };
  W.profileCard = (uid, name) => {
    const me = W.me(), id = [me.uid, uid].sort().join('_'), meta = W.chatMeta.get(id) || {}, theyBlk = !!((meta.blocked || {})[uid]);
    const ic = n => svg(n);
    const v = E('div', 'wlay pcard', `<div class="pc"><div class="pph"><div class="pa"></div><b class="pn"></b></div><div class="pbt"><button data-a="m" aria-label="رسالة">${ic('chat')}</button><button data-a="a" aria-label="اتصال صوتي">${ic('call')}</button><button data-a="v" aria-label="مكالمة فيديو">${ic('video')}</button><button data-a="i" aria-label="معلومات">${ic('info')}</button></div></div>`);
    const a = avatar(name, 'xl', uid); v.querySelector('.pa').append(a); if (!theyBlk) upAv(v.querySelector('.pa'), uid); v.querySelector('.pn').textContent = name;
    if (theyBlk) v.querySelectorAll('[data-a=a],[data-a=v]').forEach(b => { b.disabled = true; b.classList.add('off'); });
    v.addEventListener('click', e => {
      if (e.target === v) return Media.popLayer();
      if (e.target.closest('.pa')) { if (!theyBlk) W.viewAvatar(uid); return; }
      const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const k = b.dataset.a;
      Media.popLayer();
      if (k === 'm') setTimeout(() => W.open(uid, name), 80);
      else if (k === 'a' || k === 'v') Calls.start(uid, name, k === 'a' ? 'audio' : 'video');
      else if (k === 'i') setTimeout(() => { const st = W.store.get(id); W.contact({ id, ref: W.db.doc('chats/' + id), other: uid, name, list: (st && st.msgs) || [] }); }, 80);
    });
    Media.pushLayer(v);
  };
  { const L = document.getElementById('list'); if (L) L.addEventListener('click', e => {
    const av = e.target.closest('.ch .av[data-u]'); if (!av || document.querySelector('#list .ch.sel') || document.body.classList.contains('selmode')) return;
    e.stopPropagation(); e.preventDefault(); W.profileCard(av.dataset.u, av.dataset.n || '');
  }, true); }

  W.auth.onAuthStateChanged(u => { if (u) setTimeout(subscribeStatuses, 2500); else { stUn.forEach(f => f()); stUn = []; stKey = null; sts = new Map(); } });
  setInterval(() => { if (W.me()) subscribeStatuses(); }, 60000);

  // =====================================================================
  //  تغيير كلمة السر + نافذة "كلمة سر مؤقتة" (بتظهر أول ما يدخل بكلمة المدير المؤقتة)
  // =====================================================================
  (() => {
    const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
    const card = html => { const d = E('div', 'wlay dlg', '<div class="dc">' + html + '</div>'); return d; };
    // نموذج التغيير: backFn = زرار "رجوع" (لو null مفيش رجوع، بيقفل بس)
    const form = (host, backFn) => {
      host.innerHTML = '<div class="dc"><h3>كلمة سر جديدة</h3><input class="sin" type="password" id="pw0" placeholder="كلمة السر القديمة (أو المؤقتة)" autocomplete="current-password"><input class="sin" type="password" id="pw1" placeholder="كلمة السر الجديدة (٦ حروف على الأقل)" autocomplete="new-password"><input class="sin" type="password" id="pw2" placeholder="أعد كتابة الجديدة" autocomplete="new-password"><p class="dce" id="pwe"></p><div class="dcb"><button class="ok" data-s="1">تأكيد</button><button data-s="back">رجوع</button></div></div>';
      const q = id => host.querySelector('#' + id), say = t => { q('pwe').textContent = t; };
      setTimeout(() => q('pw0') && q('pw0').focus(), 200);
      host.onclick = async ev => {
        const b = ev.target.closest('[data-s]'); if (!b) return;
        if (b.dataset.s === 'back') return backFn ? backFn() : Media.popLayer();
        const u = W.auth.currentUser; if (!u) return;
        const c0 = q('pw0').value, n1 = q('pw1').value, n2 = q('pw2').value;
        if (!c0) return say('اكتب كلمة السر القديمة');
        if (n1.length < 6) return say('الجديدة لازم تكون ٦ حروف على الأقل');
        if (n1 !== n2) return say('التأكيد مش زي الجديدة');
        if (n1 === c0) return say('الجديدة لازم تختلف عن القديمة');
        b.disabled = true; say('بنحفظ…');
        try {
          await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, c0));
          await u.updatePassword(n1);
          try { W.sync({ action: 'register', pwHash: await sha(u.uid + ':' + n1) }); } catch (x) {}
          try { await W.db.doc('users/' + u.uid).update({ mustChangePw: W.FV.delete() }); } catch (x) {}
          Media.popLayer(); W.toast('اتغيّرت كلمة السر');
        } catch (x) {
          b.disabled = false;
          say(x && (x.code === 'auth/wrong-password' || x.code === 'auth/invalid-credential' || x.code === 'auth/invalid-login-credentials') ? 'كلمة السر القديمة غلط' : x && x.code === 'auth/too-many-requests' ? 'محاولات كتير، استنى شوية' : 'مقدرتش أغيّرها: ' + ((x && (x.message || x.code)) || ''));
        }
      };
    };
    // من الإعدادات
    W.changePw = () => { if (!W.auth.currentUser) return; const d = card(''); form(d, null); Media.pushLayer(d); };
    // أول دخول بكلمة مؤقتة
    W.askPwChange = () => {
      if (document.querySelector('.dlg')) return;
      const d = card(''); const step1 = () => {
        d.innerHTML = '<div class="dc"><h3>هل تريد إعادة تعيين كلمة مرور جديدة الآن؟</h3><p>دخلت بكلمة سر مؤقتة. الأفضل تختار كلمة سر خاصة بيك.</p><div class="dcb"><button class="ok" data-s="yes">نعم</button><button data-s="no">ليس الآن</button></div></div>';
        d.onclick = ev => { const b = ev.target.closest('[data-s]'); if (!b) return; if (b.dataset.s === 'yes') form(d, step1); else Media.popLayer(); };
      };
      step1(); Media.pushLayer(d);
    };
    const b = document.getElementById('chpw'); if (b) b.onclick = () => W.changePw();
  })();
})();
