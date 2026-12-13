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
        const s = sheet('<textarea class="edt" rows="4" maxlength="5000"></textarea><div class="row"><button data-s="1">حفظ</button></div>', e => {
          if (!e.target.closest('[data-s]')) return; const t = s.querySelector('textarea').value.trim(); if (!t) return;
          Media.popLayer(); c.ref.collection('messages').doc(m.id).update({ text: t, edited: true }).then(() => W.sync({ action: 'editmsg', chatId: c.id, msgId: m.id, prev: m.text })).catch(W.fail);
        });
        const ta = s.querySelector('textarea'); ta.value = m.text; setTimeout(() => ta.focus(), 250);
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
        s.docChanges().forEach(ch => { if (ch.type === 'removed') sts.delete(ch.doc.id); else sts.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data({ serverTimestamps: 'estimate' }) }); });
        cleanOwn(); renderStatus();
      }, e => { if (e && e.code === 'permission-denied') W.toast('الحالات: انشر Rules الجديدة في Firebase'); }));
    });
  }
  function cleanOwn() {
    const me = W.me(); sts.forEach((s, id) => { if (s.exp < now() && s.uid === me.uid) { db.doc('statuses/' + id).delete().catch(() => {}); if (s.fid) W.MS.del('statuses/' + id, s.fid); sts.delete(id); } });
  }
  // حالة لسه متبعتتش للسيرفر (at لسه فاضي) بتظهر برضه بوقت الجهاز، فمتختفيش لحظة النشر
  const tmo = s => s.at && s.at.toMillis ? s.at.toMillis() : (s.cat || now());
  const alive = () => [...sts.values()].filter(s => s.exp > now()).sort((a, b) => tmo(a) - tmo(b));
  const stErr = e => { const c = e && (e.code || e.message) || ''; return c === 'permission-denied' ? 'الحالة اترفضت: انشر Rules الجديدة (firestore.rules) في Firebase' : c === 'app/timeout' ? 'النت بطيء، الحالة لسه بتترفع' : c === 'app/too-big' ? 'الصورة كبيرة' : 'تعذّر نشر الحالة: ' + c; };

  function renderStatus() {
    const me = W.me(); if (!me) return;
    const all = alive(), mine = all.filter(s => s.uid === me.uid), by = new Map();
    all.filter(s => s.uid !== me.uid).forEach(s => { (by.get(s.uid) || by.set(s.uid, []).get(s.uid)).push(s); });
    const people = [...by.entries()].map(([uid, items]) => ({ uid, items, name: items[0].name || nameOf(uid), t: tmo(items[items.length - 1]), unseen: items.some(s => !(s.viewers || {})[me.uid]) })).sort((a, b) => (b.unseen - a.unseen) || (b.t - a.t));
    pane.innerHTML = '';
    const my = E('div', 'mystat', `<div class="avw"><div class="av ${mine.length ? 'hasst' : ''}" id="mav"></div><span class="plus">+</span></div><div class="bd"><b>حالتي</b><span>${mine.length ? mine.length + ' · ' + mine.reduce((n, s) => n + Object.keys(s.viewers || {}).length, 0) + ' مشاهدة' : 'بتختفي بعد ٢٤ ساعة'}</span></div>`);
    $('p-status').append(my); my.querySelector('#mav').replaceWith(Object.assign(avatar(W.prof().name, ''), { id: 'mav' }));
    my.querySelector('.plus').onclick = e => { e.stopPropagation(); addSheet(); };
    my.onclick = () => mine.length ? viewer(mine, W.prof().name, true) : addSheet();
    pane.append(E('h2', 'sec', 'الحالات الحديثة'));
    if (!people.length) pane.append(E('div', 'stempty', '<b>مفيش حالات جديدة</b><p>لما صحابك يضيفوا حالات هتظهر هنا</p>'));
    people.forEach(p => {
      const r = E('div', 'mystat', `<div class="avw st ${p.unseen ? '' : 'seen'}"></div><div class="bd"><b></b><span>${esc(new Date(p.t).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }))}</span></div>`);
      r.querySelector('.avw').append(avatar(p.name)); r.querySelector('b').textContent = p.name; r.onclick = () => viewer(p.items, p.name, false); pane.append(r);
    });
    const f1 = E('button', 'fab2', ''); f1.innerHTML = svg('pen'); f1.onclick = textComposer;
    const f2 = E('button', 'fab', ''); f2.innerHTML = svg('camera'); f2.onclick = () => pick(true);
    pane.append(f1, f2);
  }
  function addSheet() {
    sheet(`<div class="ops grid"><button data-o="t"><span class="oi c">${svg('pen')}</span>نص</button><button data-o="c"><span class="oi g">${svg('camera')}</span>كاميرا</button><button data-o="g"><span class="oi t">${svg('image')}</span>المعرض</button></div>`, e => {
      const b = e.target.closest('[data-o]'); if (!b) return; Media.popLayer();
      setTimeout(() => b.dataset.o === 't' ? textComposer() : pick(b.dataset.o === 'c'), 60);
    });
  }
  function pick(cam) {
    const i = E('input'); i.type = 'file'; i.accept = 'image/*'; if (cam) i.capture = 'environment'; i.hidden = true; document.body.append(i);
    i.onchange = async () => { const f = i.files[0]; i.remove(); if (!f) return; W.toast('جاري رفع الحالة…'); try { const r = await Media.compress(f); await postStatus({ kind: 'image', w: r.w, h: r.h }, r.blob); } catch (e) { W.toast(stErr(e)); } };
    i.click();
  }
  async function postStatus(data, blob) {
    const me = W.me(), ref = db.collection('statuses').doc(), doc = { uid: me.uid, name: W.prof().name, at: W.now(), cat: now(), exp: now() + SLIFE, viewers: {}, ...data };
    if (blob) { doc.fid = Media.fid(); await W.MS.put('statuses/' + ref.id, me.uid, doc.fid, blob); }
    await Promise.race([ref.set(doc), new Promise((_, no) => setTimeout(() => no({ code: 'app/timeout' }), 25000))]);
    W.toast('اتنشرت الحالة ✓'); subscribeStatuses(); renderStatus();
  }
  function textComposer() {
    let bg = 0; const v = E('div', 'wlay stc', `<button class="vc" data-a="x">${svg('close')}</button><button class="vc cl" data-a="c">🎨</button><textarea maxlength="300" placeholder="اكتب حالتك…"></textarea><button class="sendb go" data-a="s">${svg('send')}</button>`);
    const paint = () => { v.style.background = BGS[bg]; }; paint();
    v.addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'x') Media.popLayer(); else if (a.dataset.a === 'c') { bg = (bg + 1) % BGS.length; paint(); }
      else { const t = v.querySelector('textarea').value.trim(); if (!t) return; Media.popLayer(); postStatus({ kind: 'text', text: t, bg: BGS[bg] }).catch(e => W.toast(stErr(e))); } });
    Media.pushLayer(v); setTimeout(() => v.querySelector('textarea').focus(), 300);
  }
  function viewer(items, name, own) {
    let i = items.findIndex(s => !(s.viewers || {})[W.me().uid]); if (own || i < 0) i = 0;
    const v = E('div', 'wlay stv', `<div class="bars"></div><div class="hd"><div class="who2"></div><b></b><span class="eye"></span><button class="vc" data-a="x">${svg('close')}</button></div><div class="body"></div>${own ? `<div class="ft"><button data-a="v">👁 المشاهدين</button><button data-a="d" class="bad">${svg('trash')}</button></div>` : ''}`);
    let timer = null, t0 = 0, left = 5000, paused = false;
    v.querySelector('.who2').append(avatar(name, 'sm')); v.querySelector('.hd b').textContent = own ? 'حالتي' : name;
    const stop = () => { clearInterval(timer); };
    const go = n => { if (n < 0) n = 0; if (n >= items.length) return Media.popLayer(); i = n; show(); };
    async function show() {
      stop(); const s = items[i], body = v.querySelector('.body'); body.innerHTML = ''; body.style.background = '';
      v.querySelector('.bars').innerHTML = items.map((_, k) => `<i class="${k < i ? 'd' : ''}"><u></u></i>`).join('');
      v.querySelector('.eye').textContent = own ? Object.keys(s.viewers || {}).length + ' 👁' : '';
      if (s.kind === 'text') { body.style.background = s.bg || BGS[0]; body.append(E('p', 'stx', esc(s.text))); }
      else { const im = E('img'); im.draggable = false; body.append(im); body.style.background = '#000';
        try { const r = await W.MS.get('statuses/' + s.id, s.fid, 'image/jpeg'); if (items[i] === s) im.src = r.url; } catch (e) { body.append(E('p', 'stx', 'تعذّر تحميل الصورة')); } }
      if (!own && !(s.viewers || {})[W.me().uid]) db.doc('statuses/' + s.id).update({ ['viewers.' + W.me().uid]: now() }).catch(() => {});
      left = 5000; t0 = now(); const seg = v.querySelectorAll('.bars i')[i].querySelector('u');
      timer = setInterval(() => { if (paused) { t0 = now() - (5000 - left); return; } const p = (now() - t0) / 5000; left = 5000 - (now() - t0); seg.style.width = Math.min(100, p * 100) + '%'; if (p >= 1) go(i + 1); }, 60);
    }
    v.addEventListener('pointerdown', () => { paused = true; }); ['pointerup', 'pointercancel'].forEach(n => v.addEventListener(n, () => { paused = false; }));
    v.addEventListener('click', e => {
      const a = e.target.closest('[data-a]');
      if (a) { if (a.dataset.a === 'x') Media.popLayer();
        else if (a.dataset.a === 'd') { const s = items[i]; Media.popLayer(); db.doc('statuses/' + s.id).delete().then(() => { if (s.fid) W.MS.del('statuses/' + s.id, s.fid); sts.delete(s.id); renderStatus(); }).catch(W.fail); }
        else if (a.dataset.a === 'v') { const vs = Object.keys(items[i].viewers || {}); sheet('<h4 class="sht">المشاهدين</h4><ul class="pick">' + (vs.length ? vs.map(u => `<li>${esc(nameOf(u) || 'مستخدم')}</li>`).join('') : '<li class="none">لسه محدش شاف</li>') + '</ul>'); }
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
    const phone = fmtPhone(info.phone || hint.phone), handle = info.handle || hint.handle || '';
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
    const hero = v.querySelector('.hero'); hero.querySelector('.avh').replaceWith(avatar(c.name, ''));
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
      const d = card(''); const step1 = () => {
        d.innerHTML = '<div class="dc"><h3>هل تريد إعادة تعيين كلمة مرور جديدة الآن؟</h3><p>دخلت بكلمة سر مؤقتة. الأفضل تختار كلمة سر خاصة بيك.</p><div class="dcb"><button class="ok" data-s="yes">نعم</button><button data-s="no">ليس الآن</button></div></div>';
        d.onclick = ev => { const b = ev.target.closest('[data-s]'); if (!b) return; if (b.dataset.s === 'yes') form(d, step1); else Media.popLayer(); };
      };
      step1(); Media.pushLayer(d);
    };
    const b = document.getElementById('chpw'); if (b) b.onclick = () => W.changePw();
  })();
})();
