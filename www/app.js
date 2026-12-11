const $ = id => document.getElementById(id);
const show = id => ['login','home','chat'].forEach(s => $(s).hidden = s !== id);
setTimeout(() => $('intro').classList.add('gone'), 3200);

if (!FIREBASE_CONFIG.apiKey) { show('login'); $('err').textContent = 'حط بيانات Firebase في config.js'; }
else start();

function start() {
  firebase.initializeApp(FIREBASE_CONFIG);
  const auth = firebase.auth(), db = firebase.firestore(), now = () => firebase.firestore.FieldValue.serverTimestamp();
  db.enablePersistence().catch(() => {});
  let me, cur, unList, unMsgs, unChat, peerRead = 0, docs = [];
  const fail = e => alert('حصلت مشكلة: ' + e.message);
  const ms = t => t ? t.toMillis() : 0;

  const enter = async isNew => {
    const email = $('email').value.trim(), pass = $('pass').value, name = $('name').value.trim();
    $('err').textContent = '';
    try {
      if (!isNew) return await auth.signInWithEmailAndPassword(email, pass);
      if (!name) return $('err').textContent = 'اكتب اسمك الأول';
      const { user } = await auth.createUserWithEmailAndPassword(email, pass);
      await user.updateProfile({ displayName: name });
      await saveMe(user);
    } catch (e) { $('err').textContent = e.message; }
  };
  const saveMe = u => db.doc('emails/' + u.email).set({ uid: u.uid, name: u.displayName || u.email });
  $('in').onclick = () => enter(false);
  $('up').onclick = () => enter(true);
  $('out').onclick = () => auth.signOut();

  auth.onAuthStateChanged(u => {
    me = u; unList && unList(); close();
    if (!u) return show('login');
    if (u.displayName) saveMe(u).catch(fail);
    show('home');
    unList = db.collection('chats').where('members', 'array-contains', u.uid).onSnapshot(s => {
      $('list').replaceChildren(...s.docs.map(d => d.data()).sort((a, b) => ms(b.lastAt) - ms(a.lastAt)).map((c, i) => {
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
    const email = (prompt('اكتب إيميل صاحبك') || '').trim().toLowerCase();
    if (!email || email === me.email) return;
    const d = await db.doc('emails/' + email).get().catch(fail);
    if (d && d.exists) open(d.data().uid, d.data().name);
    else alert('الإيميل ده لسه معملش حساب');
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
    const batch = db.batch();
    batch.set(cur.ref.collection('messages').doc(), { from: me.uid, text, at: now() });
    batch.update(cur.ref, { last: text.slice(0, 80), lastFrom: me.uid, lastAt: now() });
    batch.commit().catch(fail);
  };

  function close() { unMsgs && unMsgs(); unChat && unChat(); cur = null; docs = []; peerRead = 0; $('msgs').replaceChildren(); }
  const back = () => { close(); show('home'); };
  $('back').onclick = back;
  const App = window.Capacitor?.Plugins?.App;
  App && App.addListener('backButton', () => cur ? back() : App.exitApp());
}
