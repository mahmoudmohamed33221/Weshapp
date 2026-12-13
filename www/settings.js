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
    W.chats().forEach(ch => { const o = ch.members.find(m => m !== me.uid), b = (W.chatMeta.get(ch.id) || {}).blocked || {}; if (b[me.uid]) rows.push({ o, id: ch.id, n: (ch.names || {})[o] || o }); });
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
  const shareApp = () => {
    const t = W.inviteText();
    if (navigator.share) navigator.share({ text: t }).catch(() => {});
    else { try { navigator.clipboard.writeText(t); W.toast('اتنسخت دعوة، ابعتها لصاحبك'); } catch (e) { W.toast('مقدرتش أشارك'); } }
  };

  const ITEMS = [
    ['الاشتراكات', 'استكشاف مزايا مميزة', 'star', soon('الاشتراكات', 'مفيش اشتراكات حالياً، والتطبيق مجاني بكل مزاياه.')],
    ['الأجهزة المرتبطة', 'استخدام Weshapp على أجهزة أخرى', 'link', () => page('الأجهزة المرتبطة', c => { c.note('حسابك شغال على الجهاز ده. تقدر تدخل بنفس الحساب من جهاز تاني، ولتسجيل الخروج من هنا استخدم الزرار اللي في آخر الإعدادات.'); })],
    ['الحساب', 'الـID، كلمة السر، قفل التطبيق', 'lock', () => page('الحساب', c => {
      c.take(['sid', 'chpw', 'applock']);
      c.group([c.item('تغيير الرقم', 'متاح من الإدارة بس', () => W.toast('لتغيير رقمك كلّم الإدارة')), c.item('تسجيل الخروج', '', () => { Media.closeAll(); $('out').click(); })]);
    })],
    ['الخصوصية', 'آخر ظهور، الحسابات المحظورة', 'person', () => page('الخصوصية', c => {
      c.take(['hidepres', 'hidephone']);
      c.group([c.item('الحسابات المحظورة', 'اللي حظرتهم', blockedPage), c.item('الرسائل ذاتية الاختفاء', 'بتتظبط لكل محادثة من ⋮ ← رسائل مؤقتة', () => W.toast('افتح محادثة ← ⋮ ← رسائل مؤقتة'))]);
    })],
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
    ['دعوة صديق', '', 'call', shareApp],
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
  $('s-edit').onclick = () => $('sid') && $('sid').click();
  $('s-share').onclick = shareApp;
  $('s-find').onclick = () => { const q = $('s-q'); q.hidden = !q.hidden; if (!q.hidden) $('s-qi').focus(); else { $('s-qi').value = ''; render(''); } };
  $('s-qi').oninput = () => render($('s-qi').value.trim());
})();
