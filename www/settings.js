/* قائمة الإعدادات (تبويب "أنت") — على نمط واتساب: قايمة رئيسية وكل اختيار بيفتح صفحته */
(() => {
  const W = window.WS, $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ic = n => (typeof svg === 'function' ? svg(n) : '');
  const store = $('setstore'), listEl = $('setlist');
  if (!store || !listEl) return;
  const rowOf = id => { const e = $(id); return e ? e.closest('.kv') : null; };

  // ---------- صفحة فرعية ----------
  function page(title, build) {
    const d = document.createElement('div'); d.className = 'wlay spage';
    d.innerHTML = `<div class="sph"><button class="ib" data-x="1" aria-label="رجوع">${ic('back')}</button><b>${esc(title)}</b></div><div class="spb"></div>`;
    const body = d.querySelector('.spb'), moved = [];
    const take = ids => { const g = document.createElement('div'); g.className = 'grp'; ids.forEach(id => { const r = rowOf(id); if (r) { moved.push([r, r.parentNode]); g.append(r); } }); body.append(g); return g; };
    const note = t => { const p = document.createElement('p'); p.className = 'spn'; p.textContent = t; body.append(p); };
    const item = (t, s, fn) => { const b = document.createElement('button'); b.className = 'spi'; b.innerHTML = `<span><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}</span>`; b.onclick = fn; return b; };
    const group = items => { const g = document.createElement('div'); g.className = 'grp'; items.forEach(x => g.append(x)); body.append(g); return g; };
    build({ body, take, note, item, group });
    d.addEventListener('click', e => { if (e.target.closest('[data-x]')) Media.popLayer(); });
    Media.pushLayer(d, () => moved.forEach(([r, p]) => p.append(r)));
    return d;
  }
  const soon = (title, text) => () => page(title, c => { c.note(text); c.note('الميزة دي لسه متجهزتش، وهتتضاف في تحديث جاي.'); });

  // ---------- الحسابات المحظورة ----------
  const blockedPage = () => page('الحسابات المحظورة', c => {
    const me = W.me(); const rows = [];
    W.chats().forEach(ch => { const o = (ch.members.find(m => m !== me.uid) || me.uid), b = (W.chatMeta.get(ch.id) || {}).blocked || {}; if (b[me.uid]) rows.push({ o, id: ch.id, n: (ch.names || {})[o] || o }); });
    if (!rows.length) return c.note('مفيش حد محظور.');
    c.group(rows.map(r => c.item(r.n, 'اضغط لإلغاء الحظر', () => W.confirmSheet('إلغاء حظر ' + r.n + '؟', 'إلغاء الحظر', () => W.db.doc('chats/' + r.id).update({ ['blocked.' + me.uid]: W.FV.delete() }).then(() => { W.toast('اتفك الحظر'); Media.popLayer(); }).catch(W.fail), false))));
  });
  // ---------- القوائم ----------
  const listsPage = () => page('القوائم', c => {
    const names = Object.keys(W.LISTS || {});
    if (!names.length) return c.note('مفيش قوائم لسه. تقدر تعمل قايمة من الدردشات: اضغط مطولاً على محادثة ← "إضافة لقائمة".');
    c.group(names.map(n => c.item(n, (W.LISTS[n] || []).length + ' شخص — اضغط للحذف', () => W.confirmSheet('حذف القائمة "' + n + '"؟', 'حذف', () => { W.delList(n); Media.popLayer(); setTimeout(listsPage, 250); }))));
  });
  // ---------- حجم الخط (الوصول) ----------
  const FS = { s: 14, m: 16, l: 19 };
  const applyFs = v => { document.documentElement.style.setProperty('--mfs', (FS[v] || 16) + 'px'); };
  try { applyFs(localStorage.getItem('wsFs') || 'm'); } catch (e) {}
  const accessPage = () => page('الوصول', c => {
    let cur = 'm'; try { cur = localStorage.getItem('wsFs') || 'm'; } catch (e) {}
    const g = document.createElement('div'); g.className = 'grp';
    g.innerHTML = '<div class="kv col"><span>حجم خط الرسايل</span><div class="chips" id="fsz"><button data-f="s">صغير</button><button data-f="m">عادي</button><button data-f="l">كبير</button></div></div>';
    const paint = () => g.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('on', b.dataset.f === cur));
    g.onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; cur = b.dataset.f; try { localStorage.setItem('wsFs', cur); } catch (x) {} applyFs(cur); paint(); };
    paint(); c.body.append(g);
  });
  const storagePage = () => page('التخزين والبيانات', c => {
    c.take(['sync']);
    const p = document.createElement('p'); p.className = 'spn'; p.textContent = 'بنحسب المساحة…'; c.body.append(p);
    try { navigator.storage.estimate().then(s => { p.textContent = 'المساحة المستخدمة على الجهاز: ' + (s.usage / 1048576).toFixed(1) + ' ميجا من ' + Math.round(s.quota / 1048576) + ' ميجا'; }).catch(() => { p.textContent = ''; }); } catch (e) { p.textContent = ''; }
    c.note('الرسايل والوسائط محفوظة على السحابة، فمش هتضيع لو غيرت الجهاز.');
  });
  const chatsPage = () => page('الدردشات', c => {
    c.group([
      c.item('المحادثات المؤرشفة', 'الدردشات اللي أرشفتها', () => { Media.closeAll(); W.setTab('chats'); W.setView('arch'); }),
      c.item('الدردشات المقفولة', 'اللي قفلتها من قايمة الدردشة', () => { Media.closeAll(); W.setTab('chats'); W.setView('lock'); }),
    ]);
    c.note('نسخة احتياطية: رسايلك بتتخزن تلقائياً على السحابة، ومحتاجتش نسخة منفصلة.');
  });
  // صف للقراءة بس (مفيهوش تعديل)
  const ro = (label, value, note) => { const g = document.createElement('div'); g.className = 'grp'; g.innerHTML = `<div class="kv col ro"><span>${esc(label)}</span><b dir="auto">${esc(value || '—')}</b><small>${esc(note)}</small></div>`; return g; };

  // ---------- صورة الحساب ----------
  const AVC = ['#111111', '#d7263d', '#1fa855', '#2b7bd9', '#8b5cf6', '#f59e0b', '#0ea5a5', '#ec4899', '#64748b', '#e5e7eb'];
  const AVE = '😀 😎 🥰 😂 🤩 😴 🤓 😇 🦁 🐯 🐼 🐶 🐱 🦄 🐸 🦊 🌸 🌙 ⭐ 🔥 ⚡ 🎧 🎮 ⚽ 🚀 🌍 🍕 ☕ 💎 👑 ❤️ 💚'.split(' ');
  // بنطلّع نسختين: مصغّرة 256 مربعة للقوائم + نسخة كاملة بنفس أبعاد الأصلية (حد أقصى 1600) للعرض الكبير
  const toAv = file => new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const m = Math.min(img.width, img.height), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
      const th = 'i:' + c.toDataURL('image/jpeg', 0.82), k = Math.min(1, 1600 / Math.max(img.width, img.height)), f = document.createElement('canvas'); f.width = Math.round(img.width * k); f.height = Math.round(img.height * k);
      const g = f.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, f.width, f.height); URL.revokeObjectURL(url);
      let q = .9; const tryB = () => f.toBlob(b => { if (b && b.size > 600000 && q > .5) { q -= .1; return tryB(); } res({ v: th, blob: b, w: f.width, h: f.height }); }, 'image/jpeg', q); tryB();
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('bad image')); }; img.src = url;
  });
  const saveAv = async (v, full) => { try { await W.setAvatar(v, full); W.toast(v ? 'اتغيّرت صورتك' : 'اتشالت الصورة'); } catch (e) { W.toast('مقدرتش أحفظ الصورة'); } };
  const pickFile = (capture, any) => { const i = document.createElement('input'); i.type = 'file'; i.accept = any ? '*/*' : 'image/*'; if (capture) i.setAttribute('capture', 'user'); i.onchange = async () => { const f = i.files && i.files[0]; if (!f) return; if (any && !/^image\//.test(f.type) && !/\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name || '')) return W.toast('اختار ملف صورة'); try { const r = await toAv(f); await saveAv(r.v, r); } catch (e) { W.toast('الصورة دي مش مقروءة'); } }; i.click(); };
  const styleEditor = () => page('صورة بخلفية ملونة', c => {
    let col = AVC[3], em = '';
    const pv = document.createElement('div'); pv.className = 'av lg lt avpv'; c.body.append(pv);
    const paint = () => { pv.style.backgroundImage = `linear-gradient(${col},${col})`; pv.textContent = em || (W.prof().name || '?').trim()[0]; pv.style.fontSize = em ? '64px' : '42px'; };
    const cg = document.createElement('div'); cg.className = 'avcols'; AVC.forEach(k => { const b = document.createElement('button'); b.style.background = k; b.onclick = () => { col = k; paint(); }; cg.append(b); }); c.body.append(cg);
    const eg = document.createElement('div'); eg.className = 'avems'; ['', ...AVE].forEach(k => { const b = document.createElement('button'); b.textContent = k || 'حرف'; b.onclick = () => { em = k; paint(); }; eg.append(b); }); c.body.append(eg);
    const ok = document.createElement('button'); ok.className = 'avsave'; ok.textContent = 'حفظ'; ok.onclick = async () => { await saveAv(em ? 'e:' + em + '|' + col : 'c:' + col); Media.popLayer(); }; c.body.append(ok); paint();
  });
  const avatarPicker = () => {
    const d = document.createElement('div'); d.className = 'wlay sheet';
    const cur = W.prof().av || '', big = /^i:/.test(cur);
    d.innerHTML = `<div class="sh"><i class="gr"></i><h4 class="sht">صورة الحساب</h4><div class="avopt">${big ? `<button data-a="view"><i>${svg('person')}</i>عرض الصورة</button>` : ''}<button data-a="cam"><i>${svg('camera')}</i>كاميرا</button><button data-a="gal"><i>${svg('image')}</i>المعرض</button><button data-a="file"><i>${svg('clip')}</i>الملفات</button><button data-a="sty"><i>${svg('pen')}</i>لون أو إيموجي</button>${cur ? `<button data-a="del" class="red"><i>${svg('trash')}</i>إزالة</button>` : ''}</div></div>`;
    d.addEventListener('click', e => {
      if (e.target === d) return Media.popLayer();
      const b = e.target.closest('[data-a]'); if (!b) return; Media.popLayer();
      const a = b.dataset.a; if (a === 'cam') pickFile(true); else if (a === 'gal') pickFile(false); else if (a === 'file') pickFile(false, true); else if (a === 'view') setTimeout(() => W.viewAvatar(W.me().uid), 220); else if (a === 'sty') setTimeout(styleEditor, 220); else if (a === 'del') saveAv('');
    });
    Media.pushLayer(d);
  };

  // ---------- الخصوصية: لكل معلومة جمهور (الكل / جهات اتصالي / لا أحد / ما عدا… / فلان وفلان فقط) ----------
  const MODES = [['all', 'الجميع'], ['contacts', 'جهات اتصالي'], ['nobody', 'لا أحد'], ['except', 'جهات اتصالي ما عدا…'], ['only', 'مشاركة مع أشخاص محدّدين فقط…']];
  const modeText = k => { const p = W.priv()[k] || { m: 'all', l: [] }, m = (MODES.find(x => x[0] === p.m) || MODES[0])[1]; return (p.m === 'except' || p.m === 'only') ? m.replace('…', '') + ' (' + (p.l || []).length + ')' : m; };
  const audPage = (key, title, note) => page(title, c => {
    const cur = W.priv()[key] || { m: 'all', l: [] }; let m = cur.m, l = new Set(cur.l || []);
    const g = document.createElement('div'); g.className = 'grp'; c.body.append(g);
    const pk = document.createElement('div'); pk.className = 'grp pkl'; c.body.append(pk);
    const draw = () => {
      g.innerHTML = MODES.map(x => `<button class="spi rad${m === x[0] ? ' on' : ''}" data-m="${x[0]}"><span><b>${esc(x[1])}</b></span><i class="rd"></i></button>`).join('');
      pk.hidden = !(m === 'except' || m === 'only');
      if (!pk.hidden) {
        const ps = W.peers();
        pk.innerHTML = '<p class="spn" style="margin:8px 12px 2px">' + (m === 'except' ? 'اختار اللي مش عايزهم يشوفوا:' : 'اختار اللي يشوفوا بس:') + '</p>' + (ps.length ? ps.map(p => `<button class="spi chk${l.has(p.uid) ? ' on' : ''}" data-u="${esc(p.uid)}"><i class="ck"></i><span><b>${esc(p.name)}</b></span></button>`).join('') : '<p class="spn">مفيش محادثات لسه تختار منها.</p>');
      }
    };
    c.body.addEventListener('click', e => {
      const r = e.target.closest('[data-m]'), u = e.target.closest('[data-u]');
      if (r) { m = r.dataset.m; draw(); save(); } else if (u) { const id = u.dataset.u; l.has(id) ? l.delete(id) : l.add(id); u.classList.toggle('on'); save(); }
    });
    let t = 0; const save = () => { clearTimeout(t); t = setTimeout(() => { W.setPriv({ [key]: { m, l: [...l] } }).then(() => rep && rep()).catch(() => W.toast('مقدرتش أحفظ الإعداد')); }, 350); };
    if (note) { const p = document.createElement('p'); p.className = 'spn'; p.textContent = note; c.body.append(p); }
    draw();
  });
  const tog = (title, sub, key) => { const b = document.createElement('button'); b.className = 'spi'; const on = () => W.priv()[key] !== false;
    b.innerHTML = `<span><b>${esc(title)}</b><small>${esc(sub)}</small></span><i class="sw${on() ? ' on' : ''}"></i>`;
    b.onclick = () => { const v = !on(); b.querySelector('.sw').classList.toggle('on', v); W.setPriv({ [key]: v }).catch(() => W.toast('مقدرتش أحفظ الإعداد')); }; return b; };
  let rep = null;
  const privacyPage = () => page('الخصوصية', c => {
    c.body.append(ro('رقمك المسجّل', W.prof().phone, 'تغيير الرقم من خلال الإدارة فقط'));
    const sec = t => { const p = document.createElement('p'); p.className = 'spn sec'; p.textContent = t; c.body.append(p); };
    sec('مين يقدر يشوف معلوماتي');
    const row = (t, k, note) => { const b = c.item(t, modeText(k), () => { audPage(k, t, note); }); return b; };
    const rows = [
      row('آخر ظهور وأونلاين', 'ls', 'لو خبّيت آخر ظهورك مش هتشوف آخر ظهور حد تاني، ومش هيبان إنك متصل.'),
      row('الصورة الشخصية', 'av', 'الناس اللي مش مسموح لهم هيشوفوا حرف اسمك بدل الصورة.'),
      row('رقم الهاتف', 'ph', 'اللي مش مسموح لهم هيشوفوا الـID بس.'),
      row('الحالات', 'st', 'بتتطبّق على الحالات اللي بتنزلها بعد التغيير.')
    ];
    c.group(rows);
    const repaint = () => rows.forEach((b, n) => { b.querySelector('small') && (b.querySelector('small').textContent = modeText(['ls', 'av', 'ph', 'st'][n])); });
    rep = repaint;
    sec('الرسائل');
    c.group([tog('إيصالات القراءة', 'لو اتقفلت مش هيعرفوا إنك قريت رسايلهم', 'rr'), tog('مؤشر الكتابة', 'يبيّن للطرف التاني إنك بتكتب أو بتسجّل', 'tp')]);
    sec('الحماية');
    c.group([c.item('الحسابات المحظورة', 'اللي حظرتهم', blockedPage), c.item('الرسائل ذاتية الاختفاء', 'بتتظبط لكل محادثة من ⋮ ← رسائل مؤقتة', () => W.toast('افتح محادثة ← ⋮ ← رسائل مؤقتة'))]);
  });

  const ITEMS = [
    ['الاشتراكات', 'استكشاف مزايا مميزة', 'star', soon('الاشتراكات', 'مفيش اشتراكات حالياً، والتطبيق مجاني بكل مزاياه.')],
    ['الأجهزة المرتبطة', 'استخدام Weshapp على أجهزة أخرى', 'link', () => page('الأجهزة المرتبطة', c => { c.note('حسابك شغال على الجهاز ده. تقدر تدخل بنفس الحساب من جهاز تاني، ولتسجيل الخروج من هنا استخدم الزرار اللي في آخر الإعدادات.'); })],
    ['الحساب', 'الـID، كلمة السر، قفل التطبيق', 'lock', () => page('الحساب', c => {
      c.body.append(ro('اسم المستخدم', W.prof().name, 'تغييره من خلال الإدارة فقط'));
      c.body.append(ro('رقم الهاتف', W.prof().phone, 'تغيير الرقم من خلال الإدارة فقط'));
      c.take(['sid', 'chpw', 'applock']);
      const lo = c.item('تسجيل الخروج', '', () => { Media.closeAll(); $('out').click(); }); lo.classList.add('red'); c.group([lo]);
    })],
    ['الخصوصية', 'مين يشوف صورتك وآخر ظهورك وحالاتك', 'person', privacyPage],
    ['القوائم', 'إدارة الأشخاص والمجموعات', 'archive', listsPage],
    ['الدردشات', 'المؤرشفة والمقفولة، نسخة احتياطية', 'chat', chatsPage],
    ['الشكل', 'سمة الدردشة وخلفيتها', 'image', () => page('الشكل', c => { c.take(['bgs']); c.note('تطبيق Weshapp بوضع داكن حالياً.'); })],
    ['رسائل جماعية', 'إدارة القوائم وإرسال الرسائل الجماعية', 'send', soon('رسائل جماعية', 'ابعت رسالة واحدة لأكتر من شخص مرة واحدة.')],
    ['المناسبات', 'عرض المناسبات وإدارتها', 'timer', soon('المناسبات', 'نظّم مناسباتك وادعُ أصحابك.')],
    ['الإشعارات', 'نغمات الرسالة والمجموعة والمكالمة', 'bell', () => page('الإشعارات', c => { c.take(['pushst']); c.note('لكتم محادثة معينة: اضغط مطولاً عليها في الدردشات ← كتم.'); })],
    ['التخزين والبيانات', 'استعمال الشبكة والتحميل', 'down', storagePage],
    ['عناصر تحكم ولي الأمر', 'إعدادات لعائلتك', 'block', soon('عناصر تحكم ولي الأمر', 'أدوات لإدارة استخدام الأولاد للتطبيق.')],
    ['الوصول', 'حجم الخط', 'info', accessPage],
    ['لغة التطبيق', 'العربية (لغة الجهاز)', 'status', () => page('لغة التطبيق', c => { c.note('اللغة الحالية: العربية (لغة الجهاز). لغات تانية هتتضاف قريباً.'); })],
    ['المساعدة والملاحظات', 'مركز المساعدة، اتصل بنا', 'info', () => page('المساعدة والملاحظات', c => { c.note('Weshapp — تطبيق محادثات.'); c.note('لأي مشكلة أو اقتراح كلّم الإدارة، وابعت وصف المشكلة ووقت حصولها.'); })],
    ['تحديثات التطبيق', '', 'refresh', () => page('تحديثات التطبيق', c => { c.note('التطبيق بيتحدّث بتنزيل نسخة APK جديدة. لما تتوفر نسخة جديدة الإدارة هتبعتلك.'); })],
  ];
  const render = q => {
    listEl.replaceChildren();
    ITEMS.filter(x => !q || (x[0] + ' ' + x[1]).includes(q)).forEach(([t, s, i, fn]) => {
      const b = document.createElement('button'); b.className = 'sti';
      b.innerHTML = `<i class="sic">${ic(i)}</i><span><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}</span>`;
      b.onclick = fn; listEl.append(b);
    });
  };
  render('');
  $('s-find').onclick = () => { const q = $('s-q'); q.hidden = !q.hidden; if (!q.hidden) $('s-qi').focus(); else { $('s-qi').value = ''; render(''); } };
  $('savw').onclick = avatarPicker;
  { const prev = W.onTab; W.onTab = t => { if (prev) prev(t); $('dots').hidden = t === 'settings'; $('s-find').hidden = t !== 'settings'; }; }
  $('s-qi').oninput = () => render($('s-qi').value.trim());
})();
