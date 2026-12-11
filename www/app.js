const $ = id => document.getElementById(id);
const show = id => ['login','home','chat'].forEach(s => $(s).hidden = s !== id);
setTimeout(() => $("intro").classList.add("gone"), 5200); // الأنيميشن بيخلص ~2.3ث + تثبيت 2ث إضافية

if (!FIREBASE_CONFIG.apiKey) { show('login'); $('err').textContent = 'حط بيانات Firebase في config.js'; }
else start();

function start() {
  firebase.initializeApp(FIREBASE_CONFIG);
  const auth = firebase.auth(), db = firebase.firestore(), now = () => firebase.firestore.FieldValue.serverTimestamp();
  db.enablePersistence().catch(() => {});
  let me, prof, cur, unList, unMsgs, unChat, peerRead = 0, docs = [], registering = false, signup = false;
  const fail = e => alert('حصلت مشكلة: ' + e.message);
  const ms = t => t ? t.toMillis() : 0;

  // مزامنة مع شيت جوجل (اختياري): بنبعت التوكن والسكربت بيتحقق منه من Firestore
  const sync = async body => {
    if (!window.SHEET_URL || !auth.currentUser) return;
    try {
      const idToken = await auth.currentUser.getIdToken();
      fetch(window.SHEET_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ ...body, idToken }) }).catch(() => {});
    } catch (e) {}
  };

  const mode = s => {
    signup = s; $('extra').hidden = !s; $('err').textContent = '';
    $('in').textContent = s ? 'عندي حساب' : 'دخول';
    $('up').textContent = s ? 'تسجيل' : 'إنشاء حساب';
  };
  const msg = e => ({
    'auth/email-already-in-use': 'الإيميل ده مسجل قبل كده',
    'auth/invalid-credential': 'الإيميل أو كلمة السر غلط',
    'auth/weak-password': 'كلمة السر ضعيفة (6 حروف على الأقل)',
    'auth/invalid-email': 'الإيميل مش مظبوط',
    'permission-denied': 'الـID أو رقم التليفون ده مستخدم قبل كده',
  }[e.code] || e.message);

  const enter = async isNew => {
    const email = $('email').value.trim(), pass = $('pass').value;
    $('err').textContent = '';
    try {
      if (!isNew) return await auth.signInWithEmailAndPassword(email, pass);
      const name = $('name').value.trim(), handle = $('handle').value.trim().toLowerCase().replace(/^@/, ''), phone = normPhone($('phone').value);
      if (!name) return $('err').textContent = 'اكتب اسمك';
      if (!HANDLE.test(handle)) return $('err').textContent = 'الـID لازم 3-20 حرف: إنجليزي صغير/أرقام/_ ويبدأ بحرف';
      if (!/^\d{8,15}$/.test(phone)) return $('err').textContent = 'رقم التليفون مش مظبوط';
      registering = true;
      const { user } = await auth.createUserWithEmailAndPassword(email, pass);
      try {
        await user.updateProfile({ displayName: name });
        const b = db.batch(), info = { uid: user.uid, name };
        b.set(db.doc('users/' + user.uid), { name, handle, phone, email: user.email, createdAt: now() });
        b.set(db.doc('handles/' + handle), info);
        b.set(db.doc('phones/' + phone), info);
        await b.commit();               // لو الـID أو الرقم مأخوذ: الكل بيفشل مع بعض
      } catch (e) { await user.delete().catch(() => {}); throw e; }   // نلغي الحساب الناقص
      registering = false;
      await auth.signOut(); await auth.signInWithEmailAndPassword(email, pass);   // يرجّع onAuthStateChanged بحساب كامل
    } catch (e) { registering = false; $('err').textContent = msg(e); }
  };
  $('in').onclick = () => signup ? mode(false) : enter(false);
  $('up').onclick = () => signup ? enter(true) : mode(true);
  $('out').onclick = () => auth.signOut();
  $('myid').onclick = () => { if (prof) navigator.clipboard?.writeText(prof.handle).then(() => alert('اتنسخ الـID: ' + prof.handle)).catch(() => {}); };

  auth.onAuthStateChanged(async u => {
    me = u; prof = null; unList && unList(); close();
    if (!u) return show('login');
    if (registering) return;
    try { prof = (await db.doc('users/' + u.uid).get()).data(); } catch (e) { fail(e); }
    $('myid').textContent = prof ? '@' + prof.handle + ' · ' + '+' + prof.phone : '';
    show('home');
    sync({ action: 'register' });
    unList = db.collection('chats').where('members', 'array-contains', u.uid).onSnapshot(s => {
      $('list').replaceChildren(...s.docs.map(d => d.data()).sort((a, b) => ms(b.lastAt) - ms(a.lastAt)).map(c => {
        const other = c.members.find(m => m !== me.uid), li = document.createElement('li'), t = document.createElement('span');
        li.textContent = c.names[other]; t.textContent = c.last || 'ابدأ الكلام'; li.append(t);
        li.onclick = () => open(other, c.names[other]);
        return li;
      }));
      // علّم إن الرسايل وصلت للموبايل (صحين)
      s.docs.forEach(d => {
        const c = d.data();
        if (c.lastFrom && c.lastFrom !== me.uid && ms(c.lastAt) > ms((c.delivered || {})[me.uid]))
          d.ref.update({ ['delivered.' + me.uid]: now() });
      });
    }, fail);
  });

  $('add').onclick = async () => {
    const raw = prompt('اكتب رقم تليفون صاحبك أو الـID بتاعه');
    if (!raw || !raw.trim()) return;
    const { col, key } = parseQuery(raw);
    if (!key) return;
    const d = await db.doc(col + '/' + key).get().catch(e => { alert('الإدخال مش مظبوط'); });
    if (!d) return;
    if (!d.exists) return alert('مفيش حد بالبيانات دي في Weshapp');
    if (d.data().uid === me.uid) return alert('ده انت 🙂');
    open(d.data().uid, d.data().name);
  };

  async function open(other, name) {
    close();
    const members = [me.uid, other].sort(), ref = db.doc('chats/' + members.join('_'));
    try { await ref.set({ members, names: { [me.uid]: me.displayName || me.email, [other]: name } }, { merge: true }); }
    catch (e) { return fail(e); }
    cur = { ref, other }; $('peer').textContent = name; show('chat');
    unChat = ref.onSnapshot(d => {
      const c = d.data();
      peerRead = ms((c.read || {})[other]);
      cur.delivered = ms((c.delivered || {})[other]);
      draw();
    });
    unMsgs = ref.collection('messages').orderBy('at').limitToLast(100).onSnapshot({ includeMetadataChanges: true }, s => {
      docs = s.docs; draw();
      if (s.docChanges().some(x => x.type === 'added' && x.doc.data().from === other) && !document.hidden)
        ref.update({ ['read.' + me.uid]: now(), ['delivered.' + me.uid]: now() });
    }, fail);
  }

  function draw() {
    $('msgs').replaceChildren(...docs.map(d => {
      const m = d.data({ serverTimestamps: 'estimate' }), mine = m.from === me.uid;
      const b = document.createElement('div'), i = document.createElement('i');
      b.className = 'm' + (mine ? ' me' : ''); b.textContent = m.text;
      i.textContent = m.at.toDate().toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
      if (mine) {
        const t = ms(m.at), read = peerRead >= t;
        i.textContent += d.metadata.hasPendingWrites ? ' 🕓' : read || cur.delivered >= t ? ' ✓✓' : ' ✓';
        if (read) i.className = 'read';
      }
      b.append(i); return b;
    }));
    $('msgs').scrollTop = $('msgs').scrollHeight;
  }

  $('send').onclick = () => {
    const text = $('text').value.trim();
    if (!text || !cur) return;
    $('text').value = '';
    const batch = db.batch(), mref = cur.ref.collection('messages').doc(), chatId = cur.ref.id;
    batch.set(mref, { from: me.uid, text, at: now() });
    batch.update(cur.ref, { last: text.slice(0, 80), lastFrom: me.uid, lastAt: now() });
    batch.commit().then(() => sync({ action: 'msg', chatId, msgId: mref.id })).catch(fail);
  };

  function close() { unMsgs && unMsgs(); unChat && unChat(); cur = null; docs = []; peerRead = 0; $('msgs').replaceChildren(); }
  const back = () => { close(); show('home'); };
  $('back').onclick = back;
  const App = window.Capacitor?.Plugins?.App;
  App && App.addListener('backButton', () => cur ? back() : App.exitApp());
}
