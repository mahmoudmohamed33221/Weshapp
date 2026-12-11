const $ = id => document.getElementById(id);
paintIcons();
const show = id => ['login','home','chat'].forEach(s => $(s).hidden = s !== id);
setTimeout(() => $("intro").classList.add("gone"), 3800); // الأنيميشن بيخلص ~2.3ث + تثبيت 1.5ث

if (!FIREBASE_CONFIG.apiKey) { show('login'); $('err').textContent = 'حط بيانات Firebase في config.js'; }
else start();

function start() {
  firebase.initializeApp(FIREBASE_CONFIG);
  const auth = firebase.auth(), db = firebase.firestore(), now = () => firebase.firestore.FieldValue.serverTimestamp();
  db.enablePersistence().catch(() => {});
  let me, prof, cur, unList, unMsgs, unChat, peerRead = 0, docs = [], registering = false, signup = false, pushToken = null, pendingOpen = null, pendingHash = null, tab = 'chats', chats = [], firstDraw = false, newN = 0;
  const fail = e => alert('حصلت مشكلة: ' + (e.message || e.code));
  const ms = t => t ? t.toMillis() : 0;
  const timeout = (p, t = 20000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: 'app/timeout' }), t))]);

  // ---------- تحميل + رسائل سريعة ----------
  const busy = t => { $('busy').hidden = !t; if (t) $('busyt').textContent = t; $('go').disabled = $('sw').disabled = !!t; };
  let toastT;
  const toast = t => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 2600); };
  const syncState = t => { $('sync').textContent = t; };

  // مزامنة مع شيت جوجل: بنبعت التوكن والسكربت بيتحقق منه من Firestore. بنقرا الرد عشان نعرف لو في مشكلة.
  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.1 10.1 0 0 1 12 19C5.6 19 2 12 2 12a18 18 0 0 1 4.1-5M9.9 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-2.2 3.2M3 3l18 18"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  const sync = async body => {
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
          // لو المتصفح منع قراءة الرد: نبعت من غير قراءة (الطلب بينفذ برضو)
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

  // بيعمل ملف المستخدم + الـID التلقائي (أول حرف من الاسم + _ + رقم عشوائي، ولو متاخد بنجرب رقم تاني)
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
        if (p2.exists && p2.data().uid !== user.uid) throw { code: 'app/phone-used' };   // اتاخد في نفس اللحظة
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
      if (!isNew) { await timeout(auth.signInWithEmailAndPassword(email, pass)); return; }   // onAuthStateChanged بيكمل ويقفل التحميل
      let user, fresh = true;
      try { ({ user } = await timeout(auth.createUserWithEmailAndPassword(email, pass))); }
      catch (e) {
        if (e.code !== 'auth/email-already-in-use') throw e;
        // الحساب موجود (تسجيل اتقطع قبل كده أو ضغطت مرتين): لو كلمة السر صح نكمل عليه
        fresh = false;
        try { ({ user } = await timeout(auth.signInWithEmailAndPassword(email, pass))); } catch (e2) { throw e; }
      }
      try {
        const has = (await timeout(db.doc('users/' + user.uid).get())).exists;
        if (!has) { await createProfile(user, name, phone); pendingHash = await sha256(user.uid + ':' + pass).catch(() => null); }
      } catch (e) { if (fresh) await user.delete().catch(() => {}); else await auth.signOut().catch(() => {}); throw e; }   // نلغي الحساب الناقص
      registering = false;
      await loadHome(user, 'تم إنشاء حسابك ✓');
    } catch (e) { registering = false; busy(''); $('err').textContent = msg(e); }
  };
  $('go').onclick = () => enter(signup);
  $('sw').onclick = () => mode(!signup);

  // ---------- القوائم (الرسائل / الحالات / الإعدادات) ----------
  const setTab = t => {
    tab = t;
    ['chats', 'status', 'settings'].forEach(x => $('p-' + x).hidden = x !== t);
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    $('menu').hidden = true;
    $('ttl').textContent = { chats: 'Weshapp', status: 'الحالات', settings: 'الإعدادات' }[t];
  };
  ['addstat', 'spen', 'scam'].forEach(i => $(i).onclick = () => toast('الحالات هتتضاف قريباً'));
  // خلفية المحادثات (بتتحفظ على الجهاز)
  const setBg = v => { $('cbody').dataset.bg = v; document.querySelectorAll('#bgs button').forEach(b => b.classList.toggle('on', b.dataset.b === v)); try { localStorage.setItem('wsBg', v); } catch (e) {} };
  document.querySelectorAll('#bgs button').forEach(b => b.onclick = () => setBg(b.dataset.b));
  let savedBg = 'waves'; try { savedBg = localStorage.getItem('wsBg') || 'waves'; } catch (e) {}
  setBg(savedBg);
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => setTab(b.dataset.t));
  $('dots').onclick = e => { e.stopPropagation(); $('menu').hidden = !$('menu').hidden; };
  $('m-settings').onclick = () => setTab('settings');
  document.addEventListener('click', () => { $('menu').hidden = true; });

  $('out').onclick = async () => {
    // نشيل توكن الإشعارات من الحساب ده قبل الخروج، عشان الجهاز ميستلمش إشعارات حد خرج
    try { if (pushToken && me) await timeout(db.doc('users/' + me.uid).update({ fcmTokens: firebase.firestore.FieldValue.arrayRemove(pushToken) }), 5000); } catch (e) {}
    auth.signOut();
  };
  const renderMe = () => {
    if (!prof) return;
    $('sname').textContent = prof.name; { const a = avatar(prof.name, 'lg'); $('sav').replaceWith(a); a.id = 'sav'; } $('sid').textContent = '@' + prof.handle + '  ✎'; $('sphone').textContent = '+' + prof.phone;
  };

  // ---------- تعديل الـID (مع فحص لحظي إنه مش متاخد) ----------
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
  $('hcopy').onclick = () => { navigator.clipboard?.writeText(prof.handle).then(() => hSay('اتنسخ ✓', 'ok')).catch(() => {}); };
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

  // ---------- الإشعارات (FCM) ----------
  const Push = window.Capacitor?.Plugins?.PushNotifications;
  const pushSay = t => { $('pushst').textContent = t; };
  const saveToken = () => {
    if (me && pushToken) db.doc('users/' + me.uid).update({ fcmTokens: firebase.firestore.FieldValue.arrayUnion(pushToken) }).then(() => pushSay('شغالة ✓')).catch(e => pushSay('✗ ' + (e.code || e.message)));
  };
  const flushOpen = () => { if (pendingOpen && prof && me) { const p = pendingOpen; pendingOpen = null; open(p.peer, p.name); } };
  async function initPush() {
    if (!Push) return pushSay('مش متاحة (نسخة الويب)');
    try {
      let p = await Push.checkPermissions();
      if (p.receive !== 'granted') p = await Push.requestPermissions();
      if (p.receive !== 'granted') return pushSay('مرفوضة — فعّلها من إعدادات الموبايل');
      await Push.createChannel({ id: 'messages', name: 'الرسائل', description: 'رسائل Weshapp', importance: 5, visibility: 1, vibration: true, sound: 'default' });
      await Push.register();    // بيرجّع التوكن في listener 'registration'
    } catch (e) { pushSay('✗ ' + (e.message || e)); }
  }
  if (Push) {
    Push.addListener('registration', t => { pushToken = t.value; saveToken(); });
    Push.addListener('registrationError', e => pushSay('✗ ' + (e.error || 'فشل التسجيل')));
    Push.addListener('pushNotificationActionPerformed', a => {
      const d = (a.notification && a.notification.data) || {};
      if (d.peer) { pendingOpen = { peer: d.peer, name: d.name || '' }; flushOpen(); }
    });
  }

  // ---------- الدخول للتطبيق ----------
  auth.onAuthStateChanged(u => {
    me = u; prof = null; unList && unList(); close();
    if (!u) { busy(''); return show('login'); }
    if (registering) return;
    loadHome(u);
  });

  async function loadHome(u, welcome) {
    try { prof = (await timeout(db.doc('users/' + u.uid).get())).data(); }
    catch (e) { busy(''); show('login'); $('err').textContent = msg(e); return; }
    if (!prof) {
      busy(''); await auth.signOut().catch(() => {});
      mode(true); $('err').textContent = 'حسابك ناقص. اكتب اسمك ورقمك وسجّل بنفس الإيميل وكلمة السر عشان نكمله';
      return;
    }
    renderMe(); setTab('chats'); show('home'); busy('');
    if (welcome) toast(welcome + '  @' + prof.handle);
    sync({ action: 'register', pwHash: pendingHash }); pendingHash = null;
    initPush(); flushOpen();
    unList = db.collection('chats').where('members', 'array-contains', u.uid).onSnapshot(s => {
      chats = s.docs.map(d => d.data({ serverTimestamps: 'estimate' }));
      renderList();
      // علّم إن الرسايل وصلت للموبايل (صحين)
      s.docs.forEach(d => {
        const c = d.data();
        if (c.lastFrom && c.lastFrom !== me.uid && ms(c.lastAt) > ms((c.delivered || {})[me.uid]))
          d.ref.update({ ['delivered.' + me.uid]: now() });
      });
    }, fail);
  }

  // ---------- قائمة المحادثات (شكل واتساب) ----------
  function renderList() {
    if (!me) return;
    const q = $('q').value.trim().toLowerCase();
    let total = 0;
    const rows = chats.map(c => {
      const other = c.members.find(m => m !== me.uid), t = ms(c.lastAt), un = (c.unread && c.unread[me.uid]) || 0;
      total += un;
      return {
        other, name: c.names[other] || '', last: c.last || '', mine: c.lastFrom === me.uid, t, unread: un,
        at: c.lastAt ? c.lastAt.toDate() : null,
        status: ms((c.read || {})[other]) >= t ? 'r' : ms((c.delivered || {})[other]) >= t ? '2' : '1',
      };
    }).filter(r => !q || r.name.toLowerCase().includes(q)).sort((a, b) => b.t - a.t);
    $('list').replaceChildren(...rows.map(r => { const li = buildChatRow(r); li.onclick = () => open(r.other, r.name); return li; }));
    $('hint').hidden = chats.length > 0;
    $('nbadge').hidden = !total; $('nbadge').textContent = total > 99 ? '+99' : num(total);
  }
  $('q').oninput = renderList;

  const nSay = t => { $('nst').textContent = t; };
  $('add').onclick = () => { $('nin').value = ''; nSay(''); $('nm').hidden = false; $('nin').focus(); };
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
    $('nm').hidden = true; open(d.data().uid, d.data().name);
  };

  async function open(other, name) {
    close();
    const members = [me.uid, other].sort(), ref = db.doc('chats/' + members.join('_'));
    let unreadN = 0;
    try {
      await ref.set({ members, names: { [me.uid]: me.displayName || me.email, [other]: name } }, { merge: true });
      unreadN = (((await ref.get()).data() || {}).unread || {})[me.uid] || 0;   // عدد الرسايل اللي ماتقراتش (للفاصل "رسائل غير مقروءة")
    } catch (e) { return fail(e); }
    cur = { ref, other, name, delivered: 0, unreadN, n: 0 }; firstDraw = true; newN = 0;
    $('peer').textContent = name; { const a = avatar(name, 'sm'); $('pav').replaceWith(a); a.id = 'pav'; } $('text').value = ''; fit(); closeEmoji(); $('down').hidden = true;
    show('chat');
    if (unreadN) ref.update({ ['unread.' + me.uid]: 0 }).catch(() => {});
    unChat = ref.onSnapshot(d => {
      const c = d.data(); if (!c) return;
      peerRead = ms((c.read || {})[other]);
      cur.delivered = ms((c.delivered || {})[other]);
      draw();
    });
    unMsgs = ref.collection('messages').orderBy('at').limitToLast(100).onSnapshot({ includeMetadataChanges: true }, s => {
      docs = s.docs; draw();
      if (s.docChanges().some(x => x.type === 'added' && x.doc.data().from === other) && !document.hidden)
        ref.update({ ['read.' + me.uid]: now(), ['delivered.' + me.uid]: now(), ['unread.' + me.uid]: 0 });
    }, fail);
  }

  // ---------- رسم الرسايل ----------
  const box = () => $('msgs');
  const nearEnd = () => box().scrollHeight - box().scrollTop - box().clientHeight < 90;
  const toEnd = smooth => box().scrollTo({ top: box().scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  function draw() {
    if (!cur) return;
    const stick = firstDraw || nearEnd(), keep = box().scrollTop;
    const msgs = docs.map(d => { const m = d.data({ serverTimestamps: 'estimate' }); return { text: m.text, from: m.from, at: m.at.toDate(), pending: d.metadata.hasPendingWrites }; });
    const fresh = msgs.slice(cur.n).filter(m => m.from !== me.uid).length, lastMine = msgs.length && msgs[msgs.length - 1].from === me.uid;
    $('mlist').replaceChildren(buildMessages(msgs, { me: me.uid, peerRead, delivered: cur.delivered, unreadN: cur.unreadN }));
    if (firstDraw && msgs.length) {
      const ud = $('mlist').querySelector('.ud');
      if (ud) box().scrollTop = Math.max(0, ud.offsetTop - 60); else toEnd();
      firstDraw = false;
    } else if (stick || lastMine) { toEnd(); newN = 0; }
    else { box().scrollTop = keep; if (cur.n && fresh) newN += fresh; }
    cur.n = msgs.length; syncDown();
  }
  function syncDown() {
    const far = !nearEnd();
    $('down').hidden = !far; if (!far) newN = 0;
    $('dcnt').hidden = !newN; $('dcnt').textContent = num(newN);
  }
  $('msgs').addEventListener('scroll', syncDown, { passive: true });
  $('down').onclick = () => { toEnd(true); newN = 0; };

  // ---------- شريط الكتابة ----------
  const text = $('text');
  function fit() { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight, 130) + 'px'; }
  function updSend() {
    const go = !!text.value.trim(), b = $('send');
    b.classList.toggle('go', go); b.dataset.p = ''; b.innerHTML = svg(go ? 'send' : 'mic');
    b.setAttribute('aria-label', go ? 'إرسال' : 'تسجيل صوتي');
    $('attach').hidden = $('cam').hidden = false; $('cam').hidden = go;
  }
  text.oninput = () => { fit(); updSend(); };
  text.onfocus = () => closeEmoji();
  text.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(); } };
  $('send').onpointerdown = e => e.preventDefault();   // الكيبورد يفضل مفتوح
  $('send').onclick = () => text.value.trim() ? send() : toast('الرسائل الصوتية هتتضاف قريباً');
  $('attach').onclick = () => toast('إرسال الملفات هيتضاف قريباً');
  $('cam').onclick = () => toast('إرسال الصور هيتضاف قريباً');
  $('vcall').onclick = $('call').onclick = () => toast('المكالمات هتتضاف قريباً');
  $('cdots').onclick = () => toast('المزيد من الخيارات هيتضاف قريباً');

  function send() {
    const t = text.value.trim();
    if (!t || !cur) return;
    text.value = ''; fit(); updSend();
    const batch = db.batch(), mref = cur.ref.collection('messages').doc(), chatId = cur.ref.id;
    batch.set(mref, { from: me.uid, text: t, at: now() });
    batch.update(cur.ref, { last: t.slice(0, 80), lastFrom: me.uid, lastAt: now(), ['unread.' + cur.other]: firebase.firestore.FieldValue.increment(1) });
    batch.commit().then(() => sync({ action: 'msg', chatId, msgId: mref.id })).catch(fail);
  }

  // ---------- الإيموجي ----------
  const EMOJIS = '😀 😃 😄 😁 😆 😅 😂 🤣 🥲 ☺️ 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😮‍💨 🤥 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👻 👽 🤖 🙈 🙉 🙊 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💨 🔥 ✨ ⭐ 🌟 🎉 🎊 🎁 🎈 👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤝 🙏 💪 👏 🙌 👐 🤲 ✍️ 💅 👀 👁️ 🧠 🫶 🫡 🌹 🌸 🌞 🌙 ☀️ ⚡ ☔ ❄️ 🍕 🍔 🍟 ☕ 🍰 🎂 ⚽ 🏆 🎵 🎧 📱 💻 📷 💡 🔑 🚗 ✈️ 🏠 💊 🩺'.split(' ');
  EMOJIS.forEach(e => { const b = document.createElement('button'); b.type = 'button'; b.textContent = e; b.onpointerdown = ev => ev.preventDefault(); b.onclick = () => { text.setRangeText(e, text.selectionStart, text.selectionEnd, 'end'); fit(); updSend(); }; $('emoji').append(b); });
  function closeEmoji() { $('emoji').hidden = true; $('emo').innerHTML = svg('emoji'); }
  $('emo').onclick = () => {
    if ($('emoji').hidden) { text.blur(); $('emoji').hidden = false; $('emo').innerHTML = svg('kbd'); }
    else { closeEmoji(); text.focus(); }
  };

  function close() { unMsgs && unMsgs(); unChat && unChat(); cur = null; docs = []; peerRead = 0; $('mlist').replaceChildren(); }
  const back = () => { close(); show('home'); };
  $('back').onclick = back;
  const App = window.Capacitor?.Plugins?.App;
  App && App.addListener('backButton', () => {
    if (!$('hm').hidden) $('hm').hidden = true;
    else if (!$('nm').hidden) $('nm').hidden = true;
    else if (cur && !$('emoji').hidden) closeEmoji();
    else if (cur) back();
    else if (!$('home').hidden && tab !== 'chats') setTab('chats');
    else App.exitApp();
  });
}
