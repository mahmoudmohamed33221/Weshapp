
// ===== المكالمات (صوت + فيديو) عن طريق WebRTC، والإشارات (signaling) على Firestore =====
// calls/{id}: caller, callee, callerName, kind, state(ringing|accepted|declined|busy|ended|missed), offer, answer, ts
// calls/{id}/ice/{auto}: from, c (ICE candidate JSON)
// الرنة جوه التطبيق (نغمة + اهتزاز + شاشة مكالمة واردة)، ولو التطبيق في الخلفية بيوصل إشعار FCM بقناة "calls".
(function (root) {
  'use strict';
  const Calls = root.Calls = {};
  let O = null, call = null, pc = null, ls = null, rstream = null, ui = null, actx = null, ring = null, tickT = null, wake = null;
  let unIn = null, unDoc = null, unIce = null, iceQ = [], remoteQ = [], iceReady = false, facing = 'user';
  const now = Date.now, esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICE = () => (root.ICE_SERVERS && root.ICE_SERVERS.length ? root.ICE_SERVERS : [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }]);
  const fmt = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), r = s % 60; return (typeof num === 'function' ? num(m) + ':' + (r < 10 ? '٠' : '') + num(r) : m + ':' + (r < 10 ? '0' : '') + r); };
  const ico = n => (typeof svg === 'function' ? svg(n) : '');
  // رسالة خطأ واضحة بدل "شوف النت" (غالباً المشكلة مش في النت)
  const callErr = e => { const c = (e && (e.code || e.name || e.message)) || ''; return c === 'permission-denied' ? 'Firebase رفض المكالمة: انشر Rules الجديدة (firestore.rules) من الـConsole' : c === 'app/timeout' || c === 'unavailable' ? 'السيرفر بطيء أو مفيش اتصال، جرب تاني' : 'مقدرتش أبدأ المكالمة (' + c + ')'; };
  const withTo = (p, t) => Promise.race([p, new Promise((_, no) => setTimeout(() => no({ code: 'app/timeout' }), t))]);

  Calls.active = () => !!call;
  Calls.init = o => { O = o; ensureUI(); listenIncoming(); loadIce(); };
  Calls.stop = () => { try { unIn && unIn(); } catch (e) {} unIn = null; if (call) cleanup(); };

  // خوادم TURN من السكربت (بيانات آمنة مش مكتوبة في التطبيق). لو فشل بنكمّل بالـSTUN اللي في config.js
  let iceCache = null, iceAt = 0;
  async function loadIce() {
    if (iceCache && now() - iceAt < 3000000) return iceCache;
    try { const r = O.getIce ? await withTo(O.getIce(), 7000) : null; if (r && r.length) { iceCache = r.concat(ICE()); iceAt = now(); } } catch (e) {}
    return iceCache;
  }

  // ---------- الواجهة ----------
  function ensureUI() {
    if (ui) return;
    const d = document.createElement('div'); d.id = 'wcall'; d.hidden = true; d.dataset.mode = '';
    d.innerHTML = '<video id="cv-r" autoplay playsinline muted></video><video id="cv-l" autoplay playsinline muted></video><audio id="cv-a" autoplay playsinline></audio>' +
      '<div class="ct"><div class="cav"></div><h2 class="cn"></h2><p class="cs"></p></div>' +
      '<div class="cb">' +
      '<button class="cbt in" data-a="dec" aria-label="رفض"><span class="ci red">' + ico('endcall') + '</span><small>رفض</small></button>' +
      '<button class="cbt live" data-a="mute" aria-label="كتم"><span class="ci">' + ico('mic') + '</span><small>كتم</small></button>' +
      '<button class="cbt live vid" data-a="cam" aria-label="الكاميرا"><span class="ci">' + ico('video') + '</span><small>الكاميرا</small></button>' +
      '<button class="cbt live vid" data-a="flip" aria-label="قلب الكاميرا"><span class="ci">' + ico('flip') + '</span><small>قلب</small></button>' +
      '<button class="cbt out live" data-a="end" aria-label="إنهاء"><span class="ci red">' + ico('endcall') + '</span><small>إنهاء</small></button>' +
      '<button class="cbt in" data-a="acc" aria-label="رد"><span class="ci green">' + ico('call') + '</span><small>رد</small></button>' +
      '</div>';
    document.body.appendChild(d);
    ui = { root: d, rv: d.querySelector('#cv-r'), lv: d.querySelector('#cv-l'), au: d.querySelector('#cv-a'), cav: d.querySelector('.cav'), cn: d.querySelector('.cn'), cs: d.querySelector('.cs') };
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b || !call) return; const a = b.dataset.a;
      if (a === 'acc') accept(); else if (a === 'dec') end('declined'); else if (a === 'end') end('ended');
      else if (a === 'mute') toggleMute(b); else if (a === 'cam') toggleCam(b); else if (a === 'flip') flipCam();
    });
  }
  function show(mode) {
    ui.root.hidden = false; ui.root.dataset.mode = mode; ui.root.classList.toggle('video', call && call.kind === 'video');
    ui.cn.textContent = call.name || ''; ui.cav.replaceChildren();
    if (typeof avatar === 'function') ui.cav.append(avatar(call.name || '?', 'xl', call.peer || ''));
    ui.root.querySelectorAll('.cbt.vid').forEach(b => b.hidden = call.kind !== 'video');
    ui.root.querySelectorAll('[data-a="mute"] .ci').forEach(c => c.innerHTML = ico('mic'));
    ui.root.querySelectorAll('[data-a="cam"] .ci').forEach(c => c.innerHTML = ico('video'));
    ui.root.querySelectorAll('.cbt').forEach(b => b.classList.remove('off'));
  }
  const status = t => { if (ui) ui.cs.textContent = t; };

  // ---------- النغمات (توليد بالـWebAudio — مفيش ملفات) ----------
  function tones(kind) {
    stopTones();
    try {
      const AC = root.AudioContext || root.webkitAudioContext; actx = actx || new AC(); if (actx.state === 'suspended') actx.resume();
      const beep = (f, t0, d, v) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + .03); g.gain.exponentialRampToValueAtTime(.0001, t0 + d); o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + d + .05); };
      const cycle = () => {
        const t = actx.currentTime + .02;
        if (kind === 'in') { [0, .45].forEach(k => { beep(880, t + k, .32, .3); beep(1175, t + k + .05, .27, .22); }); try { navigator.vibrate && navigator.vibrate([420, 130, 420]); } catch (e) {} }
        else { beep(425, t, 1.0, .18); }
      };
      cycle(); ring = setInterval(cycle, kind === 'in' ? 2200 : 3200);
    } catch (e) {}
  }
  function stopTones() { if (ring) { clearInterval(ring); ring = null; } try { navigator.vibrate && navigator.vibrate(0); } catch (e) {} }

  // ---------- وسائط + اتصال ----------
  async function prepareMedia(kind) {
    try {
      ls = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: kind === 'video' ? { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } } : false,
      });
      if (kind === 'video') { ui.lv.srcObject = ls; ui.lv.play && ui.lv.play().catch(() => {}); }
      return true;
    } catch (e) {
      O.toast(e && e.name === 'NotAllowedError' ? 'اسمح بالميكروفون' + (kind === 'video' ? ' والكاميرا' : '') + ' من إعدادات الموبايل'
        : e && e.name === 'NotReadableError' ? 'الميكروفون مشغول بتطبيق تاني (لو بتجرّب بحسابين على نفس التليفون المكالمة مش هتنفع، جرّب من تليفونين)'
        : 'مقدرتش أفتح الميكروفون/الكاميرا');
      return false;
    }
  }
  function makePC() {
    pc = new RTCPeerConnection({ iceServers: iceCache || ICE(), bundlePolicy: 'max-bundle', iceCandidatePoolSize: 4 });
    ls.getTracks().forEach(t => pc.addTrack(t, ls));
    rstream = new MediaStream();
    pc.ontrack = e => {
      (e.streams && e.streams[0] ? e.streams[0].getTracks() : [e.track]).forEach(t => { if (!rstream.getTracks().includes(t)) rstream.addTrack(t); });
      ui.au.srcObject = rstream; ui.au.play && ui.au.play().catch(() => {});
      if (call.kind === 'video') { ui.rv.srcObject = rstream; ui.rv.play && ui.rv.play().catch(() => {}); }
    };
    pc.onicecandidate = e => { if (e.candidate) { const c = JSON.stringify(e.candidate); iceReady ? pushIce(c) : iceQ.push(c); } };
    let dc = 0;
    pc.onconnectionstatechange = () => {
      if (!pc || !call) return; const s = pc.connectionState;
      if (s === 'connected') { clearTimeout(dc); if (!call.connectedAt) { call.connectedAt = now(); stopTones(); startTimer(); wakeOn(); } else startTimer(); }
      else if (s === 'disconnected') { status('الاتصال ضعيف… جاري إعادة المحاولة'); clearTimeout(dc); dc = setTimeout(() => { if (pc && pc.connectionState !== 'connected') end('ended', 'الاتصال انقطع'); }, 12000); }
      else if (s === 'failed') {
        const turn = (iceCache || ICE()).some(x => [].concat(x.urls || []).some(u => /^turns?:/.test(u)));
        end('ended', turn ? 'فشل الاتصال (جرب شبكة تانية)' : 'فشل الاتصال: لازم خادم TURN (شوف config.js)');
      }
    };
  }
  const pushIce = c => { if (call) call.ref.collection('ice').add({ from: O.me().uid, c }).catch(() => {}); };
  function flushIce() { iceReady = true; iceQ.splice(0).forEach(pushIce); }
  function listenIce() {
    unIce = call.ref.collection('ice').onSnapshot(s => s.docChanges().forEach(ch => {
      if (ch.type !== 'added') return; const d = ch.doc.data(); if (d.from === O.me().uid) return;
      let c; try { c = JSON.parse(d.c); } catch (e) { return; }
      if (pc && pc.remoteDescription) pc.addIceCandidate(c).catch(() => {}); else remoteQ.push(c);
    }));
  }
  const flushRemote = () => remoteQ.splice(0).forEach(c => pc.addIceCandidate(c).catch(() => {}));
  function startTimer() {
    clearInterval(tickT); const t0 = call.connectedAt || now();
    const f = () => status(fmt((now() - t0) / 1000)); f(); tickT = setInterval(f, 1000);
  }
  function wakeOn() { try { if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(w => { wake = w; }).catch(() => {}); } catch (e) {} }

  // ---------- مكالمة صادرة ----------
  Calls.start = async (peer, name, kind) => {
    if (call) return O.toast('إنت في مكالمة دلوقتي');
    if (!root.RTCPeerConnection || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return O.toast('المكالمات مش مدعومة على جهازك');
    ensureUI();
    const me = O.me(), ref = O.db.collection('calls').doc();
    call = { role: 'out', id: ref.id, ref, peer, name, kind, accepted: false };
    iceQ = []; remoteQ = []; iceReady = false; facing = 'user';
    show('out'); status('جاري الاتصال…');
    if (!(await prepareMedia(kind))) return cleanup();
    try {
      await loadIce(); makePC(); tones('out');
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      await withTo(ref.set({ caller: me.uid, callee: peer, callerName: me.name, calleeName: name, kind, state: 'ringing', offer: { type: offer.type, sdp: offer.sdp }, ts: now(), createdAt: firebase.firestore.FieldValue.serverTimestamp() }), 15000);
    } catch (e) { O.toast(callErr(e)); return cleanup(); }
    flushIce(); listenIce();
    O.notify({ action: 'call', callId: ref.id, event: 'ring' });
    unDoc = ref.onSnapshot(onDoc);
    call.timer = setTimeout(() => { if (call && !call.accepted) { status('مفيش رد'); end('missed'); } }, 45000);
    // بنسيب الحالة "جاري الاتصال…" لحد ما جهاز المستقبل فعلاً يستلم المكالمة ويبدأ يرن (ringAt)؛
    // لو هو قافل نت أو التطبيق مقفول خالص، هتفضل "جاري الاتصال…" مش "جاري الرنين…" لحد ما يرجع يفتح نت.
  };
  async function onDoc(snap) {
    if (!call || !snap.exists) return; const d = snap.data();
    if (call.role === 'out' && d.answer && pc && pc.signalingState === 'have-local-offer') {
      try { await pc.setRemoteDescription(d.answer); flushRemote(); } catch (e) {}
    }
    if (call.role === 'out' && d.ringAt && !call.ringAcked && !call.accepted) { call.ringAcked = true; status('جاري الرنين…'); }
    if (d.state === 'accepted' && !call.accepted) { call.accepted = true; clearTimeout(call.timer); show('live'); status('جاري التوصيل…'); if (call.role === 'out') stopTones(); }
    if (['declined', 'busy', 'ended', 'missed'].includes(d.state)) finalize(d.state, true);
  }

  // ---------- مكالمة واردة ----------
  function listenIncoming() {
    try { unIn && unIn(); } catch (e) {} unIn = null;
    const uid = O.me().uid;
    unIn = O.db.collection('calls').where('callee', '==', uid).where('state', '==', 'ringing').onSnapshot(s => s.docChanges().forEach(ch => {
      if (ch.type === 'added') incoming(ch.doc);
      else if (ch.type === 'removed' && call && call.role === 'in' && call.id === ch.doc.id && !call.accepted) finalize('missed', true);
    }), () => {});
  }
  function incoming(doc) {
    const d = doc.data();
    if (now() - (d.ts || 0) > 55000) return;                      // مكالمة قديمة
    if (call) { doc.ref.update({ state: 'busy' }).catch(() => {}); return; }
    ensureUI();
    call = { role: 'in', id: doc.id, ref: doc.ref, peer: d.caller, name: d.callerName || 'Weshapp', kind: d.kind, offer: d.offer, accepted: false };
    iceQ = []; remoteQ = []; iceReady = false; facing = 'user';
    show('in'); status(d.kind === 'video' ? 'مكالمة فيديو واردة…' : 'مكالمة صوتية واردة…');
    tones('in');
    doc.ref.update({ ringAt: now() }).catch(() => {});   // تأكيد لصاحب المكالمة إن التليفون فعلاً بيرن دلوقتي عندي
    call.timer = setTimeout(() => { if (call && !call.accepted) finalize('missed', true); }, 45000);
    unDoc = doc.ref.onSnapshot(onDoc);
    try { if (O.onIncoming) O.onIncoming(); } catch (e) {}
  }
  async function accept() {
    if (!call || call.accepted) return;
    call.accepted = true; clearTimeout(call.timer); stopTones(); show('live'); status('جاري التوصيل…');
    if (!(await prepareMedia(call.kind))) { call.accepted = false; return end('declined'); }
    try {
      await loadIce(); makePC(); listenIce(); iceReady = true;
      await pc.setRemoteDescription(call.offer); flushRemote();
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
      await withTo(call.ref.update({ answer: { type: ans.type, sdp: ans.sdp }, state: 'accepted', startedAt: now() }), 15000);
      flushIce();
    } catch (e) { O.toast(callErr(e).replace('مقدرتش أبدأ', 'فشل الرد على')); end('ended'); }
  }

  // ---------- إنهاء ----------
  function end(state, msg) {
    if (!call) return;
    const c = call; try { c.ref.update({ state, endedAt: now() }); } catch (e) {}
    finalize(state, false, msg);
  }
  function finalize(state, remote, msg) {
    if (!call) return; const c = call, secs = c.connectedAt ? Math.round((now() - c.connectedAt) / 1000) : 0;
    cleanup();
    if (msg) O.toast(msg);
    else if (state === 'declined' && c.role === 'out') O.toast('تم رفض المكالمة');
    else if (state === 'busy' && c.role === 'out') O.toast('الطرف التاني في مكالمة تانية');
    else if (state === 'missed' && c.role === 'in') O.toast('مكالمة فائتة من ' + (c.name || ''));
    if (c.role === 'out') {
      const cs = c.connectedAt ? 'ended' : state === 'declined' ? 'declined' : state === 'busy' ? 'busy' : 'missed';
      try { O.logCall({ peer: c.peer, kind: c.kind, state: cs, dur: secs }); } catch (e) {}
      if (cs === 'missed') O.notify({ action: 'call', callId: c.id, event: 'missed' });
    }
  }
  function cleanup() {
    const c = call; call = null; stopTones(); try { O.clearNotifs && O.clearNotifs(); } catch (e) {} clearInterval(tickT); tickT = null;
    if (c && c.timer) clearTimeout(c.timer);
    try { unDoc && unDoc(); } catch (e) {} try { unIce && unIce(); } catch (e) {} unDoc = unIce = null;
    try { pc && pc.close(); } catch (e) {} pc = null;
    try { ls && ls.getTracks().forEach(t => t.stop()); } catch (e) {} ls = null; rstream = null;
    try { wake && wake.release(); } catch (e) {} wake = null;
    if (ui) { ui.root.hidden = true; ui.root.dataset.mode = ''; ui.rv.srcObject = null; ui.lv.srcObject = null; ui.au.srcObject = null; }
  }

  // ---------- أزرار التحكم ----------
  function toggleMute(b) { if (!ls) return; const t = ls.getAudioTracks()[0]; if (!t) return; t.enabled = !t.enabled; b.classList.toggle('off', !t.enabled); b.querySelector('.ci').innerHTML = ico(t.enabled ? 'mic' : 'micoff'); }
  function toggleCam(b) { if (!ls) return; const t = ls.getVideoTracks()[0]; if (!t) return; t.enabled = !t.enabled; b.classList.toggle('off', !t.enabled); b.querySelector('.ci').innerHTML = ico(t.enabled ? 'video' : 'videooff'); }
  async function flipCam() {
    if (!ls || !pc) return; const old = ls.getVideoTracks()[0]; if (!old) return;
    try {
      facing = facing === 'user' ? 'environment' : 'user'; old.stop();
      const ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } } }), nt = ns.getVideoTracks()[0];
      const snd = pc.getSenders().find(s => s.track && s.track.kind === 'video'); if (snd) await snd.replaceTrack(nt);
      ls.removeTrack(old); ls.addTrack(nt); ui.lv.srcObject = ls;
    } catch (e) { O.toast('مقدرتش أقلب الكاميرا'); }
  }
})(window);
