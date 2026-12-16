window.WS = { msgActions: [], chatActions: [] };
const $ = id => document.getElementById(id);
paintIcons();
const show = id => ['login','home','chat'].forEach(s => $(s).hidden = s !== id);
setTimeout(() => $('intro').classList.add('gone'), 6500);   // الاسم بيظهر بدري والانترو بيفضل لحد ما اللمعة تلف شوية

if (!FIREBASE_CONFIG.apiKey) { show('login'); $('err').textContent = 'حط بيانات Firebase في config.js'; }
else start();

function start() {
  firebase.initializeApp(FIREBASE_CONFIG);
  const auth = firebase.auth(), db = firebase.firestore(), FV = firebase.firestore.FieldValue, now = () => FV.serverTimestamp();
  // تخزين محلي كبير + اكتشاف تلقائي للاتصال (أسرع فتح للشاتات وأقل تعليق على الشبكات الضعيفة)
  // long polling إجباري (الافتراضي): أثبت على WebView أندرويد والنسخ المستنسخة والشبكات اللي بتبوّظ الـstreaming — بيحل مشكلة "بيستقبل بس مبيبعتش".
  // لو عايز ترجع للوضع التلقائي حط window.FORCE_LONG_POLLING = false في config.js
  try { db.settings(Object.assign({ cacheSizeBytes: firebase.firestore.CACHE_SIZE_UNLIMITED, ignoreUndefinedProperties: true }, window.FORCE_LONG_POLLING === false ? { experimentalAutoDetectLongPolling: true } : { experimentalForceLongPolling: true })); } catch (e) {}
  db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
  const MS = Media.store(db);
  let me, prof, cur, unList, unMsgs, unChat, unPres, lpAt = 0, registering = false, signup = false, pushToken = null, pendingOpen = null, tab = 'chats', chats = [], newN = 0;
  const chatMeta = new Map(), store = new Map(), localMedia = new Map(), rowSigs = new Map();
  const ms = t => t && t.toMillis ? t.toMillis() : 0;
  const timeout = (p, t = 20000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: 'app/timeout' }), t))]);
  // قراءة من الكاش الأول (فورية) وبعدين من السيرفر لو مفيش
  const getFast = async ref => { try { const d = await ref.get({ source: 'cache' }); if (d.exists) return d; } catch (e) {} return ref.get(); };

  // ---------- تخزين محلي لكل حساب لوحده ----------
  // قبل كده كل الحسابات على نفس التليفون كانت بتشارك نفس المسح/الأرشيف/التثبيت/المسودات (والمحادثة بين حسابين ليها نفس الـid)،
  // فلما تبدّل حساب كانت رسايل بتختفي وحاجات بتتلخبط. دلوقتي كل حساب ليه مفاتيح بالـuid بتاعه.
  let UK = '';
  const SCOPED = ['wsHid', 'wsPins', 'wsMute', 'wsArch', 'wsFav', 'wsLock', 'wsMku', 'wsClr', 'wsDel', 'wsLists', 'wsDraft', 'wsHint', 'wsHidePhone', 'wsHidePres', 'wsCt'];
  const sk = k => UK && SCOPED.includes(k) ? k + ':' + UK : k;
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(sk(k))); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(sk(k), JSON.stringify(v)); } catch (e) {} };

  // رسايل اتمسحت عندي بس
  const HID = new Set(lsGet('wsHid', []));
  const hideLocal = k => { HID.add(k); lsSet('wsHid', [...HID].slice(-3000)); };

  // ---------- تحميل + رسائل سريعة ----------
  const busy = t => { $('busy').hidden = !t; if (t) $('busyt').textContent = t; $('go').disabled = $('sw').disabled = !!t; };
  let toastT;
  const toast = t => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 2600); };
  const fail = e => toast('حصلت مشكلة: ' + ((e && (e.message || e.code)) || ''));
  const syncState = t => { $('sync').textContent = t; };
  const openUrl = u => { try { const A = window.Capacitor?.Plugins?.App; if (A && A.openUrl) return A.openUrl({ url: u }); } catch (e) {} try { window.open(u, '_blank'); } catch (e) {} };

  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.1 10.1 0 0 1 12 19C5.6 19 2 12 2 12a18 18 0 0 1 4.1-5M9.9 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-2.2 3.2M3 3l18 18"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  // مزامنة مع شيت جوجل + إشعارات (السكربت بيتحقق من التوكن من Firestore)
  const sync = async body => {
    if (me && body && body.chatId && body.chatId === me.uid + '_' + me.uid) return;   // رسايل لنفسك: مفيش إشعار
    if (!window.SHEET_URL || !auth.currentUser) return;
    for (let i = 0; i < 3; i++) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        const payload = JSON.stringify({ ...body, idToken });
        let j;
        try {
          const r = await fetch(window.SHEET_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: payload });
          j = await r.json();
        } catch (e) {
          fetch(window.SHEET_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: payload }).catch(() => {});
          syncState('اتبعت (مش متأكد من الرد)');
          return;
        }
        if (j && j.ok) { syncState('تمام ✓'); return j; }
        syncState('✗ ' + ((j && j.error) || 'خطأ'));
      } catch (e) { syncState('✗ ' + (e.message || 'مفيش اتصال')); }
      await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    }
  };
  // بصمة كلمة السر: بتتبعت في كل تسجيل دخول (مش مرة واحدة بس وقت التسجيل) عشان لو أي مرة فشلت تتصحح لوحدها المرة اللي بعدها
  const syncPwHash = async (uid, pass) => { try { const h = await sha256(uid + ':' + pass); await sync({ action: 'register', pwHash: h }); } catch (e) {} };

  // ---------- شاشة الدخول ----------
  $('eye').innerHTML = EYE;
  $('eye').onclick = () => { const hide = $('pass').type === 'password'; $('pass').type = hide ? 'text' : 'password'; $('eye').innerHTML = hide ? EYE_OFF : EYE; };
  const mode = s => {
    signup = s; $('extra').hidden = !s; $('err').textContent = '';
    $('go').textContent = s ? 'تسجيل' : 'دخول';
    $('sw').textContent = s ? 'عندي حساب' : 'إنشاء حساب جديد';
  };
  const msg = e => ({
    'auth/email-already-in-use': 'الإيميل ده مسجل قبل كده بكلمة سر تانية',
    'auth/invalid-credential': 'الإيميل أو كلمة السر غلط',
    'auth/weak-password': 'كلمة السر ضعيفة (6 حروف على الأقل)',
    'auth/invalid-email': 'الإيميل مش مظبوط',
    'permission-denied': 'مفيش صلاحية: اتأكد إن Rules اتنشرت في Firestore',
    'app/phone-used': 'رقم التليفون ده مسجل قبل كده',
    'app/no-handle': 'معرفتش أعمل ID لحسابك، جرب تاني',
    'app/timeout': 'الاتصال بطيء أو واقف، جرب تاني',
    'unavailable': 'مفيش اتصال بالسيرفر، شوف النت',
    'auth/configuration-not-found': 'خدمة Authentication مش متفعلة في Firebase (فعّل Email/Password من الـConsole)',
    'auth/operation-not-allowed': 'تسجيل الدخول بالإيميل مش متفعل في Firebase',
    'auth/network-request-failed': 'مفيش نت، جرب تاني',
    'auth/too-many-requests': 'محاولات كتير، استنى شوية وجرب تاني',
    'auth/user-not-found': 'الإيميل أو كلمة السر غلط',
    'auth/wrong-password': 'الإيميل أو كلمة السر غلط',
  }[e.code] || e.message || e.code || 'حصلت مشكلة');

  async function createProfile(user, name, phone) {
    await timeout(user.updateProfile({ displayName: name }));
    const pd = await timeout(db.doc('phones/' + phone).get());
    const ownPhone = pd.exists && pd.data().uid === user.uid;
    if (pd.exists && !ownPhone) throw { code: 'app/phone-used' };
    for (let i = 0; i < 8; i++) {
      const h = makeHandle(name, i);
      if ((await timeout(db.doc('handles/' + h).get())).exists) continue;
      try {
        const b = db.batch(), info = { uid: user.uid, name };
        b.set(db.doc('users/' + user.uid), { name, handle: h, phone, email: user.email, createdAt: now() });
        b.set(db.doc('handles/' + h), info);
        if (!ownPhone) b.set(db.doc('phones/' + phone), info);
        await timeout(b.commit(), 30000);
        return h;
      } catch (e) {
        if (e.code !== 'permission-denied') throw e;
        const p2 = await timeout(db.doc('phones/' + phone).get());
        if (p2.exists && p2.data().uid !== user.uid) throw { code: 'app/phone-used' };
      }
    }
    throw { code: 'app/no-handle' };
  }

  const enter = async isNew => {
    const email = $('email').value.trim(), pass = $('pass').value;
    $('err').textContent = '';
    if (!email || !pass) return $('err').textContent = 'اكتب الإيميل وكلمة السر';
    let name, phone;
    if (isNew) {
      name = $('name').value.trim(); phone = normPhone($('phone').value);
      if (!name) return $('err').textContent = 'اكتب اسمك';
      if (!/^\d{8,15}$/.test(phone)) return $('err').textContent = 'رقم التليفون مش مظبوط';
    }
    busy(isNew ? 'جاري إنشاء حسابك...' : 'جاري تسجيل الدخول...');
    registering = isNew;
    try {
      if (!isNew) {
        const { user } = await timeout(auth.signInWithEmailAndPassword(email, pass));
        syncPwHash(user.uid, pass);
        return;
      }
      let user, fresh = true;
      try { ({ user } = await timeout(auth.createUserWithEmailAndPassword(email, pass))); }
      catch (e) {
        if (e.code !== 'auth/email-already-in-use') throw e;
        fresh = false;
        try { ({ user } = await timeout(auth.signInWithEmailAndPassword(email, pass))); } catch (e2) { throw e; }
      }
      try {
        const has = (await timeout(db.doc('users/' + user.uid).get())).exists;
        if (!has) await createProfile(user, name, phone);
      } catch (e) { if (fresh) await user.delete().catch(() => {}); else await auth.signOut().catch(() => {}); throw e; }
      registering = false;
      syncPwHash(user.uid, pass);
      await loadHome(user, 'تم إنشاء حسابك ✓');
    } catch (e) { registering = false; busy(''); $('err').textContent = msg(e); }
  };
  $('go').onclick = () => enter(signup);
  $('sw').onclick = () => mode(!signup);

  // ---------- القوائم (الرسائل / الحالات / الإعدادات) ----------
  const setTab = t => {
    tab = t;
    ['chats', 'status', 'calls', 'settings'].forEach(x => $('p-' + x).hidden = x !== t);
    if (window.WS && WS.onTab) WS.onTab(t);
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    $('menu').hidden = true;
    if (t !== 'chats' && typeof sel !== 'undefined' && sel.size) { sel.clear(); paintSel(); }
    $('ttl').textContent = t === 'chats' ? viewTitle() : { status: 'الحالات', calls: 'المكالمات', settings: 'الإعدادات' }[t];
    $('vback').hidden = !(t === 'chats' && view !== 'main');
  };
  const setBg = v => { $('cbody').dataset.bg = v; document.querySelectorAll('#bgs button').forEach(b => b.classList.toggle('on', b.dataset.b === v)); try { localStorage.setItem('wsBg', v); } catch (e) {} };
  document.querySelectorAll('#bgs button').forEach(b => b.onclick = () => setBg(b.dataset.b));
  let savedBg = 'waves'; try { savedBg = localStorage.getItem('wsBg') || 'waves'; } catch (e) {}
  setBg(savedBg);
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setTab(b.dataset.t));
  // ---------- قائمة منبثقة صغيرة (زي واتساب): بتنزل من نفس جنب الـ⋮ مش من تحت ----------
  // items: [{ label, bad, run }] أو [{ label, more: [items…] }] لقائمة فرعية (المزيد)
  function popMenu(anchor, items) {
    const r = anchor.getBoundingClientRect(), left = (r.left + r.width / 2) < innerWidth / 2;
    const lay = document.createElement('div'); lay.className = 'wlay popl';
    const box = document.createElement('div'); box.className = 'pmenu ' + (left ? 'L' : 'R'); box.setAttribute('role', 'menu');
    box.style.top = Math.max(6, r.top + 6) + 'px'; box.style[left ? 'left' : 'right'] = '8px';
    const fill = (list, sub) => {
      box.replaceChildren(...(sub ? [Object.assign(document.createElement('button'), { className: 'pm-back', textContent: 'رجوع', onclick: e => { e.stopPropagation(); fill(items); } })] : []).concat(list.map(it => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'pm-i' + (it.bad ? ' bad' : '');
        const t = document.createElement('span'); t.textContent = typeof it.label === 'function' ? it.label() : it.label; b.append(t);
        if (it.more) { const a = document.createElement('i'); a.className = 'pm-ar'; a.textContent = '◂'; b.append(a); }
        b.onclick = e => { e.stopPropagation(); if (it.more) return fill(it.more, true); Media.popLayer(); setTimeout(() => it.run && it.run(), 30); };
        return b;
      })));
    };
    fill(items); lay.append(box);
    lay.addEventListener('click', e => { if (e.target === lay) Media.popLayer(); });
    Media.pushLayer(lay);
  }
  $('dots').onclick = e => {
    e.stopPropagation();
    popMenu($('dots'), [
      { label: 'محادثة جديدة', run: () => $('add').click() },
      { label: 'الإعدادات', run: () => setTab('settings') },
    ]);
  };

  $('out').onclick = async () => {
    try { if (pushToken && me) await timeout(db.doc('users/' + me.uid).update({ fcmTokens: FV.arrayRemove(pushToken) }), 5000); } catch (e) {}
    // لازم كتابة "مش متصل" توصل قبل الخروج، وإلا هتفضل معلّقة لحد ما نفس الحساب يدخل تاني
    try { await Promise.race([presWrite(false), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
    Calls.stop(); auth.signOut();
  };
  const renderMe = () => {
    if (!prof) return;
    $('sname').textContent = prof.name; { const a = avatar(prof.name, 'lg', me.uid); $('sav').replaceWith(a); a.id = 'sav'; } $('sid').textContent = '@' + prof.handle + '  ✎'; $('sphone').textContent = '+' + prof.phone;
    { const n = $('navme'); if (n) n.replaceChildren(avatar(prof.name, 'nv', me.uid)); }
  };

  // ---------- تعديل الـID ----------
  let hTimer = 0, hOk = false, hSeq = 0;
  const hVal = () => $('hin').value.trim().toLowerCase().replace(/^@/, '');
  const hSay = (t, cls) => { $('hst').textContent = t; $('hst').className = cls || ''; };
  const hCheck = () => {
    const v = hVal(); hOk = false; $('hsave').disabled = true; clearTimeout(hTimer); hSeq++;
    if (!v) return hSay('');
    if (v === prof.handle) return hSay('ده الـID الحالي بتاعك');
    if (!HANDLE.test(v)) return hSay('✗ من 3 لـ20 حرف: إنجليزي صغير/أرقام/_ ويبدأ بحرف');
    hSay('بنتأكد...');
    const seq = hSeq;
    hTimer = setTimeout(async () => {
      try {
        const d = await db.doc('handles/' + v).get();
        if (seq !== hSeq) return;
        if (d.exists) hSay('✗ الـID ده مستخدم، جرب واحد تاني');
        else { hOk = true; $('hsave').disabled = false; hSay('✓ متاح', 'ok'); }
      } catch (e) { if (seq === hSeq) hSay('مقدرتش أتأكد، شوف النت'); }
    }, 350);
  };
  $('sid').onclick = () => { if (!prof) return; $('hin').value = prof.handle; hSay(''); $('hsave').disabled = true; hOk = false; $('hm').hidden = false; $('hin').focus(); };
  $('hin').oninput = hCheck;
  $('hcancel').onclick = () => { $('hm').hidden = true; };
  // (حذفنا زرار "نسخ" الـID: ممنوع النسخ في التطبيق)
  $('hsave').onclick = async () => {
    const v = hVal(), old = prof.handle;
    if (!hOk || !v) return;
    $('hsave').disabled = true;
    try {
      const b = db.batch();
      b.set(db.doc('handles/' + v), { uid: me.uid, name: prof.name });
      b.update(db.doc('users/' + me.uid), { handle: v });
      b.delete(db.doc('handles/' + old));
      await timeout(b.commit(), 30000);
      prof.handle = v; renderMe(); $('hm').hidden = true; toast('اتغير الـID لـ @' + v);
      sync({ action: 'register' });
    } catch (e) { hOk = false; hSay(e.code === 'permission-denied' ? '✗ الـID ده اتاخد لسه، جرب غيره' : msg(e)); }
  };

  // ---------- حالة الاتصال (متصل الآن / آخر ظهور) ----------
  const hidePres = () => lsGet('wsHidePres', 0) === 1;
  const paintHidePres = () => { $('hidepres').firstChild.textContent = hidePres() ? 'مخفي' : 'ظاهر'; };
  function presWrite(online) {
    if (!me) return Promise.resolve();
    const au = audOf('ls');
    if (hidePres() || (au.allow && !au.allow.length)) return db.doc('presence/' + me.uid).set({ online: false, hide: true, allow: [], deny: null }, { merge: true }).catch(() => {});
    return db.doc('presence/' + me.uid).set({ online: !!online, hide: false, seen: now(), allow: au.allow, deny: au.deny }, { merge: true }).catch(() => {});
  }
  $('hidepres').onclick = () => pickSheet('حالة الاتصال وآخر ظهور', [{ v: 0, t: 'ظاهر لكل اللي بكلمهم' }, { v: 1, t: 'مخفي عن الكل' }], hidePres() ? 1 : 0, v => {
    lsSet('wsHidePres', v ? 1 : 0); paintHidePres(); presWrite(!document.hidden);
    if (cur) { if (v) stopViewing(); else viewStart(); }
  });
  let presT = null, hiddenAt = 0;
  const presStart = () => { presWrite(!document.hidden); clearInterval(presT); presT = setInterval(() => { if (!document.hidden) presWrite(true); }, 50000); };
  document.addEventListener('visibilitychange', () => {
    presWrite(!document.hidden);
    // الـWebView بيقتل اتصالات Firestore وهو في الخلفية: لو غاب أكتر من ٢٠ ثانية نصحّي الاتصال أول ما يرجع
    if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > 20000) kickNet();
    if (!document.hidden && cur) { markRead(); viewStart(); } else stopViewing();
  });
  window.addEventListener('pagehide', () => { presWrite(false); stopViewing(); });
  // "متصل الآن" بقى معناها فاتح الشات ده بالذات دلوقتي (مش بس فاتح التطبيق على أي شاشة). ولو انت مخفي حالة الاتصال مبنكتبش حاجة.
  function viewStart() { const c = cur; if (!c || !me || hidePres() || (typeof okFor === 'function' && !okFor('ls', c.other))) return; c.ref.update({ ['viewing.' + me.uid]: now() }).catch(() => {}); clearInterval(c.viewT); c.viewT = setInterval(() => { if (!document.hidden && cur === c && !hidePres()) c.ref.update({ ['viewing.' + me.uid]: now() }).catch(() => {}); }, 8000); }
  function stopViewing() { const c = cur; if (!c) return; clearInterval(c.viewT); if (me) c.ref.update({ ['viewing.' + me.uid]: FV.delete() }).catch(() => {}); }
  // إعادة تشغيل شبكة Firestore (بتفضّي الاتصالات المعلّقة والكتابات المستنية بتتبعت تاني)
  let kickAt = 0;
  function kickNet(why) {
    if (Date.now() - kickAt < 15000) return; kickAt = Date.now();
    if (why) toast(why);
    db.disableNetwork().then(() => db.enableNetwork()).catch(() => {});
  }

  // ---------- الإشعارات (FCM) ----------
  const Push = window.Capacitor?.Plugins?.PushNotifications;
  const pushSay = t => { $('pushst').textContent = t; };
  const saveToken = () => {
    if (me && pushToken) db.doc('users/' + me.uid).update({ fcmTokens: FV.arrayUnion(pushToken) }).then(() => pushSay('شغالة ✓')).catch(e => pushSay('✗ ' + (e.code || e.message)));
  };
  const flushOpen = () => { if (pendingOpen && prof && me) { const p = pendingOpen; pendingOpen = null; open(p.peer, p.name); } };
  async function initPush() {
    if (!Push) return pushSay('مش متاحة (نسخة الويب)');
    try {
      let p = await Push.checkPermissions();
      if (p.receive !== 'granted') p = await Push.requestPermissions();
      if (p.receive !== 'granted') return pushSay('مرفوضة — فعّلها من إعدادات الموبايل');
      await Push.createChannel({ id: 'messages', name: 'الرسائل', description: 'رسائل Weshapp', importance: 5, visibility: 1, vibration: true, sound: 'default' });
      await Push.createChannel({ id: 'calls', name: 'المكالمات', description: 'مكالمات Weshapp الواردة', importance: 5, visibility: 1, vibration: true, sound: 'default' });
      await Push.register();
    } catch (e) { pushSay('✗ ' + (e.message || e)); }
  }
  if (Push) {
    Push.addListener('registration', t => { pushToken = t.value; saveToken(); });
    Push.addListener('registrationError', e => pushSay('✗ ' + (e.error || 'فشل التسجيل')));
    Push.addListener('pushNotificationActionPerformed', a => {
      const d = (a.notification && a.notification.data) || {};
      if (d.type === 'call') return;                    // المكالمة الواردة بتظهر لوحدها من Calls
      if (d.peer) { pendingOpen = { peer: d.peer, name: d.name || '' }; flushOpen(); }
    });
  }

  // ---------- الدخول للتطبيق ----------
  let lastUid = null;
  auth.onAuthStateChanged(u => {
    // بعد تبديل الحساب قناة Firestore القديمة بتفضل شغّالة بصلاحيات الحساب السابق فأول إرسال بيتأخر: بنعمل لها إعادة اتصال
    if (u && lastUid && lastUid !== u.uid) { try { db.disableNetwork().then(() => db.enableNetwork()).catch(() => {}); } catch (e) {} }
    if (u) lastUid = u.uid;
    me = u; prof = null; unList && unList(); unList = null; closeChat(); clearInterval(presT);
    if (!u) { resetSession(); busy(''); return show('login'); }
    if (registering) return;
    loadHome(u);
  });

  // تفريغ كل حاجة خاصة بالحساب اللي خرج: عشان الحساب الجاي ميلاقيش رسايل مرسومة على الجنب الغلط
  // (فقاعات الرسايل كانت بتتخزّن في store بشكل "أنا/هو" بتاع الحساب القديم) ولا قوائم/إعدادات حد تاني.
  function resetSession() {
    try { Calls.stop(); } catch (e) {}
    UK = ''; chats = []; newN = 0; view = 'main'; filt = 'all'; tab = 'chats';
    chatMeta.clear(); TY.clear(); AVMAP.clear(); store.clear(); localMedia.clear(); rowSigs.clear(); sel.clear(); msel.clear(); HID.clear();
    [PINS, MUTE, ARCH, FAV, LOCK, MKU].forEach(s => s.clear());
    [CLR, DEL, LISTS, DRAFT, HINT, PCACHE].forEach(o => Object.keys(o).forEach(k => delete o[k]));
    ['list', 'calllist', 'fchips'].forEach(i => { const e = $(i); if (e) e.replaceChildren(); });
    $('q').value = ''; $('text').value = ''; $('hint').hidden = true;
  }
  // أول حساب يدخل بعد التحديث ياخد البيانات المحلية القديمة (كانت مشتركة)، والحسابات التانية تبدأ نضيفة
  function adoptLegacy(uid) {
    try {
      if (localStorage.getItem('wsScoped1') === '1') return;
      SCOPED.forEach(k => { const v = localStorage.getItem(k); if (v == null) return; const nk = k + ':' + uid; if (localStorage.getItem(nk) == null) localStorage.setItem(nk, v); localStorage.removeItem(k); });
      localStorage.setItem('wsScoped1', '1');
    } catch (e) {}
  }
  function reloadScoped() {
    HID.clear(); lsGet('wsHid', []).forEach(x => HID.add(x));
    [['wsPins', PINS], ['wsMute', MUTE], ['wsArch', ARCH], ['wsFav', FAV], ['wsLock', LOCK], ['wsMku', MKU]].forEach(([k, s]) => { s.clear(); lsGet(k, []).forEach(x => s.add(x)); });
    [['wsClr', CLR], ['wsDel', DEL], ['wsLists', LISTS], ['wsDraft', DRAFT], ['wsHint', HINT], ['wsCt', PCACHE]].forEach(([k, o]) => { Object.keys(o).forEach(x => delete o[x]); Object.assign(o, lsGet(k, {})); });
  }

  async function loadHome(u, welcome) {
    UK = u.uid; adoptLegacy(u.uid); reloadScoped();
    try { prof = (await timeout(getFast(db.doc('users/' + u.uid)))).data(); }
    catch (e) { busy(''); show('login'); $('err').textContent = msg(e); return; }
    if (!prof) {
      busy(''); await auth.signOut().catch(() => {});
      mode(true); $('err').textContent = 'حسابك ناقص. اكتب اسمك ورقمك وسجّل بنفس الإيميل وكلمة السر عشان نكمله';
      return;
    }
    renderMe(); paintHidePres(); paintHidePhone(); renderChips(); setTab('chats'); show('home'); busy('');
    if (welcome) toast(welcome + '  @' + prof.handle);
    sync({ action: 'register' });
    db.doc('users/' + u.uid).get({ source: 'server' }).then(d => { if (d.exists && d.data().mustChangePw && me && me.uid === u.uid) window.WS.askPwChange && window.WS.askPwChange(); }).catch(() => {});
    initPush(); flushOpen(); presStart();
    Calls.init({
      db, toast, notify: b => sync(b),
      me: () => ({ uid: me.uid, name: prof.name }),
      logCall: logCall, getIce: () => sync({ action: 'ice' }).then(j => j && j.iceServers).catch(() => null),
      clearNotifs: () => { try { Push && Push.removeAllDeliveredNotifications(); } catch (e) {} },
    });
    rowSigs.clear();
    unList = db.collection('chats').where('members', 'array-contains', u.uid).onSnapshot({ includeMetadataChanges: true }, s => {
      chats = s.docs.map(d => { const x = d.data({ serverTimestamps: 'estimate' }); x.__pend = d.metadata.hasPendingWrites; return x; });
      chatMeta.clear(); s.docs.forEach(d => chatMeta.set(d.id, d.data({ serverTimestamps: 'estimate' })));
      // لو اللي اتغيّر بس "بيكتب/جوه الشات" مش بنعيد رسم القائمة كلها (بنحدّث كلمة "متصل الآن" بس)
      let structural = rowSigs.size !== s.size; const seen = new Map();
      chats.forEach(c => {
        const o = (c.members.find(m => m !== me.uid) || me.uid), sig = [c.last, ms(c.lastAt), c.lastFrom, (c.unread || {})[me.uid], ms((c.read || {})[o]), ms((c.delivered || {})[o]), (c.names || {})[o], ((c.blocked || {})[me.uid]) ? 1 : 0, c.__pend ? 1 : 0].join('|');
        if (rowSigs.get(o) !== sig) structural = true; seen.set(o, sig);
      });
      rowSigs.clear(); seen.forEach((v, k) => rowSigs.set(k, v));
      { let ch = false; chats.forEach(c => { const o = (c.members.find(m => m !== me.uid) || me.uid), v = (((c.info || {})[o]) || {}).av || ''; if ((AVMAP.get(o) || '') !== v) { AVMAP.set(o, v); ch = true; } }); const bs = chats.map(c => ((c.blocked || {})[(c.members.find(m => m !== me.uid) || me.uid)] ? '1' : '0')).join(''); if (bs !== window.__bs) { window.__bs = bs; ch = true; } if (ch) setTimeout(repaintAvatars, 0); }
      chats.forEach(c => { const o = (c.members.find(m => m !== me.uid) || me.uid), ty = (c.typing || {})[o]; if (!ty) return; const tm = ty.t && ty.t.toMillis ? ty.t.toMillis() : Number(ty.t) || 0, p = TY.get(o); if (!p) TY.set(o, { tm, at: 0, k: ty.k }); else if (p.tm !== tm || p.k !== ty.k) TY.set(o, { tm, at: Date.now(), k: ty.k }); });
      if (structural) renderList();
      else { chats.forEach(c => { const o = (c.members.find(m => m !== me.uid) || me.uid), li = document.querySelector('#list li.ch[data-o="' + o + '"]'); if (li) li._vw = ms((c.viewing || {})[o]); }); paintLive(); }
      s.docs.forEach(d => {
        const c = d.data();
        if (c.lastFrom && c.lastFrom !== me.uid && ms(c.lastAt) > ms((c.delivered || {})[me.uid]))
          d.ref.update({ ['delivered.' + me.uid]: now() }).catch(() => {});
      });
    }, fail);
  }

  // ---------- قائمة المحادثات (تحديد بالضغطة المطوّلة زي واتساب + أرشيف + مفضلة + قوائم + قفل) ----------
  const mkSet = k => { const st = new Set(lsGet(k, [])); st.save = () => lsSet(k, [...st]); return st; };
  const PINS = mkSet('wsPins'), MUTE = mkSet('wsMute'), ARCH = mkSet('wsArch'), FAV = mkSet('wsFav'), LOCK = mkSet('wsLock'), MKU = mkSet('wsMku');
  const SETS = { mute: MUTE, fav: FAV, lock: LOCK, arch: ARCH, pin: PINS };
  const CLR = lsGet('wsClr', {}), DEL = lsGet('wsDel', {}), LISTS = lsGet('wsLists', {}), DRAFT = lsGet('wsDraft', {}), HINT = lsGet('wsHint', {}), PCACHE = lsGet('wsCt', {});
  // ---------- الخصوصية (جمهور لكل معلومة) ----------
  const PRIV_D = { ls: { m: 'all', l: [] }, av: { m: 'all', l: [] }, ph: { m: 'all', l: [] }, st: { m: 'all', l: [] }, rr: true, tp: true };
  const priv = () => Object.assign({}, PRIV_D, (prof || {}).priv || {});
  const ctUids = () => { const s = new Set(); try { Object.values(PCACHE).forEach(r => { if (r && r.u) s.add(r.u); }); } catch (e) {} return s; };
  const okFor = (key, uid) => { const p = priv()[key] || { m: 'all' }, l = p.l || []; return p.m === 'all' || (p.m === 'contacts' ? ctUids().has(uid) : p.m === 'nobody' ? false : p.m === 'only' ? l.includes(uid) : p.m === 'except' ? !l.includes(uid) : true); };
  // قايمة الأشخاص المسموح/الممنوعين من معلومة معينة (بتتكتب في الـdoc عشان الطرف التاني يحترمها)
  const audOf = key => { const p = priv()[key] || { m: 'all' }; return { allow: p.m === 'only' ? (p.l || []) : p.m === 'contacts' ? [...ctUids()] : p.m === 'nobody' ? [] : null, deny: p.m === 'except' ? (p.l || []) : null }; };
  const visTo = (o, uid) => !o || ((!o.allow || o.allow.includes(uid)) && !(o.deny || []).includes(uid));
  const chatIdOf = other => [me.uid, other].sort().join('_');
  let view = 'main', filt = 'all'; const sel = new Set();

  function rowsOf() {
    return chats.map(c => {
      const other = (c.members.find(m => m !== me.uid) || me.uid), id = chatIdOf(other), t = ms(c.lastAt), un = (c.unread && c.unread[me.uid]) || 0, cleared = (CLR[id] || 0) >= t;
      const blk = !!((c.blocked || {})[me.uid]);
      return {
        id, other, name: other === me.uid ? 'أنت' : (c.names || {})[other] || '', last: blk ? 'تم حظر هذا الشخص' : cleared ? '' : (c.last || ''), mine: !blk && !cleared && c.lastFrom === me.uid, t, unread: blk ? 0 : un, vw: ms((c.viewing || {})[other]),
        at: c.lastAt ? c.lastAt.toDate() : null,
        status: (c.lastFrom === me.uid && c.__pend) ? 'p' : ms((c.read || {})[other]) >= t ? 'r' : ms((c.delivered || {})[other]) >= t ? '2' : '1',
      };
    }).filter(r => !(DEL[r.other] && DEL[r.other] >= r.t));
  }
  const viewTitle = () => view === 'arch' ? 'المؤرشفة' : view === 'lock' ? 'الدردشات المقفولة' : 'Weshapp';
  // قائمة اختيار منسدلة أنيقة للإعدادات (تفتح شيت صغير فيه الخيارات وعلامة صح على المختار)
  const pickSheet = (title, options, current, onPick) => {
    const sh = document.createElement('div'); sh.className = 'wlay sheet';
    sh.innerHTML = '<div class="sh"><i class="gr"></i><h4 class="sht">' + esc(title) + '</h4><ul class="rxl pick">' +
      options.map((o, i) => '<li data-i="' + i + '">' + (o.v === current ? svg('check') : '<i></i>') + '<b>' + esc(o.t) + '</b></li>').join('') + '</ul></div>';
    sh.addEventListener('click', e => { if (e.target === sh) return Media.popLayer(); const li = e.target.closest('[data-i]'); if (!li) return; Media.popLayer(); onPick(options[+li.dataset.i].v); });
    Media.pushLayer(sh);
  };
  const confirmSheet = (title, okLabel, run, bad = true) => {
    const sh = document.createElement('div'); sh.className = 'wlay sheet';
    sh.innerHTML = `<div class="sh"><i class="gr"></i><h4 class="sht">${esc(title)}</h4><div class="ops list"><button data-o="ok" class="${bad ? 'bad' : ''}">${esc(okLabel)}</button><button data-o="no">إلغاء</button></div></div>`;
    sh.addEventListener('click', e => { if (e.target === sh) return Media.popLayer(); const bt = e.target.closest('[data-o]'); if (!bt) return; Media.popLayer(); if (bt.dataset.o === 'ok') run(); });
    Media.pushLayer(sh);
  };
  const specialRow = (ic, title, count, fn) => {
    const li = document.createElement('li'); li.className = 'ch sp';
    li.innerHTML = `<div class="sico">${svg(ic)}</div><div class="bd"><div class="l1"><span class="nm"></span><span class="tm"></span></div></div>`;
    li.querySelector('.nm').textContent = title; li.querySelector('.tm').textContent = num(count); li.onclick = fn; return li;
  };
  const passFilter = r => filt === 'all' ? true : filt === 'unread' ? (r.unread > 0 || MKU.has(r.other)) : filt === 'fav' ? FAV.has(r.other) : filt.startsWith('l:') ? (LISTS[filt.slice(2)] || []).includes(r.other) : true;

  function renderChips() {
    const box = $('fchips'); box.hidden = view !== 'main';
    const defs = [['all', 'الكل'], ['unread', 'غير مقروءة'], ['fav', 'المفضلة'], ...Object.keys(LISTS).map(n => ['l:' + n, n])];
    box.replaceChildren(...defs.map(([k, t]) => {
      const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = t; bt.className = filt === k ? 'on' : '';
      let tm = null, fired = false;
      bt.onclick = () => { if (fired) { fired = false; return; } filt = k; renderChips(); renderList(); };
      if (k.startsWith('l:')) {   // ضغطة مطوّلة على قائمة = حذفها
        bt.addEventListener('pointerdown', () => { fired = false; tm = setTimeout(() => { fired = true; confirmSheet('حذف القائمة "' + k.slice(2) + '"؟', 'حذف القائمة', () => { delete LISTS[k.slice(2)]; lsSet('wsLists', LISTS); if (filt === k) filt = 'all'; renderChips(); renderList(); }); }, 600); });
        ['pointerup', 'pointercancel', 'pointerleave', 'pointermove'].forEach(n => bt.addEventListener(n, () => clearTimeout(tm)));
      }
      return bt;
    }));
  }
  function setView(v) {
    view = v; filt = 'all'; sel.clear(); paintSel();
    $('vback').hidden = v === 'main'; $('ttl').textContent = viewTitle(); renderChips(); renderList();
  }
  $('vback').onclick = () => setView('main');
  const openLocked = () => {
    const W = window.WS;
    if (!W.hasPin || !W.hasPin()) return toast('فعّل قفل التطبيق (PIN) من الإعدادات الأول عشان تفتح الدردشات المقفولة');
    W.askPin(() => setView('lock'));
  };

  function renderList() {
    if (!me) return;
    const q = $('q').value.trim().toLowerCase(), all = rowsOf();
    let total = 0; all.forEach(r => { if (!MUTE.has(r.other)) total += r.unread; });
    const inView = r => view === 'lock' ? LOCK.has(r.other) : LOCK.has(r.other) ? false : view === 'arch' ? ARCH.has(r.other) : (q ? true : !ARCH.has(r.other));
    const rows = all.filter(r => (!q || r.name.toLowerCase().includes(q)) && inView(r) && passFilter(r))
      .sort((a, b) => (PINS.has(b.other) - PINS.has(a.other)) || (b.t - a.t));
    const els = [];
    if (view === 'main' && !q && filt === 'all') {
      const na = all.filter(r => ARCH.has(r.other) && !LOCK.has(r.other)), nl = all.filter(r => LOCK.has(r.other));
      if (na.length) els.push(specialRow('archive', 'المؤرشفة', na.length, () => setView('arch')));
      if (nl.length) els.push(specialRow('lock', 'الدردشات المقفولة', nl.length, openLocked));
    }
    rows.forEach(r => {
      r.pinned = PINS.has(r.other); r.muted = MUTE.has(r.other); r.flag = MKU.has(r.other) && !r.unread; r.sel = sel.has(r.other);
      r.draft = !cur && DRAFT[r.id] ? String(DRAFT[r.id]).replace(/\s+/g, ' ').slice(0, 60) : '';
      r.live = liveText(r.other, r.vw);
      const li = buildChatRow(r); li._vw = r.vw; rowPress(li, r); els.push(li);
    });
    $('list').replaceChildren(...els);
    $('hint').hidden = all.length > 0 || view !== 'main';
    $('nbadge').hidden = !total; $('nbadge').textContent = total > 99 ? '+99' : num(total);
  }
  // "متصل الآن" في القائمة: بتظهر بس لو الطرف التاني جوه الشات ده دلوقتي (آخر نبضة من أقل من ١٥ ثانية)، ولو لأ مبنكتبش حاجة
  const isLive = vw => !!vw && Date.now() - vw < 15000;
  const TY = new Map();
  const liveText = (o, vw) => { if (o === me.uid) return ''; if ((((chatMeta.get(chatIdOf(o)) || {}).blocked) || {})[o]) return ''; const t = TY.get(o); if (t && t.k && Date.now() - t.at < 5500) return t.k === 'rec' ? 'جاري التسجيل الآن' : 'يكتب الآن'; return isLive(vw) ? 'متصل الآن' : ''; };
  function paintLive() {   // بنحدّث الكلمة من غير ما نعيد رسم القائمة (عشان الضغطة المطوّلة والسكرول ميتأثروش)
    if (!me || $('home').hidden) return;
    document.querySelectorAll('#list li.ch[data-o] .lv').forEach(e => { const li = e.closest('li'), t = liveText(li.dataset.o, li._vw); if (e.textContent !== t) e.textContent = t; e.hidden = !t; e.classList.toggle('ty', t === 'يكتب الآن' || t === 'جاري التسجيل الآن'); });
  }
  setInterval(paintLive, 1200);
  // ضغطة مطوّلة = تحديد، وبعدها أي ضغطة = تحديد/إلغاء تحديد
  function rowPress(li, r) {
    let t = null, fired = false, sx = 0, sy = 0;
    li.addEventListener('pointerdown', e => { fired = false; sx = e.clientX; sy = e.clientY; clearTimeout(t); t = setTimeout(() => { fired = true; try { navigator.vibrate && navigator.vibrate(18); } catch (x) {} toggleSel(r.other); }, 430); });
    li.addEventListener('pointermove', e => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 12) clearTimeout(t); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => li.addEventListener(n, () => clearTimeout(t)));
    li.addEventListener('click', e => {
      e.stopPropagation(); if (fired) { fired = false; return; }
      if (sel.size) return toggleSel(r.other);
      open(r.other, r.name);
    });
  }
  function toggleSel(o) { sel.has(o) ? sel.delete(o) : sel.add(o); paintSel(); }
  function paintSel() {
    document.querySelectorAll('#list li.ch[data-o]').forEach(li => li.classList.toggle('sel', sel.has(li.dataset.o)));
    const on = sel.size > 0; $('topbar').hidden = on; $('selbar').hidden = !on; if (!on) return;
    const a = [...sel];
    $('scnt').textContent = num(sel.size);
    $('smute').innerHTML = svg(a.every(o => MUTE.has(o)) ? 'bell' : 'bellOff');
    $('smute').setAttribute('aria-label', a.every(o => MUTE.has(o)) ? 'إلغاء الكتم' : 'كتم');
    $('sarch').innerHTML = svg(view === 'arch' ? 'unarchive' : 'archive');
    $('sarch').setAttribute('aria-label', view === 'arch' ? 'إلغاء الأرشفة' : 'أرشفة');
    $('spin').innerHTML = svg('pin'); $('spin').setAttribute('aria-label', a.every(o => PINS.has(o)) ? 'إلغاء التثبيت' : 'تثبيت');
  }
  const doneSel = () => { sel.clear(); paintSel(); renderList(); };
  $('sx').onclick = () => { sel.clear(); paintSel(); };
  $('spin').onclick = () => {
    const a = [...sel], un = a.every(o => PINS.has(o));
    if (!un && PINS.size + a.filter(o => !PINS.has(o)).length > 3) return toast('تقدر تثبّت ٣ محادثات بس');
    a.forEach(o => un ? PINS.delete(o) : PINS.add(o)); PINS.save(); doneSel();
  };
  $('smute').onclick = () => { const a = [...sel], un = a.every(o => MUTE.has(o)); a.forEach(o => un ? MUTE.delete(o) : MUTE.add(o)); MUTE.save(); toast(un ? 'اتفتحت الإشعارات' : 'اتكتمت الإشعارات داخل التطبيق'); doneSel(); };
  $('sarch').onclick = () => {
    const a = [...sel], un = view === 'arch';
    a.forEach(o => { if (un) ARCH.delete(o); else { ARCH.add(o); PINS.delete(o); } }); ARCH.save(); PINS.save();
    toast(un ? 'اتشالت من الأرشيف' : 'اتنقلت للمؤرشفة'); doneSel();
  };
  $('sdel').onclick = () => {
    const a = [...sel], T = new Map(rowsOf().map(r => [r.other, r.t]));
    confirmSheet(a.length === 1 ? 'حذف المحادثة دي؟' : 'حذف ' + num(a.length) + ' محادثات؟', 'حذف', () => {
      a.forEach(o => { const t = (T.get(o) || Date.now()) + 1; DEL[o] = t; CLR[chatIdOf(o)] = t; PINS.delete(o); ARCH.delete(o); MKU.delete(o); FAV.delete(o); delete DRAFT[chatIdOf(o)]; });
      lsSet('wsDel', DEL); lsSet('wsClr', CLR); lsSet('wsDraft', DRAFT); PINS.save(); ARCH.save(); MKU.save(); FAV.save(); toast('اتمسحت من عندك بس'); doneSel();
    });
  };
  function listSheet(a) {
    const names = Object.keys(LISTS), sh = document.createElement('div'); sh.className = 'wlay sheet';
    sh.innerHTML = `<div class="sh"><i class="gr"></i><h4 class="sht">إضافة إلى قائمة</h4><div class="ops list">${names.map((n, i) => `<button data-li="${i}">${esc(n)}</button>`).join('')}</div><input class="sin" placeholder="اسم قائمة جديدة (مثلاً: الشغل)" maxlength="20"><div class="row"><button data-nl="1">إنشاء وإضافة</button></div></div>`;
    const add = n => { const cur2 = new Set(LISTS[n] || []); a.forEach(o => cur2.add(o)); LISTS[n] = [...cur2]; lsSet('wsLists', LISTS); Media.popLayer(); toast('اتضافت للقائمة "' + n + '"'); renderChips(); doneSel(); };
    sh.addEventListener('click', e => {
      if (e.target === sh) return Media.popLayer();
      const bl = e.target.closest('[data-li]'); if (bl) return add(names[+bl.dataset.li]);
      if (e.target.closest('[data-nl]')) { const n = sh.querySelector('input').value.trim(); if (n) add(n); }
    });
    Media.pushLayer(sh);
  }
  $('sdots').onclick = e => {
    e.stopPropagation();
    const a = [...sel]; if (!a.length) return; const one = a.length === 1, o = a[0], R = new Map(rowsOf().map(r => [r.other, r])), W = window.WS;
    const allUnread = a.every(x => MKU.has(x) || ((R.get(x) || {}).unread > 0)), allLock = a.every(x => LOCK.has(x)), allFav = a.every(x => FAV.has(x));
    const items = [];
    if (one) items.push({ label: 'عرض جهة الاتصال', run: async () => { const r = R.get(o) || {}; sel.clear(); paintSel(); await open(o, r.name || ''); setTimeout(() => cur && W.contact && W.contact(cur), 300); } });
    items.push({ label: allUnread ? 'تمييز كمقروءة' : 'تمييز كغير مقروءة', run: () => {
      a.forEach(x => { if (allUnread) { MKU.delete(x); if (((R.get(x) || {}).unread) > 0) db.doc('chats/' + chatIdOf(x)).update({ ['unread.' + me.uid]: 0 }).catch(() => {}); } else MKU.add(x); }); MKU.save(); doneSel(); } });
    items.push({ label: 'تحديد الكل', run: () => { document.querySelectorAll('#list li.ch[data-o]').forEach(li => sel.add(li.dataset.o)); paintSel(); } });
    items.push({ label: allLock ? 'إلغاء قفل الدردشة' : 'قفل الدردشة', run: () => {
      if (!allLock && !(W.hasPin && W.hasPin())) return toast('فعّل قفل التطبيق (PIN) من الإعدادات الأول');
      a.forEach(x => { allLock ? LOCK.delete(x) : (LOCK.add(x), PINS.delete(x)); }); LOCK.save(); PINS.save(); toast(allLock ? 'اتفتحت الدردشة' : 'اتقفلت وبقت في "الدردشات المقفولة"'); doneSel(); } });
    items.push({ label: allFav ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة', run: () => { a.forEach(x => allFav ? FAV.delete(x) : FAV.add(x)); FAV.save(); doneSel(); } });
    items.push({ label: 'إضافة إلى القائمة', run: () => listSheet(a) });
    items.push({ label: 'مسح محتوى الدردشة', bad: true, run: () => confirmSheet('مسح كل الرسايل من عندك؟', 'مسح', () => {
      a.forEach(x => { CLR[chatIdOf(x)] = ((R.get(x) || {}).t || Date.now()) + 1; }); lsSet('wsClr', CLR); toast('اتمسح محتوى الدردشة من عندك بس'); doneSel(); }) });
    if (one) { const bl = W.chatActions.find(z => z.id === 'block'); if (bl) { const c = { id: chatIdOf(o), ref: db.doc('chats/' + chatIdOf(o)), other: o }; items.push({ label: bl.label(c), bad: true, run: () => { bl.run(c); doneSel(); } }); } }
    popMenu($('sdots'), items);
  };
  // واجهة للصفحات الخارجية (صفحة بيانات الشخص)
  const flagOn = (o, k) => SETS[k].has(o);
  function toggleFlag(o, k) {
    const S = SETS[k], W = window.WS;
    if (k === 'lock' && !S.has(o) && !(W.hasPin && W.hasPin())) { toast('فعّل قفل التطبيق (PIN) من الإعدادات الأول'); return false; }
    S.has(o) ? S.delete(o) : S.add(o); if (k === 'lock') PINS.delete(o); S.save(); PINS.save(); renderList(); return true;
  }
  function clearChat(c) {
    const last = Math.max(ms((chatMeta.get(c.id) || {}).lastAt), ...((c.list || []).map(m => m.at.getTime())), 0);
    CLR[c.id] = (last || Date.now()) + 1; lsSet('wsClr', CLR);
    if (cur && cur.id === c.id) draw(); renderList(); toast('اتمسح محتوى الدردشة من عندك بس');
  }
  let draftT = 0;
  const saveDraft = () => { clearTimeout(draftT); draftT = setTimeout(() => { if (!cur) return; const v = $('text').value; if (v.trim()) DRAFT[cur.id] = v; else delete DRAFT[cur.id]; lsSet('wsDraft', DRAFT); }, 350); };
  // رقمي ظاهر لجهات الاتصال ولا لأ
  const hidePhone = () => lsGet('wsHidePhone', 0) === 1;
  const myInfo = peer => ({ handle: prof.handle, phone: (hidePhone() || (peer && !okFor('ph', peer))) ? '' : prof.phone, av: (peer && !okFor('av', peer)) ? '' : (prof.av || '') });
  const pushInfo = async () => { const b = db.batch(); let n = 0; chatMeta.forEach((_, id) => { const o = id.split('_').find(x => x !== me.uid); b.update(db.doc('chats/' + id), { ['info.' + me.uid]: myInfo(o) }); n++; }); if (n) await b.commit().catch(() => {}); };
  const AVMAP = new Map();
  AVBLK = uid => !!(me && uid !== me.uid && (((chatMeta.get(chatIdOf(uid)) || {}).blocked || {})[uid]));
  AVOF = uid => (me && uid === me.uid) ? ((prof || {}).av || '') : (AVMAP.get(uid) || '');
  const paintHidePhone = () => { $('hidephone').firstChild.textContent = hidePhone() ? 'مخفي' : 'ظاهر'; };
  $('hidephone').onclick = () => pickSheet('إظهار رقمي لجهات الاتصال', [{ v: 0, t: 'ظاهر لمن أبدأ معاه محادثة' }, { v: 1, t: 'مخفي' }], hidePhone() ? 1 : 0, v => {
    lsSet('wsHidePhone', v); paintHidePhone(); chatMeta.forEach((_, id) => { const o = id.split('_').find(x => x !== me.uid); db.doc('chats/' + id).update({ ['info.' + me.uid]: myInfo(o) }).catch(() => {}); });
  });
  $('q').oninput = renderList;

  const nSay = t => { $('nst').textContent = t; };
  const openManual = () => { $('nin').value = ''; nSay(''); $('nm').hidden = false; $('nin').focus(); };
  $('add').onclick = () => openContacts();

  // ======================================================================
  //  محادثة جديدة من جهات الاتصال (زي واتساب): المسجّلين في Weshapp فوق، والباقي ليهم زرار دعوة
  //  أرقامك بتفضل على تليفونك؛ بس بنسأل Firestore "الرقم ده مسجّل؟" (قراءة واحدة لكل رقم، ونحفظ النتيجة محليًا).
  // ======================================================================
  const normC = raw => { let d = normPhone(raw); if (/^1[0125]\d{8}$/.test(d)) d = '20' + d; return /^\d{8,15}$/.test(d) ? d : ''; };
  const fmtNum = n => /^20\d{10}$/.test(n) ? '0' + n.slice(2) : '+' + n;
  async function lookupPhone(p) {
    const c = PCACHE[p], t = Date.now();
    if (c && t - c.t < (c.u ? 7 * 864e5 : 36e5)) return c;        // المسجّل بنفتكره أسبوع، وغير المسجّل ساعة (ممكن يسجّل بعدين)
    try {
      const d = await db.doc('phones/' + p).get();
      return PCACHE[p] = d.exists ? { u: d.data().uid, n: d.data().name || '', t } : { u: 0, n: '', t };
    } catch (e) { return c || null; }
  }
  let ctSaveT = 0;
  const saveCt = () => { clearTimeout(ctSaveT); ctSaveT = setTimeout(() => { const ks = Object.keys(PCACHE); if (ks.length > 4000) ks.sort((a, b) => PCACHE[a].t - PCACHE[b].t).slice(0, ks.length - 4000).forEach(k => delete PCACHE[k]); lsSet('wsCt', PCACHE); }, 800); };
  const inviteText = () => (window.INVITE_TEXT || 'أنا بستخدم Weshapp للمحادثات 💬 حمّل التطبيق وسجّل برقمك وكلمني.') + (window.INVITE_URL ? '\n' + window.INVITE_URL : '');
  const invite = n => { try { openUrl('sms:+' + n + '?body=' + encodeURIComponent(inviteText())); } catch (e) { toast('مقدرتش أفتح الرسايل'); } };

  async function openContacts() {
    const P = window.Capacitor?.Plugins?.WsContacts;
    const lay = document.createElement('div'); lay.className = 'wlay cpick';
    lay.innerHTML = `<div class="cph"><button class="ib cx" data-a="x" type="button" aria-label="رجوع">${svg('back')}</button><div class="cpt"><b>محادثة جديدة</b><small class="cps"></small></div><button class="ib" data-a="rs" type="button" aria-label="إعادة فحص جهات الاتصال">${svg('refresh')}</button></div>
      <label class="search"><i>${svg('search')}</i><input type="search" placeholder="ابحث بالاسم أو الرقم" autocomplete="off"></label>
      <div class="cpb"><button class="cpm" data-a="me" type="button">${svg('star')}<span><b>أنت (رسايل لنفسك)</b><small>ملاحظات وملفات ليك انت بس</small></span></button><button class="cpm" data-a="m" type="button">${svg('person')}<span><b>إدخال رقم أو ID يدويًا</b><small>لو الشخص مش محفوظ عندك في الأرقام</small></span></button><div class="cpn" hidden></div><div class="cpl"></div></div><div class="cprog" hidden><div class="cpc"><div class="spin"></div><b>بنفحص جهات الاتصال</b><p class="cpp">…</p><div class="bar"><i></i></div><small>استنى لحد ما الفحص يخلص</small></div></div>`;
    const sub = lay.querySelector('.cps'), list = lay.querySelector('.cpl'), note = lay.querySelector('.cpn'), inp = lay.querySelector('input');
    let all = [], q = '', closed = false, rT = 0;
    const regOf = c => { for (const n of c.nums) { const r = PCACHE[n]; if (r && r.u && r.u !== me.uid) return { n, u: r.u }; } return null; };
    const head = (t, n) => { const h = document.createElement('div'); h.className = 'cph2'; h.textContent = t + ' (' + num(n) + ')'; return h; };
    const go = (uid, cname, n) => {
      HINT[uid] = Object.assign(HINT[uid] || {}, { phone: n }); lsSet('wsHint', HINT);
      const nm = ((chatMeta.get(chatIdOf(uid)) || {}).names || {})[uid] || cname;   // لو ليكم محادثة قبل كده نفضل على الاسم الموجود
      Media.popLayer(); open(uid, nm);
    };
    const row = (c, r) => {
      const li = document.createElement('div'); li.className = 'ch cprow';
      li.innerHTML = '<div class="avh"></div><div class="bd"><div class="l1"><span class="nm"></span></div><div class="l2"><span class="pv"><span></span></span></div></div>' + (r ? '' : '<button class="inv" type="button">دعوة</button>');
      { const av0 = avatar(c.name, '', r ? r.u : ''); li.querySelector('.avh').replaceWith(av0);
        if (r && r.u && !AVMAP.get(r.u)) avThumb(r.u).then(t => { if (t) { AVMAP.set(r.u, t); const n = avatar(c.name, '', r.u); av0.replaceWith(n); } }).catch(() => {}); }
      li.querySelector('.nm').textContent = c.name;
      li.querySelector('.pv > span').textContent = fmtNum(r ? r.n : c.nums[0]);
      if (r) li.onclick = () => go(r.u, c.name, r.n); else li.querySelector('.inv').onclick = e => { e.stopPropagation(); invite(c.nums[0]); };
      return li;
    };
    const render = () => {
      const f = q.trim().toLowerCase(), fd = f.replace(/\D/g, ''), reg = [], inv = [];
      all.forEach(c => { if (f && !c.name.toLowerCase().includes(f) && !(fd && c.nums.some(n => n.includes(fd) || fmtNum(n).includes(fd)))) return; const r = regOf(c); (r ? reg : inv).push([c, r]); });
      const els = [];
      if (reg.length) { els.push(head('جهات اتصال على Weshapp', reg.length)); reg.forEach(([c, r]) => els.push(row(c, r))); }
      if (inv.length) { els.push(head('ادعُ للانضمام إلى Weshapp', inv.length)); inv.slice(0, 400).forEach(([c]) => els.push(row(c, null))); }
      if (!els.length && all.length) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = 'مفيش نتايج'; els.push(p); }
      list.replaceChildren(...els);
    };
    const renderSoon = () => { clearTimeout(rT); rT = setTimeout(() => { if (!closed) render(); }, 600); };
    lay.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'x') Media.popLayer();
      else if (b.dataset.a === 'me') { Media.popLayer(); open(me.uid, 'أنت'); }
      else if (b.dataset.a === 'm') { Media.popLayer(); setTimeout(openManual, 120); }
      else if (b.dataset.a === 'r') { Media.popLayer(); setTimeout(openContacts, 260); }
      else if (b.dataset.a === 'rs') { all.forEach(c => c.nums.forEach(n => { delete PCACHE[n]; })); saveCt(); Media.popLayer(); setTimeout(openContacts, 260); }
    });
    inp.oninput = () => { q = inp.value; render(); };
    Media.pushLayer(lay, () => { closed = true; clearTimeout(rT); saveCt(); });

    const say = (t, retry) => { note.hidden = !t; note.textContent = t || ''; if (t && retry) note.insertAdjacentHTML('beforeend', '<br><button class="inv" data-a="r" type="button">حاول تاني</button>'); };
    if (!P) return say('قائمة جهات الاتصال شغّالة في تطبيق الأندرويد بس. تقدر تكتب الرقم أو الـID يدويًا من الزرار اللي فوق.');
    const pg = lay.querySelector('.cprog'), pp = lay.querySelector('.cpp'), pb = lay.querySelector('.bar i');
    pg.hidden = false; pp.textContent = 'بنقرا جهات الاتصال…'; pb.style.width = '4%';
    let res;
    try { res = await P.getContacts(); }
    catch (e) { pg.hidden = true; return say(e && (e.code === 'denied' || /denied|permission/i.test(e.message || '')) ? 'محتاجين إذن جهات الاتصال عشان نظهرلك مين من أصحابك على Weshapp. دوس "حاول تاني" وهيطلب منك الإذن تاني.' : 'مقدرتش أقرا جهات الاتصال: ' + ((e && e.message) || ''), true); }
    if (closed) return;
    const dup = new Set();
    (res.contacts || []).forEach(x => {
      const nums = [...new Set((x.numbers || []).map(normC).filter(n => n && n !== prof.phone))]; if (!nums.length) return;
      const name = String(x.name || '').trim() || fmtNum(nums[0]), key = name + '|' + nums.join(',');
      if (dup.has(key)) return; dup.add(key); all.push({ name, nums });
    });
    all.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    if (!all.length) { pg.hidden = true; return say('مفيش أرقام محفوظة على تليفونك.'); }
    pp.textContent = 'لقينا ' + num(all.length) + ' جهة اتصال…';
    // بندوّر على المسجّلين بالتوازي (٦ مرة واحدة)، وبنحدّث الشاشة على دفعات
    const todo = [...new Set(all.flatMap(c => c.nums))].filter(n => { const c = PCACHE[n]; return !c || Date.now() - c.t >= (c.u ? 7 * 864e5 : 36e5); });
    let done = 0, i = 0;
    const worker = async () => { while (!closed && i < todo.length) { const n = todo[i++]; await lookupPhone(n); done++; pp.textContent = 'تم فحص ' + num(done) + ' من ' + num(todo.length) + ' رقم'; pb.style.width = Math.max(4, Math.round(done / todo.length * 100)) + '%'; } };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (closed) return;
    pb.style.width = '100%'; pg.hidden = true; sub.textContent = ''; render(); saveCt();
  }
  $('ncancel').onclick = () => { $('nm').hidden = true; };
  $('nin').onkeydown = e => { if (e.key === 'Enter') $('nstart').click(); };
  $('nstart').onclick = async () => {
    const raw = $('nin').value;
    if (!raw.trim()) return nSay('اكتب رقم التليفون أو الـID');
    const { col, key } = parseQuery(raw);
    if (!key) return nSay('الإدخال مش مظبوط');
    $('nstart').disabled = true; nSay('بندوّر...');
    let d;
    try { d = await db.doc(col + '/' + key).get(); } catch (e) { $('nstart').disabled = false; return nSay('الإدخال مش مظبوط أو مفيش نت'); }
    $('nstart').disabled = false;
    if (!d.exists) return nSay('مفيش حد بالبيانات دي في Weshapp');
    if (d.data().uid === me.uid) return nSay('ده انت 🙂');
    { const u = d.data().uid; HINT[u] = Object.assign(HINT[u] || {}, col === 'phones' ? { phone: key } : { handle: key }); lsSet('wsHint', HINT); }
    $('nm').hidden = true; open(d.data().uid, d.data().name);
  };

  // ======================================================================
  //  المحادثة
  // ======================================================================
  // ---------- تحديد عدة رسايل مع بعض (تحويل/حذف جماعي) ----------
  const msel = new Set();
  const paintMsel = () => {
    document.querySelectorAll('#mlist .mr[data-k]').forEach(r => r.classList.toggle('selm', msel.has(r.dataset.k)));
    const on = msel.size > 0; $('chdh').hidden = on; $('mselbar').hidden = !on;
    if (on) { $('mscnt').textContent = num(msel.size); paintActs(); }
    else if (typeof closeRx === 'function') closeRx();
  };
  // أزرار الشريط العلوي (رد / تعديل / ...) لما رسالة واحدة بس تكون متحددة
  function paintActs() {
    const box = $('mact'), c = cur; box.replaceChildren(); if (!c || msel.size !== 1) return;
    const m = c.byKey && c.byKey.get([...msel][0]); if (!m || m.deleted) return;
    const add = (id, icon, label) => { const b = document.createElement('button'); b.className = 'ib'; b.dataset.a = id; b.setAttribute('aria-label', label); b.innerHTML = svg(icon); box.append(b); };
    add('reply', 'reply', 'رد');
    WS.msgActions.filter(x => x.id !== 'fwd' && x.show(m, c)).forEach(x => add('x:' + x.id, x.icon, x.label));
  }
  const toggleMsel = k => { msel.has(k) ? msel.delete(k) : msel.add(k); paintMsel(); };
  const clearMsel = () => { msel.clear(); paintMsel(); };

  const box = () => $('msgs');
  const nearEnd = () => box().scrollHeight - box().scrollTop - box().clientHeight < 90;
  const toEnd = smooth => box().scrollTo({ top: box().scrollHeight, behavior: smooth ? 'smooth' : 'auto' });

  // تحويل مستند Firestore لرسالة جاهزة للعرض
  const norm = d => {
    const m = d.data({ serverTimestamps: 'estimate' }), key = m.cli || d.id;
return { key, id: d.id, cli: m.cli, from: m.from, at: m.at ? m.at.toDate() : new Date(), kind: m.kind || 'text', text: m.text || '', fid: m.fid, mime: m.mime, w: m.w, h: m.h, dur: m.dur, pk: m.pk, size: m.size, rp: m.rp, deleted: !!m.deleted, react: m.react || {}, cs: m.cs, exp: m.exp, once: !!m.once, opened: m.opened || {}, edited: typeof m.edited === 'number' ? m.edited : (m.edited ? 1 : 0), fwd: !!m.fwd, pending: d.metadata.hasPendingWrites, local: localMedia.get(m.cli) };
  };
  const lastLabel = (kind, text, d) => kind === 'image' ? '📷 ' + (text || 'صورة') : kind === 'video' ? '🎥 ' + (text || 'فيديو') : kind === 'audio' ? '🎤 رسالة صوتية' + (d ? ' (' + dur(d) + ')' : '') : text;
  const bump = (c, last, kind) => ({ last: String(last).slice(0, 80), lastFrom: me.uid, lastAt: now(), lastKind: kind, ...(c.other === me.uid ? {} : { ['unread.' + c.other]: FV.increment(1) }), ['typing.' + me.uid]: { k: '', t: Date.now() } });

  // محادثة محظورة (أنا حظرته أو هو حظرني) + مؤقّت الرسايل
  const isBlocked = c => { const b = ((chatMeta.get(c.id) || {}).blocked) || {}; return !!(b[me.uid] || b[c.other]); };
  const blockedMe = c => !!(((chatMeta.get(c.id) || {}).blocked || {})[c.other]);
  const paintBlk = () => document.body.classList.toggle('blkme', !!(cur && blockedMe(cur)));
  // الحظر صامت: اللي اتحظر مبيعرفش. الرسايل بتتبعت عادي بس عند اللي حاظر بتتخفي وماتتعلّمش مقروءة
  const blockedAt = c => { const v = ((chatMeta.get(c.id) || {}).blocked || {})[me.uid]; return v ? (typeof v === 'number' ? v : 0) : null; };
  const addTtl = (c, data) => { const t = ((chatMeta.get(c.id) || {}).ttl) || 0; if (t > 0) data.exp = Date.now() + t * 1000; };

  async function open(other, name) {
    closeChat();
    const members = [me.uid, other].sort(), id = members.join('_'), ref = db.doc('chats/' + id), meta = chatMeta.get(id);
    let st = store.get(id);
    if (!st) { st = { msgs: [], cache: new Map(), out: [] }; store.set(id, st); if (store.size > 6) { const k = store.keys().next().value; if (k !== id) store.delete(k); } }
    const c = cur = { id, ref, other, name, st, docs: st.msgs, delivered: ms(((meta || {}).delivered || {})[other]), peerRead: ms(((meta || {}).read || {})[other]), unreadN: ((meta || {}).unread || {})[me.uid] || 0, limit: 60, first: true, n: 0, reply: null, lastK: '', lastW: 0, typSeen: undefined, typAt: 0, typK: '', pres: null, presAt: 0, full: false };
    c.ctx = { get: (fid, mime) => MS.get(id, fid, mime), toast };
    c.hook = (m, row) => { if (m.kind === 'image') Media.hookImage(m, row, c.ctx); else if (m.kind === 'video') Media.hookVideo(m, row, c.ctx); else if (m.kind === 'audio') Media.hookAudio(m, row, c.ctx); };
    $('peer').textContent = name; { const a = avatar(name, 'sm', other); $('pav').replaceWith(a); a.id = 'pav'; } $('psub').textContent = '';
    paintPid(other, (meta || {}).info);
    $('text').value = DRAFT[id] || ''; fit(); updSend(); closeEmoji(); $('down').hidden = true; if (MKU.delete(other)) MKU.save(); rpBar(); $('rec').hidden = true; $('bar').hidden = false;
    $('mlist').replaceChildren();
    show('chat'); $('call').hidden = $('vcall').hidden = other === me.uid;
    if (st.msgs.length) draw();                      // رسم فوري من الذاكرة (من غير ما نستنى السيرفر)
    if (!meta) {                                      // محادثة جديدة بس: لازم المستند يتعمل قبل الاستماع للرسايل
      try { await timeout(ref.set({ members, names: { [me.uid]: prof.name, [other]: name }, info: { [me.uid]: myInfo(other) } }, { merge: true }), 15000); } catch (e) { if (cur === c) { closeChat(); show('home'); } return fail(e); }
      if (cur !== c) return;
    }
    c.bk = blockedAt(c); paintBlk();
    if (c.unreadN && c.bk == null) ref.update({ ['unread.' + me.uid]: 0 }).catch(() => {});
    { const mi = (((meta || {}).info || {})[me.uid]) || {}, ni = myInfo(other); if (meta && (mi.handle !== ni.handle || (mi.phone || '') !== ni.phone || (mi.av || '') !== ni.av)) ref.update({ ['info.' + me.uid]: ni }).catch(() => {}); }
    viewStart();
    unChat = ref.onSnapshot(d => {
      const x = d.data(); if (!x || cur !== c) return;
      const pr = ms((x.read || {})[other]), dl = ms((x.delivered || {})[other]), ty = (x.typing || {})[other];
      c.viewAt = ms((x.viewing || {})[other]); paintPid(other, x.info);
      if (!ty && c.typSeen === undefined) c.typSeen = 0;
      if (ty) { const tm = ty.t && ty.t.toMillis ? ty.t.toMillis() : Number(ty.t) || 0; if (c.typSeen === undefined) c.typSeen = tm; else if (tm !== c.typSeen) { c.typSeen = tm; c.typAt = Date.now(); } c.typK = ty.k || ''; }
      subtitle();
      paintBlk();
      { const bk = blockedAt(c); if (bk !== c.bk) { c.bk = bk; if (c.n !== undefined && !c.first) draw(); } }
      if (pr !== c.peerRead || dl !== c.delivered) { c.peerRead = pr; c.delivered = dl; draw(); }
    });
    unPres = db.doc('presence/' + other).onSnapshot(d => { if (cur !== c) return; const p = d.data(); if (p && ms(p.seen) !== ms((c.pres || {}).seen)) c.presAt = Date.now(); else if (p && !c.pres) c.presAt = Date.now(); c.pres = p || null; subtitle(); }, () => {});
    c.subT = setInterval(subtitle, 2500);
    subMsgs();
  }

  function subMsgs() {
    const c = cur; if (!c) return; unMsgs && unMsgs();
    unMsgs = c.ref.collection('messages').orderBy('at').limitToLast(c.limit).onSnapshot({ includeMetadataChanges: true }, s => {
      if (cur !== c) return;
      c.docs = s.docs.map(norm); c.st.msgs = c.docs; c.full = s.docs.length >= c.limit;
      draw();
      if (blockedAt(c) == null && s.docChanges().some(x => x.type === 'added' && x.doc.data().from === c.other)) markRead();
    }, fail);
  }

  let readT = 0;
  function markRead() {
    if (!cur || document.hidden || Date.now() - readT < 900) return;
    readT = Date.now();
    cur.ref.update(priv().rr === false ? { ['delivered.' + me.uid]: now(), ['unread.' + me.uid]: 0 } : { ['read.' + me.uid]: now(), ['delivered.' + me.uid]: now(), ['unread.' + me.uid]: 0 }).catch(() => {});
  }

  // الـID بتاع الطرف التاني: سطر صغير تحت "آخر ظهور" في هيدر المحادثة
  function paintPid(other, info) {
    const h = ((info || {})[other] || {}).handle || (HINT[other] || {}).handle || '', e = $('pid'), t = h ? '@' + h : '';
    if (e.textContent !== t) e.textContent = t;
  }
  function subtitle() {
    if (!cur) return; const c = cur, p = c.pres;
    let t = '', cls = '';
    if (c.other === me.uid) { t = 'رسايل لنفسك'; }
    else if (blockedMe(c)) { t = ''; }
    else if (c.typK && Date.now() - c.typAt < 5500) { t = c.typK === 'rec' ? 'جاري التسجيل الآن…' : 'يكتب الآن…'; cls = 'act'; }
    else if (c.viewAt && Date.now() - c.viewAt < 15000 && visTo(c.pres, me.uid)) { t = 'متصل الآن'; cls = 'on'; }
    else if (p && !p.hide && p.seen && visTo(p, me.uid)) { t = lastSeenText(ms(p.seen)); }
    const s = $('psub'); if (s.textContent !== t) s.textContent = t; s.className = cls;
    paintTyp();
  }
  // فقاعة "بيكتب…": 3 نقط بتنط، وبتتحول لرسالة لما توصل
  function paintTyp() {
    const c = cur, L = $('mlist'); if (!c) return; let tb = L.querySelector('.tbr:not(.out)');
    const kind = c.typK === 'rec' ? 'rec' : c.typK === 'typing' ? 'typing' : '', on = !!kind && Date.now() - c.typAt < 5500;
    if (tb && on && tb.dataset.k !== kind) { tb.remove(); tb = null; }
    if (on && !tb) {
      const stick = nearEnd(); tb = document.createElement('div'); tb.className = 'tbr th g' + (kind === 'rec' ? ' rc' : ''); tb.dataset.k = kind; tb.innerHTML = kind === 'rec' ? '<div class="bb"><span class="rmic">🎙️</span><i></i><i></i><i></i><i></i><i></i></div>' : '<div class="bb"><i></i><i></i><i></i></div>'; L.append(tb);
      if (stick) requestAnimationFrame(() => toEnd(true));
    } else if (!on && tb) {
      const stick = nearEnd(); tb.classList.add('out');
      setTimeout(() => { tb.remove(); if (stick && cur === c) toEnd(true); }, 230);
    }
  }

  // ---------- رسم الرسايل (تدريجي: العناصر القديمة بتفضل زي ما هي) ----------
  function draw() {
    if (!cur) return; const c = cur, st = c.st, b = box();
    const have = new Set(c.docs.map(m => m.key));
    st.out = st.out.filter(m => !have.has(m.key));
    const clr = CLR[c.id] || 0;
    const bAt = blockedAt(c), list = c.docs.concat(st.out).filter(m => !(bAt != null && m.from === c.other && m.at.getTime() >= bAt) && !HID.has(m.key) && !HID.has(m.id) && !(m.exp && m.exp < Date.now()) && !(clr && m.at.getTime() <= clr)).sort((a, b) => a.at - b.at);
    c.list = list; c.byKey = new Map(list.map(m => [m.key, m]));
    const stick = c.first || nearEnd(), keep = b.scrollTop;
    // مهم: "آخر رسالة في الشات مبعوتة مني" مش معناها إن فيه رسالة جديدة دلوقتي —
    // لو ده كان بيحصل، أي تحديث تافه (ريأكشن، read-receipt...) كان بيرمي الشات لتحت حتى وانت فاتح فوق بتقرا.
    // اللي يستاهل ينزّل الشات لتحت هو بس رسالة جديدة اتضافت (مش رسالة قديمة اتغيّر فيها حاجة) وهي مني.
    const grew = list.length > c.n, newLastMine = grew && list.length && list[list.length - 1].from === me.uid;
    const fresh = list.slice(c.n).filter(m => m.from !== me.uid && m.kind !== 'call').length;
    const oldTb = $('mlist').querySelector('.tbr:not(.out)');
    $('mlist').replaceChildren(buildMessages(list, { me: me.uid, cid: c.id, peerName: c.name, peerRead: c.peerRead, delivered: c.delivered, unreadN: c.unreadN, hook: c.hook, cache: st.cache }));
    if (c.anchor) { b.scrollTop = b.scrollHeight - c.anchor; c.anchor = 0; c.loadingMore = false; }
    else if (c.first && list.length) {
      const ud = $('mlist').querySelector('.ud');
      if (ud) b.scrollTop = Math.max(0, ud.offsetTop - 60); else toEnd();
      c.first = false;
    } else if (stick || newLastMine) { toEnd(); newN = 0; }
    else { b.scrollTop = keep; if (c.n && fresh) newN += fresh; }
    if (bAt != null) { const sl = document.createElement('div'); sl.className = 'sysln'; sl.textContent = 'تم حظر هذا الشخص'; $('mlist').append(sl); if (stick || newLastMine) toEnd(); }
    if (oldTb) {
      const lm = list[list.length - 1];
      if (grew && lm && lm.from === c.other && lm.kind !== 'call') { c.typK = ''; const bbs = $('mlist').querySelectorAll('.mr.th .bb'); const lb = bbs[bbs.length - 1]; if (lb) { lb.classList.add('morph'); setTimeout(() => lb.classList.remove('morph'), 450); } }
      else $('mlist').append(oldTb);
    }
    c.n = list.length; syncDown();
    paintTyp();
    if (msel.size) paintMsel();
    if (rxm) { const r = rowOf(rxm.key); if (r) r.classList.add('rxon'); else closeRx(); }
  }
  function syncDown() {
    const far = !nearEnd();
    $('down').hidden = !far; if (!far) newN = 0;
    $('dcnt').hidden = !newN; $('dcnt').textContent = num(newN);
  }
  $('msgs').addEventListener('scroll', () => {
    syncDown(); const b = box();
    if (cur && cur.full && !cur.loadingMore && b.scrollTop < 80) { cur.loadingMore = true; cur.anchor = b.scrollHeight - b.scrollTop; cur.limit += 60; subMsgs(); }
  }, { passive: true });
  // فاصل تاريخ عائم واحد: بيظهر وقت السكرول وبيختفي بعد ٢٫٥ ثانية من التوقف
  let dpT = 0;
  $('msgs').addEventListener('scroll', () => {
    const b = box(), pf = $('dpf'), top = b.getBoundingClientRect().top + 8; let t = 0;
    for (const n of $('mlist').children) { if (!n.dataset || !n.dataset.at) continue; if (n.getBoundingClientRect().bottom > top) { t = +n.dataset.at; break; } }
    if (!t) { pf.hidden = true; return; }
    pf.querySelector('span').textContent = dayLabel(new Date(t)); pf.hidden = false; pf.classList.add('on');
    clearTimeout(dpT); dpT = setTimeout(() => { pf.classList.remove('on'); setTimeout(() => { if (!pf.classList.contains('on')) pf.hidden = true; }, 300); }, 2500);
  }, { passive: true });
  $('down').onclick = () => { toEnd(true); newN = 0; };

  // ---------- شريط الكتابة ----------
  const text = $('text');
  function fit() { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight, 130) + 'px'; }
  function updSend() {
    const go = !!text.value.trim(), b = $('send');
    b.classList.toggle('go', go); b.dataset.p = ''; b.innerHTML = svg(go ? 'send' : 'mic');
    b.setAttribute('aria-label', go ? 'إرسال' : 'تسجيل صوتي');
    $('cam').classList.toggle('gone', go);   // أنيميشن: الكاميرا بتتزاح وتختفي أول ما تكتب حرف، وترجع لو مسحت الكلام كله
  }
  function typing(k) {
    if (!cur) return; if (k !== '' && priv().tp === false) return; const t = Date.now();
    if (k === '' && cur.lastK === '') return;
    if (k !== '' && k === cur.lastK && t - cur.lastW < 3000) return;
    cur.lastK = k; cur.lastW = t;
    cur.ref.update({ ['typing.' + me.uid]: { k, t: Date.now() } }).catch(() => {});
  }
  text.oninput = () => { fit(); updSend(); typing(text.value.trim() ? 'typing' : ''); saveDraft(); };
  text.onfocus = () => { closeEmoji(); setTimeout(() => { if (cur && nearEnd()) toEnd(); }, 280); };
  text.onblur = () => typing('');
  text.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(); } };
  // إصلاح "لازم أدوس مرتين": أي ضغطة على مساحة الخانة (مش الأزرار) بتفتح الكيبورد فوراً
  const fld = document.querySelector('.fld');
  fld.addEventListener('click', e => { if (!e.composedPath().some(n => n.tagName === 'BUTTON') && document.activeElement !== text) text.focus(); });
  text.addEventListener('touchend', () => { if (document.activeElement !== text) text.focus(); }, { passive: true });
  $('send').onpointerdown = e => e.preventDefault();
  $('send').onclick = () => text.value.trim() ? send() : startRec();
  window.addEventListener('resize', () => { if (cur && !$('chat').hidden && stuck) toEnd(); });
  let stuck = true; $('msgs').addEventListener('scroll', () => { stuck = nearEnd(); }, { passive: true });

  function send() {
    const t = text.value.trim();
    if (!t || !cur) return;
    const c = cur;
    // قبل كده النص كان بيتمسح من الخانة قبل ما نعرف إن المحادثة محظورة — فالرسالة كانت بتضيع من غير ما تتبعت
    if (isBlocked(c)) return toast(blockedMe(c) ? 'لقد تم حظرك' : 'ألغِ الحظر الأول عشان تبعت');
    const rp = c.reply;
    text.value = ''; fit(); updSend(); c.reply = null; rpBar(); c.lastK = ''; delete DRAFT[c.id]; lsSet('wsDraft', DRAFT);
    const batch = db.batch(), mref = c.ref.collection('messages').doc(), data = { from: me.uid, kind: 'text', text: t, cli: Media.cli(), at: now() };
    if (rp) data.rp = rp; addTtl(c, data);
    batch.set(mref, data); batch.update(c.ref, bump(c, t, 'text'));
    // لو السيرفر مردّش على الكتابة في ١٢ ثانية: نصحّي الاتصال (الرسالة فضلت معلّقة ومش بتتبعت)
    const wd = setTimeout(() => kickNet('الاتصال بطيء… بنحاول نبعت الرسالة تاني'), 12000);
    batch.commit().then(() => sync({ action: 'msg', chatId: c.id, msgId: mref.id })).catch(fail).finally(() => clearTimeout(wd));
  }

  // الرد على حالة: بيتبعت رسالة للي نزّل الحالة من غير ما نفتح الشات (زي واتساب)
  window.WS.replyStatus = async (other, name, t, rp) => {
    t = String(t || '').trim(); if (!t || !me) return false;
    const members = [me.uid, other].sort(), id = members.join('_'), ref = db.doc('chats/' + id), c = { id, ref, other };
    if (isBlocked(c)) { toast(blockedMe(c) ? 'لقد تم حظرك' : 'ألغِ الحظر الأول عشان تبعت'); return false; }
    try {
      if (!chatMeta.get(id)) await timeout(ref.set({ members, names: { [me.uid]: prof.name, [other]: name }, info: { [me.uid]: myInfo(other) } }, { merge: true }), 15000);
      const batch = db.batch(), mref = ref.collection('messages').doc(), data = { from: me.uid, kind: 'text', text: t, cli: Media.cli(), at: now(), rp };
      addTtl(c, data); batch.set(mref, data); batch.update(ref, bump(c, t, 'text'));
      await batch.commit(); sync({ action: 'msg', chatId: id, msgId: mref.id }); return true;
    } catch (e) { fail(e); return false; }
  };

  // ---------- الرد (اقتباس) ----------
  function rpBar() {
    const bar = $('rp'); if (!cur || !cur.reply) { bar.hidden = true; return; }
    const r = cur.reply; bar.querySelector('.rq').innerHTML = '<b></b><span></span>';
    bar.querySelector('b').textContent = r.f === me.uid ? 'أنت' : cur.name; bar.querySelector('span').textContent = r.t || '';
    bar.querySelector('.rq').classList.remove('hasT'); rqThumb(bar.querySelector('.rq'), r, cur.id);
    bar.hidden = false;
  }
  function startReply(m) {
    if (!cur || !m || m.deleted || m.kind === 'call') return;
    cur.reply = { id: m.key, f: m.from, k: m.kind, t: snip(m) }; if (m.kind === 'image' && m.fid) { cur.reply.fid = m.fid; cur.reply.mime = m.mime || 'image/jpeg'; } rpBar();
    try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
    setTimeout(() => text.focus(), 40);
  }
  $('rpx').onclick = () => { if (cur) cur.reply = null; rpBar(); };
  $('mx').onclick = clearMsel;
  $('mfwd').onclick = () => { if (!cur || !msel.size) return; const ks = [...msel]; clearMsel(); forwardMany(cur, ks); };
  $('mdel').onclick = () => {
    if (!cur || !msel.size) return; const c = cur, ks = [...msel];
    const items = c.list.filter(m => ks.includes(m.key));
    const allMine = items.length && items.every(m => m.from === me.uid && m.id && !m.pending && !m.deleted);
    const sh = document.createElement('div'); sh.className = 'wlay sheet';
    sh.innerHTML = '<div class="sh"><i class="gr"></i><div class="ops list"><button data-o="me">حذف عندي</button>' + (allMine ? '<button data-o="all" class="bad">حذف للجميع</button>' : '') + '<button data-o="no">إلغاء</button></div></div>';
    sh.addEventListener('click', e => {
      if (e.target === sh) return Media.popLayer(); const b = e.target.closest('[data-o]'); if (!b) return; Media.popLayer();
      if (b.dataset.o === 'me') { ks.forEach(hideLocal); clearMsel(); draw(); }
      else if (b.dataset.o === 'all') { items.forEach(m => c.ref.collection('messages').doc(m.id).update({ deleted: true }).then(() => { sync({ action: 'delmsg', chatId: c.id, msgId: m.id }); if (m.fid) MS.del(c.id, m.fid); }).catch(fail)); clearMsel(); }
    });
    Media.pushLayer(sh);
  };
  // تحويل عدة رسايل مع بعض لمحادثة تانية
  async function forwardMany(c, keys) {
    const items = (c.list || []).filter(m => keys.includes(m.key) && !m.deleted && !m.once && ['text', 'image', 'video', 'audio'].includes(m.kind)).sort((a, b) => a.at - b.at);
    if (!items.length) return;
    const rows = chats.slice().sort((a, b) => ms(b.lastAt) - ms(a.lastAt)).map(x => { const o = x.members.find(y => y !== me.uid); return { o, n: (x.names || {})[o] || '' }; });
    const sh = document.createElement('div'); sh.className = 'wlay sheet';
    sh.innerHTML = '<div class="sh"><i class="gr"></i><h4 class="sht">تحويل ' + num(items.length) + ' ' + (items.length === 1 ? 'رسالة' : 'رسايل') + ' إلى…</h4><ul class="pick">' + rows.map((r, i) => '<li data-i="' + i + '">' + esc(r.n) + '</li>').join('') + '</ul></div>';
    sh.querySelector('.pick').style.maxHeight = '55vh';
    sh.addEventListener('click', async e => {
      if (e.target === sh) return Media.popLayer(); const li = e.target.closest('[data-i]'); if (!li) return;
      const r = rows[+li.dataset.i]; Media.popLayer();
      try {
        const o = r.o, id2 = [me.uid, o].sort().join('_'), ref2 = db.doc('chats/' + id2);
        if (!chatMeta.has(id2)) await ref2.set({ members: [me.uid, o].sort(), names: { [me.uid]: prof.name, [o]: r.n } }, { merge: true });
        const t = { id: id2, ref: ref2, other: o, name: r.n };
        for (const m of items) {
          if (m.kind === 'text') { const mref = t.ref.collection('messages').doc(), b = db.batch(); b.set(mref, { from: me.uid, cli: Media.cli(), at: now(), kind: 'text', text: m.text, fwd: true }); b.update(t.ref, bump(t, m.text, 'text')); await timeout(b.commit(), 30000); sync({ action: 'msg', chatId: t.id, msgId: mref.id }); }
          else {
            const rr = m.local || await MS.get(c.id, m.fid, m.mime), fid = Media.fid();
            await MS.put(t.id, me.uid, fid, rr.blob);
            const d = { from: me.uid, cli: Media.cli(), at: now(), kind: m.kind, text: m.text || '', fid, mime: m.mime, fwd: true }; ['w', 'h', 'dur', 'pk'].forEach(k => { if (m[k] != null) d[k] = m[k]; });
            const mref = t.ref.collection('messages').doc(), b = db.batch(); b.set(mref, d); b.update(t.ref, bump(t, lastLabel(m.kind, m.text, m.dur), m.kind)); await timeout(b.commit(), 30000); sync({ action: 'msg', chatId: t.id, msgId: mref.id });
          }
        }
        toast('اتحوّلت لـ ' + r.n);
      } catch (x) { fail(x); }
    });
    Media.pushLayer(sh);
  }
  function jumpTo(key) {
    const row = [...$('mlist').querySelectorAll('.mr')].find(r => r.dataset.k === key); if (!row) return toast('الرسالة الأصلية مش موجودة هنا');
    const b = box(); b.scrollTo({ top: Math.max(0, row.offsetTop - b.clientHeight / 3), behavior: 'smooth' });
    row.classList.remove('hl'); void row.offsetWidth; row.classList.add('hl'); setTimeout(() => row.classList.remove('hl'), 1500);
  }

  // ---------- تفاعلات الضغط على الرسايل ----------
  const list = $('mlist');
  list.addEventListener('click', e => {
    if (Date.now() - lpAt < 700) return;
    if (rxm) { closeRx(); if (!e.target.closest('.mr:not(.cl)')) return; }
    if (msel.size) { const row = e.target.closest('.mr:not(.cl)'); if (row && row.dataset.k) toggleMsel(row.dataset.k); return; }
    const rxp = e.target.closest('.rxs'); if (rxp) { const m = cur && cur.byKey.get(rxp.closest('.mr').dataset.k); if (m) rxSheet(m); return; }
    const a = e.target.closest('a[data-u]'); if (a) { e.preventDefault(); return openUrl(a.dataset.u); }
    const q = e.target.closest('.rq[data-rid]'); if (q) return jumpTo(q.dataset.rid);
    const oc = e.target.closest('.once'); if (oc) { const m = cur && cur.byKey.get(oc.closest('.mr').dataset.k); if (m) openOnce(m); return; }
    const im = e.target.closest('.im'); if (im) { const img = im.querySelector('img'); if (img && img.classList.contains('ld')) Media.view(img.src); return; }
    const lc = e.target.closest('.locb'); if (lc) return openUrl('https://www.google.com/maps?q=' + lc.dataset.lat + ',' + lc.dataset.lng);
    const dc = e.target.closest('.docb'); if (dc) { const m = cur && cur.byKey.get(dc.closest('.mr').dataset.k); if (m) openDoc(m); return; }
    const f = e.target.closest('.failed .tkw'); if (f) { const row = f.closest('.mr'), m = cur && cur.st.out.find(x => x.key === row.dataset.k); if (m) pushMedia(m); }
  });
  // فتح/تنزيل مستند مُرسَل
  async function openDoc(m) {
    const c = cur; if (!c || !m.fid) return;
    try { const r = await MS.get(c.id, m.fid, m.mime); const a = document.createElement('a'); a.href = r.url; a.download = m.text || 'file'; a.target = '_blank'; document.body.append(a); a.click(); a.remove(); }
    catch (e) { toast('تعذّر فتح المستند'); }
  }
  // صورة لمرة واحدة: بتتفتح مرة وتتقفل
  async function openOnce(m) {
    const c = cur; if (!c || (m.opened || {})[me.uid]) return toast('الصورة دي اتفتحت قبل كده');
    try {
      const r = await MS.get(c.id, m.fid, m.mime); Media.view(r.url);
      await c.ref.collection('messages').doc(m.id).update({ ['opened.' + me.uid]: true });
    } catch (e) { toast('تعذّر فتح الصورة'); }
  }
  // تفاصيل التفاعلات: مين عمل إيه (وتقدر تشيل تفاعلك)
  function rxSheet(m) {
    const c = cur; if (!c) return; const who = u => u === me.uid ? 'أنت' : c.name;
    const sh = document.createElement('div'); sh.className = 'wlay sheet';
    sh.innerHTML = `<div class="sh"><i class="gr"></i><h4 class="sht">التفاعلات</h4><ul class="rxl pick">${Object.entries(m.react || {}).map(([u, e]) => `<li data-u="${esc(u)}"><span>${esc(e)}</span><b>${esc(who(u))}</b>${u === me.uid ? '<small>اضغط للإزالة</small>' : ''}</li>`).join('')}</ul></div>`;
    sh.addEventListener('click', e => { if (e.target === sh) return Media.popLayer(); const li = e.target.closest('li[data-u]'); if (li && li.dataset.u === me.uid && m.id) { Media.popLayer(); c.ref.collection('messages').doc(m.id).update({ ['react.' + me.uid]: FV.delete() }).catch(fail); } });
    Media.pushLayer(sh);
  }
  // ضغطة مطوّلة = قائمة (رد / تفاعل / حذف) — مفيش "نسخ" في القائمة عن قصد
  let lp = null, lpx = 0, lpy = 0;
  list.addEventListener('pointerdown', e => {
    const row = e.target.closest('.mr:not(.cl)'); if (!row || e.target.closest('.ap,.aw,.as')) return; lpx = e.clientX; lpy = e.clientY;
    lp = setTimeout(() => { lp = null; const m = cur && cur.byKey.get(row.dataset.k); if (m) { lpAt = Date.now(); try { navigator.vibrate && navigator.vibrate(15); } catch (x) {} if (!msel.has(m.key)) toggleMsel(m.key); showRx(m, row); } }, 480);
  });
  list.addEventListener('pointermove', e => { if (lp && Math.abs(e.clientX - lpx) + Math.abs(e.clientY - lpy) > 10) { clearTimeout(lp); lp = null; } });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => list.addEventListener(n, () => { if (lp) { clearTimeout(lp); lp = null; } }));
  // سحب لليمين = رد
  (() => {
    let sw = null;
    list.addEventListener('touchstart', e => {
      sw = null; if (e.touches.length !== 1 || !cur) return;
      const row = e.target.closest('.mr:not(.cl)'); if (!row || e.target.closest('.aw,.ap,.as,a')) return;
      const t = e.touches[0]; sw = { row, x: t.clientX, y: t.clientY, dx: 0, lock: 0 };
    }, { passive: true });
    list.addEventListener('touchmove', e => {
      if (!sw) return; const t = e.touches[0]; let dx = t.clientX - sw.x; const dy = t.clientY - sw.y;
      if (!sw.lock) { if (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx)) { sw = null; return; } if (dx > 10 && dx > Math.abs(dy) * 1.4) sw.lock = 1; else return; }
      dx = Math.max(0, Math.min(dx, 120)); sw.dx = dx; const mv = dx < 70 ? dx : 70 + (dx - 70) * .25;
      if (lp) { clearTimeout(lp); lp = null; }
      sw.row.style.transition = 'none'; sw.row.style.transform = `translateX(${mv}px)`; sw.row.classList.toggle('go', dx >= 64);
    }, { passive: true });
    const end = () => {
      if (!sw) return; const row = sw.row, go = sw.dx >= 64 && sw.lock; sw = null;
      row.style.transition = ''; row.style.transform = ''; row.classList.remove('go');
      if (go) startReply(cur && cur.byKey.get(row.dataset.k));
    };
    list.addEventListener('touchend', end, { passive: true }); list.addEventListener('touchcancel', end, { passive: true });
  })();


  // ---------- شريط التفاعل (واتساب): بيظهر فوق الرسالة والباقي بيبهت ----------
  let rxm = null;
  const rxPill = document.createElement('div'); rxPill.id = 'rxpill'; rxPill.hidden = true; document.querySelector('.mwrap').append(rxPill);
  const rowOf = k => [...$('mlist').querySelectorAll('.mr')].find(r => r.dataset.k === k);
  function closeRx() { rxm = null; rxPill.hidden = true; $('cbody').classList.remove('rxmode'); document.querySelectorAll('.mr.rxon').forEach(r => r.classList.remove('rxon')); }
  function showRx(m, row) {
    closeRx(); if (!cur || !m.id || m.pending || m.deleted) return;
    rxm = { key: m.key }; row.classList.add('rxon'); $('cbody').classList.add('rxmode');
    const mine = (m.react || {})[me.uid];
    rxPill.innerHTML = ['👍', '❤️', '😂', '😮', '😢', '🙏'].map(x => `<button data-e="${x}"${x === mine ? ' class="on"' : ''}>${x}</button>`).join('') + '<button class="more" data-more="1" aria-label="المزيد">＋</button>';
    rxPill.hidden = false;
    const mw = rxPill.parentNode.getBoundingClientRect(), bb = (row.querySelector('.bb') || row).getBoundingClientRect(), pw = rxPill.offsetWidth, ph = rxPill.offsetHeight;
    let top = bb.top - mw.top - ph - 6; if (top < 4) top = Math.min(bb.bottom - mw.top + 6, mw.height - ph - 4);
    let left = row.classList.contains('me') ? bb.left - mw.left : bb.right - mw.left - pw;
    left = Math.max(6, Math.min(left, mw.width - pw - 6));
    rxPill.style.top = top + 'px'; rxPill.style.left = left + 'px';
  }
  const reactWith = (m, e) => { const c = cur; if (!c || !m.id) return; c.ref.collection('messages').doc(m.id).update({ ['react.' + me.uid]: (m.react || {})[me.uid] === e ? FV.delete() : e }).catch(fail); };
  rxPill.addEventListener('click', e => {
    e.stopPropagation(); const m = rxm && cur && cur.byKey.get(rxm.key); if (!m) return closeRx();
    if (e.target.closest('[data-more]')) {
      const sh = document.createElement('div'); sh.className = 'wlay sheet';
      sh.innerHTML = '<div class="sh"><i class="gr"></i><div class="rxg" style="max-height:50vh">' + EMOJIS.slice(0, 220).map(x => `<button data-e="${x}">${x}</button>`).join('') + '</div></div>';
      sh.addEventListener('click', ev => { if (ev.target === sh) return Media.popLayer(); const b = ev.target.closest('[data-e]'); if (b) { Media.popLayer(); reactWith(m, b.dataset.e); clearMsel(); } });
      return Media.pushLayer(sh);
    }
    const b = e.target.closest('[data-e]'); if (!b) return; reactWith(m, b.dataset.e); clearMsel();
  });
  $('msgs').addEventListener('scroll', () => { if (rxm) closeRx(); }, { passive: true });
  $('msgs').addEventListener('click', e => { if (e.target === $('msgs') && rxm) closeRx(); });
  $('mact').onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b || !cur) return; const m = cur.byKey.get([...msel][0]); if (!m) return;
    const id = b.dataset.a; clearMsel();
    if (id === 'reply') startReply(m); else { const x = WS.msgActions.find(z => 'x:' + z.id === id); if (x) x.run(m, cur); }
  };

  function msgMenu(m) {
    if (!cur) return; const c = cur, mine = m.from === me.uid, canAct = !!m.id && !m.pending && !m.deleted;
    const sh = document.createElement('div'); sh.className = 'wlay sheet';
    const em = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
    sh.innerHTML = `<div class="sh"><i class="gr"></i>${canAct ? `<div class="rxr">${em.map(x => `<button data-e="${x}">${x}</button>`).join('')}<button class="more" data-more="1" aria-label="المزيد">＋</button></div>` : ''}<div class="ops list">` +
      (m.deleted ? '' : `<button data-o="reply">${svg('reply')}رد</button>`) +
      `<button data-o="hide">${svg('trash')}حذف عندي</button>` +
      (mine && canAct ? `<button data-o="del" class="bad">${svg('block')}حذف للجميع</button>` : '') +
      (m.deleted ? '' : WS.msgActions.filter(a => a.show(m, c)).map(a => `<button data-x="${a.id}"${a.bad ? ' class="bad"' : ''}>${svg(a.icon)}${a.label}</button>`).join('')) + '</div></div>';
    sh.addEventListener('click', async e => {
      if (e.target === sh) return Media.popLayer();
      if (e.target.closest('[data-more]')) { const rx = sh.querySelector('.rxr'); rx.className = 'rxg'; rx.innerHTML = EMOJIS.slice(0, 160).map(x => `<button data-e="${x}">${x}</button>`).join(''); return; }
      const be = e.target.closest('[data-e]'), bo = e.target.closest('[data-o]'), bx = e.target.closest('[data-x]');
      if (bx) { Media.popLayer(); const a = WS.msgActions.find(z => z.id === bx.dataset.x); if (a) a.run(m, c); }
      else if (be) {
        Media.popLayer(); const ref = c.ref.collection('messages').doc(m.id), mineE = (m.react || {})[me.uid];
        ref.update({ ['react.' + me.uid]: mineE === be.dataset.e ? FV.delete() : be.dataset.e }).catch(fail);
      } else if (bo) {
        Media.popLayer(); const o = bo.dataset.o;
        if (o === 'reply') startReply(m);
        else if (o === 'hide') { hideLocal(m.key); draw(); }
        else if (o === 'del') { c.ref.collection('messages').doc(m.id).update({ deleted: true }).then(() => { sync({ action: 'delmsg', chatId: c.id, msgId: m.id }); if (m.fid) MS.del(c.id, m.fid); }).catch(fail); }
      }
    });
    Media.pushLayer(sh);
  }

  // قائمة المحادثة (⋮): قائمة صغيرة من جنب الـ⋮ زي واتساب
  $('cdots').onclick = e => {
    e.stopPropagation(); if (!cur) return;
    const act = id => WS.chatActions.find(z => z.id === id), lbl = a => () => (typeof a.label === 'function' ? a.label(cur) : a.label);
    const nextBg = () => { const order = ['plain', 'dots', 'waves', 'doodle'], n = order[(order.indexOf($('cbody').dataset.bg) + 1) % 4]; setBg(n); };
    const items = [];
    ['search', 'ttl'].forEach(id => { const a = act(id); if (a) items.push({ label: lbl(a), run: () => a.run(cur) }); });
    items.push({ label: 'سمة الدردشة', run: nextBg });
    const bl = act('block'); if (bl) items.push({ label: lbl(bl), bad: true, run: () => bl.run(cur) });
    items.push({ label: 'المزيد', more: [{ label: 'مسح محتوى الدردشة', bad: true, run: () => { if (!cur) return; (cur.list || []).forEach(m => hideLocal(m.key)); draw(); toast('اتمسحت من عندك بس'); } }] });
    popMenu($('cdots'), items);
  };

  // ---------- الإرفاق: كاميرا / معرض ----------
  $('attach').onclick = () => {
    if (!cur) return;
    const s = document.createElement('div'); s.className = 'wlay sheet';
    s.innerHTML = `<div class="sh"><i class="gr"></i><div class="ops grid">
      <button data-o="doc"><span class="oi p">${svg('clip')}</span>مستند</button>
      <button data-o="loc"><span class="oi l">${svg('pin')}</span>الموقع</button>
      <button data-o="cam"><span class="oi c">${svg('camera')}</span>الكاميرا</button>
      <button data-o="gal"><span class="oi g">${svg('image')}</span>المعرض</button>
    </div></div>`;
    s.addEventListener('click', e => {
      if (e.target === s) return Media.popLayer(); const b = e.target.closest('[data-o]'); if (!b) return;
      Media.popLayer();
      if (b.dataset.o === 'loc') return setTimeout(sendLocation, 60);
      if (b.dataset.o === 'doc') return setTimeout(() => $('fdoc').click(), 60);
      setTimeout(() => $(b.dataset.o === 'cam' ? 'fcam' : 'fgal').click(), 60);
    });
    Media.pushLayer(s);
  };
  // ---------- إرسال موقع حالي ----------
  function sendLocation() {
    const c = cur; if (!c) return;
    if (!navigator.geolocation) return toast('تحديد الموقع مش مدعوم على جهازك');
    toast('جاري تحديد موقعك…');
    navigator.geolocation.getCurrentPosition(pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude;
      const mref = c.ref.collection('messages').doc(), b = db.batch();
      b.set(mref, { from: me.uid, kind: 'loc', text: lat.toFixed(6) + ',' + lng.toFixed(6), cli: Media.cli(), at: now() });
      b.update(c.ref, bump(c, '📍 موقع', 'loc'));
      b.commit().then(() => sync({ action: 'msg', chatId: c.id, msgId: mref.id })).catch(fail);
    }, e => toast(e && e.code === 1 ? 'محتاج إذن الموقع — دوس على الموقع تاني وهيطلب منك الإذن' : 'مقدرتش أحدد موقعك'), { enableHighAccuracy: true, timeout: 12000 });
  }
  // ---------- إرسال مستند ----------
  const DOC_MAX = 3 * 1024 * 1024;
  $('fdoc').onchange = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; const c = cur; if (!f || !c) return;
    if (f.size > DOC_MAX) return toast('الملف أكبر من 3 م.ب');
    const fid = Media.fid();
    try {
      await MS.put(c.id, me.uid, fid, f);
      const mref = c.ref.collection('messages').doc(), b = db.batch();
      b.set(mref, { from: me.uid, kind: 'doc', text: f.name, size: f.size, mime: f.type || 'application/octet-stream', fid, cli: Media.cli(), at: now() });
      b.update(c.ref, bump(c, '📎 ' + f.name, 'doc'));
      await timeout(b.commit(), 30000);
      sync({ action: 'msg', chatId: c.id, msgId: mref.id });
    } catch (x) { fail(x); }
  };
  $('cam').onclick = () => { if (cur) $('fcam').click(); };
  const picked = fromCam => e => {
    const f = Array.from(e.target.files || []); e.target.value = ''; if (!cur || !f.length) return; const c = cur;
    WEdit.open({ files: f, multi: true, once: true, back: fromCam ? () => $('fcam').click() : null,
      onDone: (items, once) => items.forEach(it => queueMedia(c, it.kind === 'video'
        ? { kind: 'video', blob: it.blob, url: it.url, w: it.w, h: it.h, dur: it.dur, mime: 'video/webm', text: it.cap || '' }
        : { kind: 'image', blob: it.blob, url: it.url, w: it.w, h: it.h, mime: 'image/jpeg', text: it.cap || '', once })) });
  };
  $('fcam').onchange = picked(true); $('fgal').onchange = picked(false);

  // ---------- إرسال الوسائط (صور/صوت) ----------
  function queueMedia(c, s) {
    if (isBlocked(c)) return toast(blockedMe(c) ? 'لقد تم حظرك' : 'ألغِ الحظر الأول عشان تبعت');
    const key = Media.cli(), m = { key, id: '', cli: key, from: me.uid, at: new Date(), kind: s.kind, text: s.text || '', w: s.w, h: s.h, dur: s.dur, pk: s.pk, mime: s.mime, pending: true, fail: false, react: {}, once: !!s.once, fid: Media.fid(), local: { url: s.url, blob: s.blob }, chat: c };
    if (c.reply) { m.rp = c.reply; c.reply = null; if (cur === c) rpBar(); }
    localMedia.set(key, m.local); if (localMedia.size > 40) localMedia.delete(localMedia.keys().next().value);
    c.st.out.push(m); if (cur === c) { draw(); toEnd(true); }
    pushMedia(m);
  }
  async function pushMedia(m) {
    const c = m.chat; m.fail = false; if (cur === c) draw();
    try {
      if (!m.uploaded) { await MS.put(c.id, me.uid, m.fid, m.local.blob); m.uploaded = true; }
      const mref = c.ref.collection('messages').doc(m.msgId || (m.msgId = c.ref.collection('messages').doc().id));
      const data = { from: me.uid, kind: m.kind, text: m.text, cli: m.key, fid: m.fid, mime: m.mime, at: now() };
      if (m.once) data.once = true; addTtl(c, data);
      ['w', 'h', 'dur', 'pk', 'rp'].forEach(k => { if (m[k] != null) data[k] = m[k]; });
      const b = db.batch(); b.set(mref, data); b.update(c.ref, bump(c, lastLabel(m.kind, m.text, m.dur), m.kind));
      await timeout(b.commit(), 30000);
      sync({ action: 'msg', chatId: c.id, msgId: mref.id });
    } catch (e) { m.fail = true; if (cur === c) { draw(); toast(e && e.code === 'app/too-big' ? 'الملف كبير' : 'فشل الإرسال، اضغط على العلامة الحمرا لإعادة المحاولة'); } }
  }

  // ---------- تسجيل صوتي ----------
  let rec = null, recI = 0;
  async function startRec() {
    if (!cur || rec) return;
    if (!Media.canRecord()) return toast('التسجيل الصوتي مش مدعوم على جهازك');
    const lv = $('lv'), NB = 26; lv.innerHTML = '<i></i>'.repeat(NB); $('rt').textContent = '٠:٠٠';
    try {
      rec = await Media.record({
        onLevel: p => { const bs = lv.children; for (let j = 0; j < bs.length - 1; j++) bs[j].style.height = bs[j + 1].style.height; bs[bs.length - 1].style.height = Math.max(10, p) + '%'; },
        onTick: s => { $('rt').textContent = dur(s); },
        onMax: () => stopRec(true),
      });
    } catch (e) { return toast(e && e.name === 'NotAllowedError' ? 'محتاج إذن الميكروفون — جرّب تاني وهيطلب منك الإذن' : 'مش قادر أفتح الميكروفون'); }
    $('bar').hidden = true; $('rec').hidden = false; closeEmoji(); typing('rec');
    try { navigator.vibrate && navigator.vibrate(20); } catch (e) {}
    clearInterval(recI); recI = setInterval(() => typing('rec'), 3000);
  }
  async function stopRec(sendIt) {
    if (!rec) return; const r = rec, c = cur; rec = null; clearInterval(recI);
    $('rec').hidden = true; $('bar').hidden = false; if (c) { c.lastK = 'rec'; typing(''); }
    const out = await r.stop(sendIt);
    if (!out || !c) return;
    if (out.short) return toast('الرسالة قصيرة جدًا');
    queueMedia(c, { kind: 'audio', blob: out.blob, url: URL.createObjectURL(out.blob), dur: out.dur, pk: out.pk, mime: out.mime });
  }
  $('rdel').onclick = () => stopRec(false);
  $('rsend').onclick = () => stopRec(true);

  // ---------- المكالمات ----------
  $('call').onclick = () => cur && Calls.start(cur.other, cur.name, 'audio');
  $('vcall').onclick = () => cur && Calls.start(cur.other, cur.name, 'video');
  // سجل المكالمة جوه المحادثة (بيتكتب من عند المتصل بس)
  // ---------- النسخة الكاملة من صورة الحساب ----------
  // بتتخزن في statuses/av_<uid> (kind=avatar) + الوسائط بتاعتها، وبتتقرا لما حد يفتح الصورة بحجمها الكامل
  const AVDOC = u => 'statuses/av_' + u;
  async function publishAvatar(v, full) {
    const ref = db.doc(AVDOC(me.uid)); let old = null;
    try { const d = await ref.get(); old = d.exists ? d.data() : null; } catch (e) {}
    if (!/^i:/.test(v)) { if (old) { if (old.fid) await MS.del(AVDOC(me.uid), old.fid); await ref.delete().catch(() => {}); } return; }
    const au = (audOf)('av'), vis = {}; if (au.allow) vis.allow = au.allow; else vis.allow = FV.delete(); if (au.deny) vis.deny = au.deny; else vis.deny = FV.delete();
    if (full && full.blob) {
      const fid = 'a' + Date.now().toString(36); await MS.put(AVDOC(me.uid), me.uid, fid, full.blob);
      await ref.set({ uid: me.uid, kind: 'avatar', th: v, fid, mime: 'image/jpeg', w: full.w, h: full.h, at: now(), cat: Date.now(), exp: 9999999999999, ...(au.allow ? { allow: au.allow } : {}), ...(au.deny ? { deny: au.deny } : {}) });
      if (old && old.fid && old.fid !== fid) MS.del(AVDOC(me.uid), old.fid);
    } else if (old) await ref.update({ th: v, ...vis });
  }
  const AVC = new Map();
  async function avDoc(uid) {
    const d = await db.doc(AVDOC(uid)).get(); if (!d.exists) return null; const x = d.data();
    if (uid !== me.uid && (!visTo(x, me.uid) || ((((chatMeta.get(chatIdOf(uid)) || {}).blocked) || {})[uid]))) return null; return x;
  }
  async function avThumb(uid) { const x = await avDoc(uid); return x && x.th || ''; }
  async function avFull(uid) {
    const x = await avDoc(uid); if (!x) return null; if (!x.fid) return { thumb: x.th };
    const k = AVDOC(uid) + x.fid; if (AVC.has(k)) return { url: AVC.get(k), thumb: x.th };
    const r = await MS.get(AVDOC(uid), x.fid, x.mime || 'image/jpeg'); AVC.set(k, r.url); return { url: r.url, thumb: x.th };
  }
  function logCall({ peer, kind, state, dur: secs }) {
    const members = [me.uid, peer].sort(), id = members.join('_'), ref = db.doc('chats/' + id), mref = ref.collection('messages').doc();
    const label = '📞 ' + (kind === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية');
    const b = db.batch();
    b.set(mref, { from: me.uid, kind: 'call', text: kind, cs: state, dur: secs || 0, cli: Media.cli(), at: now() });
    b.update(ref, { last: label, lastFrom: me.uid, lastAt: now(), lastKind: 'call', ['unread.' + peer]: state === 'missed' ? FV.increment(1) : FV.increment(0) });
    b.commit().catch(() => {});
  }

  // ---------- الإيموجي ----------
  const EMOJIS = '😀 😃 😄 😁 😆 😅 😂 🤣 🥲 ☺️ 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😮‍💨 🤥 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👻 👽 🤖 🙈 🙉 🙊 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💨 🔥 ✨ ⭐ 🌟 🎉 🎊 🎁 🎈 👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤝 🙏 💪 👏 🙌 👐 🤲 ✍️ 💅 👀 👁️ 🧠 🫶 🫡 🌹 🌸 🌞 🌙 ☀️ ⚡ ☔ ❄️ 🍕 🍔 🍟 ☕ 🍰 🎂 ⚽ 🏆 🎵 🎧 📱 💻 📷 💡 🔑 🚗 ✈️ 🏠 💊 🩺'.split(' ');
  // لوحة إيموجي كبيرة: كل الإيموجي من نطاقات يونيكود، والغير مدعوم على الجهاز بيتشال
  let emoBuilt = false;
  function buildEmoji() {
    if (emoBuilt) return; emoBuilt = true;
    const P = $('emoji'), seen = new Set(), skip = /^[#*0-9©®]$/u;
    let ok = () => true;
    try {
      const cv = document.createElement('canvas'); cv.width = cv.height = 32; const cx = cv.getContext('2d', { willReadFrequently: true });
      const sig = ch => { cx.clearRect(0, 0, 32, 32); cx.font = '22px "Noto Color Emoji",system-ui,sans-serif'; cx.textBaseline = 'top'; cx.fillText(ch, 2, 2); const d = cx.getImageData(0, 0, 32, 32).data; let h = 0, n = 0; for (let k = 3; k < d.length; k += 4) { if (d[k]) { n++; h = (h * 31 + k + d[k]) | 0; } } return n ? h : 0; };
      const bad = new Set([sig('\u{10FFFE}'), sig('\u{FFFF}'), 0]);
      if (sig('😀') && !bad.has(sig('😀'))) ok = ch => !bad.has(sig(ch));
    } catch (e) {}
    const mk = cp => {
      const ch = String.fromCodePoint(cp);
      if (!/\p{Emoji}/u.test(ch) || skip.test(ch) || (cp >= 0x1F3FB && cp <= 0x1F3FF) || (cp >= 0x1F1E6 && cp <= 0x1F1FF)) return null;
      return /\p{Emoji_Presentation}/u.test(ch) ? ch : ch + '️';
    };
    const G = [
      ['وجوه', [[0x1F600, 0x1F64F], [0x1F910, 0x1F92F], [0x1F970, 0x1F97F], [0x1FAE0, 0x1FAEF]]],
      ['ناس وإيدين', [[0x1F440, 0x1F4AB], [0x1F930, 0x1F93F], [0x1F9B0, 0x1F9BF], [0x1F9D0, 0x1F9FF], [0x1FAC0, 0x1FADF], [0x261D, 0x261D], [0x270A, 0x270D]]],
      ['حيوانات وطبيعة', [[0x1F400, 0x1F43F], [0x1F980, 0x1F9AF], [0x1F300, 0x1F344], [0x1FAB0, 0x1FABF]]],
      ['أكل وشرب', [[0x1F345, 0x1F37F], [0x1F950, 0x1F96F], [0x1F9C0, 0x1F9CF], [0x2615, 0x2615], [0x1FAD0, 0x1FADF]]],
      ['نشاطات وسفر', [[0x1F380, 0x1F3FA], [0x1F680, 0x1F6FF], [0x1F3C0, 0x1F3CF], [0x26BD, 0x26BE], [0x26F0, 0x26FA], [0x1F93A, 0x1F94F], [0x1F9E7, 0x1F9FF]]],
      ['أشياء', [[0x1F4AC, 0x1F4FF], [0x1F500, 0x1F53D], [0x1F550, 0x1F567], [0x1F5A4, 0x1F5FF], [0x1F9A0, 0x1F9AF], [0x1FA70, 0x1FAAF]]],
      ['رموز', [[0x2600, 0x26FF], [0x2700, 0x27BF], [0x2B00, 0x2BFF], [0x2190, 0x21FF], [0x1F170, 0x1F251], [0x1F7E0, 0x1F7EB], [0x203C, 0x203C], [0x2049, 0x2049], [0x2122, 0x2122], [0x2139, 0x2139], [0x231A, 0x23FF], [0x25AA, 0x25FE], [0x3030, 0x3030], [0x303D, 0x303D], [0x3297, 0x3299]]]
    ];
    const IC = {
      'وجوه': '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.2c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2"/><path d="M9 9.5h.01M15 9.5h.01" stroke-width="2.6"/>',
      'ناس وإيدين': '<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V11m0-3.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 6-5.5 6S6 18 5 15.5l-1-2.7A1.5 1.5 0 0 1 6.7 11.600L8 14"/>',
      'حيوانات وطبيعة': '<path d="M12 20c-4 0-7-2.600-7-6 0-2 1.500-3 3.500-3 1.200 0 2 .6 3.500.6s2.300-.6 3.500-.6c2 0 3.500 1 3.500 3 0 3.400-3 6-7 6z"/><circle cx="6" cy="7.500" r="1.800"/><circle cx="10" cy="4.800" r="1.800"/><circle cx="14" cy="4.800" r="1.800"/><circle cx="18" cy="7.500" r="1.800"/>',
      'أكل وشرب': '<path d="M6 3v7a3 3 0 0 0 3 3v8M9 3v6M12 3v7a3 3 0 0 1-3 3M17 21V3c-2.500 1.500-3.500 4-3.500 7.500 0 2 1 3 3.500 3"/>',
      'نشاطات وسفر': '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.600 5.600c3 2.500 3 10.300 0 12.800M18.400 5.600c-3 2.500-3 10.300 0 12.800"/>',
      'أشياء': '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.6.5 1 1.200 1 2.100h5c0-.9.4-1.600 1-2.100A6 6 0 0 0 12 3z"/>',
      'رموز': '<path d="M12 20.500s-7.500-4.400-7.500-10A4.300 4.300 0 0 1 12 7.800a4.300 4.300 0 0 1 7.500 2.700c0 5.600-7.500 10-7.500 10z"/>',
      'أعلام': '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
      'المستخدمة': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
    };
    const cats = [];
    G.forEach(([name, rs]) => {
      const out = [];
      rs.forEach(([a, z]) => { for (let cp = a; cp <= z; cp++) { const ch = mk(cp); if (ch && !seen.has(ch)) { seen.add(ch); if (ok(ch)) out.push(ch); } } });
      if (name === 'وجوه') EMOJIS.forEach(e => { if (!seen.has(e)) { seen.add(e); out.push(e); } });
      if (out.length) cats.push([name, out]);
    });
    const FL = 'EG SA AE KW QA BH OM JO LB SY IQ PS YE LY TN DZ MA SD SO MR DJ KM TR IR US GB FR DE IT ES RU CN JP KR IN BR'.split(' ');
    cats.push(['أعلام', FL.map(c => String.fromCodePoint(...[...c].map(x => 0x1F1E6 + x.charCodeAt(0) - 65)))]);
    let recent = []; try { recent = JSON.parse(localStorage.getItem('ws_emo_r') || '[]'); } catch (e) {}
    if (recent.length) cats.unshift(['المستخدمة', recent]);
    P.innerHTML = '<div class="emt"></div><div class="emg"></div>';
    const T = P.querySelector('.emt'), Gd = P.querySelector('.emg');
    const show = k => {
      T.querySelectorAll('button').forEach((b, n) => b.classList.toggle('on', n === k));
      const frag = document.createDocumentFragment(), h = document.createElement('h5'); h.textContent = cats[k][0]; frag.append(h);
      cats[k][1].forEach(ch => { const b = document.createElement('button'); b.type = 'button'; b.textContent = ch; b.onpointerdown = ev => ev.preventDefault();
        b.onclick = () => { text.setRangeText(ch, text.selectionStart, text.selectionEnd, 'end'); fit(); updSend(); try { const r = [ch, ...recent.filter(x => x !== ch)].slice(0, 24); recent = r; localStorage.setItem('ws_emo_r', JSON.stringify(r)); } catch (e) {} }; frag.append(b); });
      Gd.replaceChildren(frag); Gd.scrollTop = 0;
    };
    cats.forEach(([name], k) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', name); b.title = name;
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round">' + (IC[name] || IC['رموز']) + '</svg>'; b.onpointerdown = ev => ev.preventDefault(); b.onclick = () => show(k); T.append(b); });
    show(0);
  }
  function closeEmoji() { $('emoji').hidden = true; $('emo').innerHTML = svg('emoji'); }
  $('emo').onclick = () => {
    if ($('emoji').hidden) { text.blur(); buildEmoji(); $('emoji').hidden = false; $('emo').innerHTML = svg('kbd'); }
    else { closeEmoji(); text.focus(); }
  };

  function closeChat() {
    document.body.classList.remove('blkme');
    clearMsel();
    stopViewing();
    unMsgs && unMsgs(); unChat && unChat(); unPres && unPres(); unMsgs = unChat = unPres = null;
    if (cur) { clearInterval(cur.subT); if (cur.lastK && me) { cur.ref.update({ ['typing.' + me.uid]: { k: '', t: Date.now() } }).catch(() => {}); } }
    if (rec) { const r = rec; rec = null; clearInterval(recI); r.stop(false); }
    Media.stopAudio(); Media.closeAll();
    cur = null; $('mlist').replaceChildren(); $('rec').hidden = true;
  }
  const back = () => { closeChat(); show('home'); renderList(); };
  document.querySelector('.chd').addEventListener('click', e => { if (cur && e.target.closest('.av,.who')) { const W = window.WS; W.contact && W.contact(cur); } });
  $('back').onclick = back;
  // واجهة للإضافات (extras.js)
  Object.assign(window.WS, {
    db, auth, FV, now, MS, toast, fail, me: () => me, prof: () => prof, cur: () => cur, chats: () => chats, chatMeta, store, HID, hideLocal,
    setAvatar: async (v, full) => { prof.av = v; await db.doc('users/' + me.uid).update({ av: v }); renderMe(); repaintAvatars(); await pushInfo(); publishAvatar(v, full).catch(() => {}); },
    avFull, avThumb,
    priv, okFor, audOf, ctUids,
    peers: () => { const o = []; chatMeta.forEach((m, id) => { const u = id.split('_').find(x => x !== me.uid), n = ((m || {}).names || {})[u] || ''; if (u && n) o.push({ uid: u, name: n }); }); return o.sort((x, y) => x.name.localeCompare(y.name, 'ar')); },
    setPriv: async patch => { prof.priv = Object.assign({}, priv(), patch); await db.doc('users/' + me.uid).update({ priv: prof.priv }); await pushInfo(); presWrite(!document.hidden); publishAvatar(prof.av || '', null).catch(() => {}); },
    LISTS, ARCH, LOCK, invite, inviteText, setView, delList: n => { delete LISTS[n]; lsSet('wsLists', LISTS); if (filt === 'l:' + n) filt = 'all'; renderChips(); renderList(); }, draw, open, back, setTab, jumpTo, queueMedia, sync, openUrl, getFast, ms,
    HINT, flagOn, toggleFlag, clearChat, renderList, confirmSheet,
    ensureChat: async (other, name) => { const id = [me.uid, other].sort().join('_'), ref = db.doc('chats/' + id); if (!chatMeta.has(id)) await ref.set({ members: [me.uid, other].sort(), names: { [me.uid]: prof.name, [other]: name } }, { merge: true }); return { id, ref, other, name }; },
    sendRaw: (c, data, last) => { const m = c.ref.collection('messages').doc(), b = db.batch(); b.set(m, { from: me.uid, cli: Media.cli(), at: now(), ...data }); b.update(c.ref, bump(c, last, data.kind)); return b.commit().then(() => sync({ action: 'msg', chatId: c.id, msgId: m.id })); },
  });
  if (window.WS.ready) window.WS.ready();
  const App = window.Capacitor?.Plugins?.App;
  App && App.addListener('backButton', () => {
    if (Calls.active()) return toast('أنهي المكالمة الأول');
    if (document.querySelector('.cprog:not([hidden])')) return;
    if (Media.hasLayer()) Media.popLayer();
    else if (sel.size && !cur) { sel.clear(); paintSel(); }
    else if (!cur && !$('home').hidden && tab === 'chats' && view !== 'main') setView('main');
    else if (rec) stopRec(false);
    else if (!$('hm').hidden) $('hm').hidden = true;
    else if (!$('nm').hidden) $('nm').hidden = true;
    else if (cur && rxm) closeRx();
    else if (cur && msel.size) clearMsel();
    else if (cur && !$('emoji').hidden) closeEmoji();
    else if (cur) back();
    else if (!$('home').hidden && tab !== 'chats') setTab('chats');
    else App.exitApp();
  });
}
