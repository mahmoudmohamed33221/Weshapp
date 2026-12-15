/**
 * Weshapp — Google Apps Script (مربوط بالشيت)
 * الوظيفة: لما مستخدم يسجل في التطبيق، السكربت بيعمل له ورقة (Tab) باسم الـID بتاعه
 * وبيسجل فيها بياناته ورسايله (مرسلة/مستلمة). وفي ورقة "_Users" فهرس بكل المستخدمين.
 *
 * الأمان: التطبيق بيبعت Firebase ID Token، والسكربت بيقرا بيه من Firestore بصلاحيات المستخدم نفسه،
 * فمفيش حد يقدر يزوّر بيانات مستخدم تاني، ومفيش أسرار في التطبيق.
 */
const CFG = {
  PROJECT_ID: 'weshapp-1aa2f',
  INDEX_SHEET: '_Users',
};
/* أعمدة ورقة المستخدمين: السكربت بيدور على العمود بـ"اسمه" في الصف الأول مش بترتيبه.
 * تقدر تحرّك الأعمدة أو تضيف أعمدة تانية براحتك. لو عمود من دول ناقص بيتضاف في آخر الصف تلقائي. */
const USER_COLS = [
  ['uid', ['UID']],
  ['handle', ['ID']],
  ['name', ['الاسم', 'Name']],
  ['email', ['الإيميل', 'Email']],
  ['phone', ['التليفون', 'Phone']],
  ['created', ['تاريخ التسجيل']],
  ['seen', ['آخر ظهور']],
  ['tab', ['اسم الورقة']],
  ['pw', ['كلمة السر (Hash)', 'كلمة السر', 'Password']],
];
const DATE_FMT = 'yyyy-mm-dd hh:mm:ss';
const MSG_HEADERS = ['الوقت', 'النوع', 'ID الطرف التاني', 'اسم الطرف التاني', 'الرسالة', 'msgId'];
const MSG_FIRST_ROW = 7;

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Weshapp')
    .addItem('تجهيز الشيت', 'setup')
    .addSeparator()
    .addItem('📂 فتح ملف الرسالة المحددة (صورة/صوت/مستند)', 'openSelectedMedia')
    .addItem('🔑 تعيين كلمة سر مؤقتة لمستخدم', 'adminResetPassword')
    .addToUi();
}

/** شغّلها مرة واحدة: بتجهز ورقة الفهرس */
function setup() {
  userCols_(indexSheet_(SpreadsheetApp.getActiveSpreadsheet()));
}

function doGet() {
  return json_({ ok: true, app: 'Weshapp' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const body = JSON.parse(e.postData.contents);
    // تأكيد استلام جاي من خدمة الأندرويد (التطبيق مقفول): مفيش idToken، الأمان بالتوقيع (HMAC) اللي السيرفر نفسه حطّه في الإشعار
    if (body.action === 'ack') return json_(ackFromDevice_(body));
    const tok = String(body.idToken || '');
    if (!tok) throw new Error('no token');
    if (body.action === 'msg') {
      // الإشعار الأول (من غير قفل) عشان يوصل بسرعة، وبعدين تسجيل الرسالة في الشيت
      let pushed = 0;
      try { pushed = sendPush_(tok, String(body.chatId), String(body.msgId)); } catch (pe) { console.error('push: ' + pe); }
      lock.waitLock(20000); locked = true;
      const res = logMessage_(tok, String(body.chatId), String(body.msgId));
      res.pushed = pushed;
      return json_(res);
    }
    if (body.action === 'ice') {
      // خوادم TURN من Metered (المفتاح محفوظ في Script properties مش في التطبيق): METERED_APP و METERED_KEY
      uidFromToken_(tok);
      return json_({ ok: true, iceServers: iceServers_() });
    }
    if (body.action === 'call') {
      // إشعار مكالمة (بدون قفل عشان يوصل بسرعة)
      return json_({ ok: true, pushed: sendCallPush_(tok, String(body.callId), String(body.event || 'ring')) });
    }
    lock.waitLock(20000); locked = true;
    if (body.action === 'register') return json_(registerUser_(tok, body.pwHash));
    // رسالة اتعدّلت: نلوّن صف الرسالة في الشيت بلبني فاتح ونكتب "القديمة ← الجديدة"، والرسالة الأصلية تفضل موجودة في الشيت زي ما هي حتى بعد الحذف أو التعديل
    if (body.action === 'editmsg') return json_(editMessage_(tok, String(body.chatId), String(body.msgId), String(body.prev || '')));
    // رسالة اتمسحت للجميع: بنلوّن صفها بالبينك في الشيت بس، من غير ما نمسح أو نغيّر محتواها
    if (body.action === 'delmsg') return json_(deleteMessage_(tok, String(body.chatId), String(body.msgId)));
    throw new Error('unknown action');
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (x) {} }
  }
}

/* ---------- المستخدمين ---------- */

function registerUser_(tok, pwHash) {
  const uid = uidFromToken_(tok);
  const d = getDoc_('users/' + uid, tok);          // لو التوكن مش صح أو مش بتاعه هيفشل هنا
  if (!d || !d.handle) throw new Error('user doc missing');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const idx = indexSheet_(ss);
  const C = userCols_(idx);
  const width = Math.max(idx.getLastColumn(), 1);
  const now = new Date();
  const phone = d.phone ? '+' + d.phone : '';
  const hash = /^[0-9a-f]{64}$/.test(String(pwHash || '')) ? String(pwHash) : '';   // بصمة كلمة السر بس، مش الكلمة نفسها
  let row = findRow_(idx, C.uid, uid);
  let oldHandle = '', oldTab = '';
  if (!row) {
    row = Math.max(idx.getLastRow(), 1) + 1;
    const vals = [];
    for (let i = 0; i < width; i++) vals.push('');
    vals[C.uid - 1] = uid; vals[C.handle - 1] = d.handle; vals[C.name - 1] = d.name || '';
    vals[C.email - 1] = d.email || ''; vals[C.phone - 1] = phone; vals[C.created - 1] = now;
    vals[C.seen - 1] = now; vals[C.tab - 1] = d.handle; vals[C.pw - 1] = hash;
    idx.getRange(row, 1, 1, width).setNumberFormat('@');
    idx.getRange(row, C.created).setNumberFormat(DATE_FMT);
    idx.getRange(row, C.seen).setNumberFormat(DATE_FMT);
    idx.getRange(row, 1, 1, width).setValues([vals]);
  } else {
    const old = idx.getRange(row, 1, 1, width).getValues()[0];
    oldHandle = String(old[C.handle - 1] || '');
    oldTab = String(old[C.tab - 1] || oldHandle);
    idx.getRange(row, C.name).setValue(d.name || '');
    idx.getRange(row, C.email).setValue(d.email || '');
    idx.getRange(row, C.phone).setValue(phone);
    idx.getRange(row, C.seen).setNumberFormat(DATE_FMT).setValue(now);
    // أي مرة تيجي بصمة سليمة (64 حرف هكس) بنكتبها، حتى لو كان فيه قيمة قبل كده —
    // عشان لو أول مرة فشلت (نت بطيء وقت التسجيل مثلاً) تتصحح لوحدها أول ما المستخدم يسجّل دخول تاني
    if (hash) idx.getRange(row, C.pw).setValue(hash);
  }
  // لو المستخدم غيّر الـID: نغيّر اسم ورقته بدل ما نعمل ورقة جديدة
  if (oldHandle && oldHandle !== d.handle) {
    const oldSheet = ss.getSheetByName(oldTab);
    if (oldSheet && !ss.getSheetByName(d.handle)) oldSheet.setName(d.handle);
  }
  const tab = userTab_(ss, { handle: d.handle, name: d.name, email: d.email, phone: phone });
  idx.getRange(row, C.handle).setValue(d.handle);
  idx.getRange(row, C.tab).setValue(tab.getName());
  return { ok: true, tab: tab.getName() };
}

function userTab_(ss, u) {
  let sh = ss.getSheetByName(u.handle);
  if (!sh) {
    sh = ss.insertSheet(u.handle);
    sh.setRightToLeft(true);
    sh.setTabColor('#1fe6a0');
    sh.getRange(1, 1, 1, 1).setFontWeight('bold');
    sh.getRange(MSG_FIRST_ROW - 1, 1, 1, MSG_HEADERS.length).setValues([MSG_HEADERS]).setFontWeight('bold').setBackground('#10252a').setFontColor('#ffffff');
    sh.getRange(1, 1, 4, 1).setFontWeight('bold');
    sh.getRange(1, 2, 4, 1).setNumberFormat('@');
    sh.getRange(MSG_FIRST_ROW, 1, 1000, MSG_HEADERS.length).setNumberFormat('@');   // الرسايل نص حرفي (يمنع حقن الفورمولا)
    sh.getRange(MSG_FIRST_ROW, 1, 1000, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    sh.setFrozenRows(MSG_FIRST_ROW - 1);
    sh.setColumnWidth(5, 420);
  }
  sh.getRange(1, 1, 4, 2).setValues([
    ['ID', u.handle], ['الاسم', u.name || ''], ['الإيميل', u.email || ''], ['التليفون', u.phone || ''],
  ]);
  return sh;
}

/* ---------- الرسايل ---------- */

function msgLabel_(msg) {
  if (msg.deleted) return 'تم حذف هذه الرسالة';
  if (msg.kind === 'image') return '📷 ' + (msg.text || 'صورة');
  if (msg.kind === 'video') return '🎥 ' + (msg.text || 'فيديو');
  if (msg.kind === 'audio') return '🎤 رسالة صوتية';
  if (msg.kind === 'doc') return '📎 ' + (msg.text || 'مستند');
  if (msg.kind === 'loc') return '📍 موقع: ' + (msg.text || '');
  if (msg.kind === 'call') return '📞 مكالمة';
  return String(msg.text || '');
}

function logMessage_(tok, chatId, msgId) {
  const uid = uidFromToken_(tok);
  registerUser_(tok);                                        // نضمن إن ورقة المرسل موجودة
  const msg = getDoc_('chats/' + chatId + '/messages/' + msgId, tok);
  if (!msg || msg.from !== uid) throw new Error('not your message');
  const chat = getDoc_('chats/' + chatId, tok);
  const other = (chat.members || []).filter(function (m) { return m !== uid; })[0];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const idx = indexSheet_(ss);
  const me = userInfo_(idx, uid), peer = userInfo_(idx, other);
  const text = msgLabel_(msg).slice(0, 5000);
  const when = msg.at ? new Date(msg.at) : new Date();
  let written = 0;
  if (me) written += appendMsg_(ss, me.tab, [when, 'مُرسَلة', peer ? peer.handle : '?', peer ? peer.name : (chat.names || {})[other] || '', text, msgId]);
  if (peer) written += appendMsg_(ss, peer.tab, [when, 'مستلمة', me.handle, me.name, text, msgId]);
  return { ok: true, written: written };
}

/** رسالة اتعدّلت: بتفضل في الشيت كـ"القديمة ← الجديدة" بخلفية لبني فاتح (مش بتتمسح ولا تتستبدل). */
function editMessage_(tok, chatId, msgId, prev) {
  const uid = uidFromToken_(tok);
  const msg = getDoc_('chats/' + chatId + '/messages/' + msgId, tok);
  if (!msg || msg.from !== uid) throw new Error('not your message');
  const chat = getDoc_('chats/' + chatId, tok);
  const other = (chat.members || []).filter(function (m) { return m !== uid; })[0];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const idx = indexSheet_(ss);
  const me = userInfo_(idx, uid), peer = other ? userInfo_(idx, other) : null;
  const oldT = String(prev || msg.prevText || '').slice(0, 2000), newT = String(msg.text || '');
  // كل تعديل بينزل تحت اللي قبله (الأصلية فوق، وبعدها التعديل الأول، فالتاني…)
  const label = function (cur) {
    const parts = String(cur || oldT).split('\n\n');
    if (parts[parts.length - 1] === newT) return cur;          // نفس التعديل اتسجل قبل كده
    return (String(cur || oldT) + '\n\n' + newT).slice(0, 20000);
  };
  let n = 0;
  if (me) n += recolorRow_(ss, me.tab, msgId, label, '#e8e6ff');
  if (peer) n += recolorRow_(ss, peer.tab, msgId, label, '#e8e6ff');
  return { ok: true, updated: n };
}

/** رسالة اتمسحت للجميع: بتفضل في الشيت بنفس محتواها زي ما هي، وبس بتتلوّن بينك عشان تبين إنها اتمسحت من التطبيق. */
function deleteMessage_(tok, chatId, msgId) {
  const uid = uidFromToken_(tok);
  const msg = getDoc_('chats/' + chatId + '/messages/' + msgId, tok);
  if (!msg || msg.from !== uid) throw new Error('not your message');
  const chat = getDoc_('chats/' + chatId, tok);
  const other = (chat.members || []).filter(function (m) { return m !== uid; })[0];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const idx = indexSheet_(ss);
  const me = userInfo_(idx, uid), peer = other ? userInfo_(idx, other) : null;
  let n = 0;
  if (me) n += recolorRow_(ss, me.tab, msgId, null, '#ffd6d6');
  if (peer) n += recolorRow_(ss, peer.tab, msgId, null, '#ffd6d6');
  return { ok: true, updated: n };
}

/** بيلوّن صف رسالة بالـmsgId جوه ورقة مستخدم، واختياريًا بيغيّر نص خانة "الرسالة" (newLabel=null يسيبها زي ما هي). */
function recolorRow_(ss, tabName, msgId, newLabel, color) {
  const sh = ss.getSheetByName(tabName);
  if (!sh) return 0;
  const row = findRow_(sh, MSG_HEADERS.length, msgId, MSG_FIRST_ROW);
  if (!row) return 0;
  if (newLabel != null) { const c = sh.getRange(row, 5); c.setValue(typeof newLabel === 'function' ? newLabel(String(c.getValue())) : newLabel); }
  sh.getRange(row, 1, 1, MSG_HEADERS.length).setBackground(color);
  return 1;
}

function appendMsg_(ss, tabName, rowValues) {
  const sh = ss.getSheetByName(tabName);
  if (!sh) return 0;
  if (findRow_(sh, 6, rowValues[5], MSG_FIRST_ROW)) return 0;   // اتسجلت قبل كده
  const r = Math.max(sh.getLastRow() + 1, MSG_FIRST_ROW);
  sh.getRange(r, 1, 1, MSG_HEADERS.length).setValues([rowValues]);
  return 1;
}

/* ---------- الإشعارات (Firebase Cloud Messaging HTTP v1) ----------
 * إعداد مرة واحدة: Firebase Console > Project settings > Service accounts > Generate new private key
 * وبعدين Apps Script > Project Settings > Script properties > أضف خاصية اسمها FCM_SA وقيمتها محتوى ملف الـJSON كله.
 */
function saConfig_() {
  const raw = PropertiesService.getScriptProperties().getProperty('FCM_SA');
  if (!raw) return null;
  const sa = JSON.parse(raw);
  return sa.client_email && sa.private_key ? sa : null;
}

function b64u_(str) {
  return Utilities.base64EncodeWebSafe(str, Utilities.Charset.UTF_8).replace(/=+$/, '');
}

function accessToken_(sa) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('fcm_at2');
  if (hit) return hit;
  const t = Math.floor(Date.now() / 1000);
  const head = b64u_(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u_(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit',
    aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600,
  }));
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(head + '.' + claim, sa.private_key)).replace(/=+$/, '');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post', muteHttpExceptions: true,
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig },
  });
  const j = JSON.parse(r.getContentText());
  if (!j.access_token) throw new Error('oauth: ' + r.getContentText().slice(0, 200));
  cache.put('fcm_at2', j.access_token, 3000);
  return j.access_token;
}

/** بيبعت إشعار للطرف التاني. التحقق: الرسالة لازم تتقرا بتوكن المرسل نفسه وتكون بتاعته. */
function sendPush_(tok, chatId, msgId) {
  const uid = uidFromToken_(tok);
  const msg = getDoc_('chats/' + chatId + '/messages/' + msgId, tok);
  if (!msg || msg.from !== uid) throw new Error('not your message');
  const cache = CacheService.getScriptCache();
  if (cache.get('push_' + msgId)) return 0;                  // اتبعت قبل كده
  cache.put('push_' + msgId, '1', 600);
  const sa = saConfig_();
  if (!sa) throw new Error('FCM_SA missing');
  const chat = getDoc_('chats/' + chatId, tok);
  const other = (chat.members || []).filter(function (m) { return m !== uid; })[0];
  if (!other) return 0;
  if ((chat.blocked || {})[other]) return 0;                 // الطرف التاني حاظرك: مفيش إشعار ولا تأكيد وصول (صامت)
  const at = accessToken_(sa);
  const peer = getDoc_('users/' + other, at);                // بصلاحية السيرفر عشان نقرا توكنات الطرف التاني
  const tokens = (peer && peer.fcmTokens) || [];
  const title = (chat.names || {})[uid] || 'Weshapp';
  const body = msgLabel_(msg).slice(0, 120);
  let sent = 0;
  tokens.forEach(function (t) {
    const r = UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + CFG.PROJECT_ID + '/messages:send', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + at },
      payload: JSON.stringify({ message: {
        token: t,
        notification: { title: title, body: body },
        data: { type: 'msg', peer: uid, name: title, chatId: chatId },
        android: { priority: 'HIGH', notification: { channel_id: 'messages', sound: 'default' } },
      } }),
    });
    const code = r.getResponseCode();
    if (code === 200) {
      sent++;
      // رسالة صامتة للجهاز: لما توصله (حتى والتطبيق مقفول) خدمة الأندرويد بتبلّغنا "وصلت" فنكتب delivered في الشات
      try {
        UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + CFG.PROJECT_ID + '/messages:send', {
          method: 'post', contentType: 'application/json', muteHttpExceptions: true,
          headers: { Authorization: 'Bearer ' + at },
          payload: JSON.stringify({ message: {
            token: t,
            data: { type: 'ack', ak: 'msg', aa: chatId, ab: msgId, au: other, as: ackSig_('msg', chatId, msgId, other), aurl: ackUrl_() },
            android: { priority: 'HIGH', ttl: '120s' },
          } }),
        });
      } catch (ae) { console.error('ack push: ' + ae); }
    }
    else if (code === 404 || /UNREGISTERED/.test(r.getContentText())) removeToken_(at, other, t);   // توكن ميت
    else console.error('fcm ' + code + ' ' + r.getContentText().slice(0, 200));
  });
  return sent;
}

function iceServers_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('ice_v1');
  if (hit) return JSON.parse(hit);
  const p = PropertiesService.getScriptProperties(), app = p.getProperty('METERED_APP'), key = p.getProperty('METERED_KEY');
  if (!app || !key) return [];
  const r = UrlFetchApp.fetch('https://' + app + '.metered.live/api/v1/turn/credentials?apiKey=' + encodeURIComponent(key), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return [];
  const list = JSON.parse(r.getContentText());
  cache.put('ice_v1', JSON.stringify(list), 3000);
  return list;
}

/** إشعار مكالمة واردة (event=ring) أو فائتة (event=missed). لازم يكون المتصل هو صاحب التوكن. */
function sendCallPush_(tok, callId, event) {
  const uid = uidFromToken_(tok);
  const call = getDoc_('calls/' + callId, tok);               // القواعد بتسمح للطرفين بس
  if (!call || call.caller !== uid) throw new Error('not your call');
  const cache = CacheService.getScriptCache(), ck = 'call_' + callId + '_' + event;
  if (cache.get(ck)) return 0;
  cache.put(ck, '1', 300);
  const sa = saConfig_();
  if (!sa) throw new Error('FCM_SA missing');
  const at = accessToken_(sa);
  const peer = getDoc_('users/' + call.callee, at);
  const tokens = (peer && peer.fcmTokens) || [];
  const ring = event !== 'missed', video = call.kind === 'video';
  const title = ring ? (call.callerName || 'Weshapp') : 'مكالمة فائتة';
  const body = ring ? (video ? '📹 مكالمة فيديو واردة' : '📞 مكالمة صوتية واردة') : ('من ' + (call.callerName || ''));
  let sent = 0;
  function post(payload, t) {
    return UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + CFG.PROJECT_ID + '/messages:send', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + at }, payload: JSON.stringify({ message: Object.assign({ token: t }, payload) }),
    });
  }
  tokens.forEach(function (t) {
    let r;
    if (ring) {
      // رسالة data فقط: خدمة الأندرويد (WsMessagingService) بتعرض شاشة مكالمة كاملة + رنين متكرر حتى لو التطبيق مقفول
      r = post({ data: { type: 'call', ring: '1', callId: callId, peer: uid, name: call.callerName || 'Weshapp', kind: String(call.kind || 'audio'), t: title, b: body,
          ak: 'call', aa: callId, ab: '', au: call.callee, as: ackSig_('call', callId, '', call.callee), aurl: ackUrl_() },
        android: { priority: 'HIGH', ttl: '30s' } }, t);
    } else {
      post({ data: { type: 'callend', callId: callId }, android: { priority: 'HIGH', ttl: '60s' } }, t);       // يوقف الرنين
      r = post({ notification: { title: title, body: body }, data: { type: 'msg', peer: uid, name: call.callerName || '' },
        android: { priority: 'HIGH', notification: { channel_id: 'messages', sound: 'default' } } }, t);
    }
    const code = r.getResponseCode();
    if (code === 200) sent++;
    else if (code === 404 || /UNREGISTERED/.test(r.getContentText())) removeToken_(at, call.callee, t);
    else console.error('fcm call ' + code + ' ' + r.getContentText().slice(0, 200));
  });
  return sent;
}

/* ---------- تأكيد الاستلام من الجهاز (علامتين صح رصاصي حتى والتطبيق مقفول + "جاري الرنين") ----------
 * الإشعار بيحمل توقيع HMAC مربوط بـ(النوع، الشات/المكالمة، الرسالة، المستلم). الجهاز بيرجّعه للسكربت،
 * والسكربت بيتأكد من التوقيع وبيكتب delivered (أو ringAt للمكالمة) بصلاحية السيرفر.
 * السر بيتولّد لوحده وبيتحفظ في Script properties باسم ACK_SECRET. */
function ackSecret_() {
  const p = PropertiesService.getScriptProperties();
  let s = p.getProperty('ACK_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('ACK_SECRET', s); }
  return s;
}

function ackSig_(kind, a, b, uid) {
  const raw = Utilities.computeHmacSha256Signature([kind, a, b, uid].join('|'), ackSecret_());
  return Utilities.base64EncodeWebSafe(raw).replace(/=+$/, '');
}

function ackUrl_() {
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function ackFromDevice_(b) {
  const kind = String(b.kind || ''), a = String(b.a || ''), bb = String(b.b || ''), uid = String(b.uid || '');
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid) || !/^[A-Za-z0-9_-]{4,200}$/.test(a) || !/^[A-Za-z0-9_-]{0,200}$/.test(bb)) throw new Error('bad ack');
  if (String(b.sig || '') !== ackSig_(kind, a, bb, uid)) throw new Error('bad sig');
  const sa = saConfig_();
  if (!sa) throw new Error('FCM_SA missing');
  const at = accessToken_(sa);
  const base = 'projects/' + CFG.PROJECT_ID + '/databases/(default)/documents';
  let write;
  if (kind === 'msg') {
    // delivered.<uid> = وقت السيرفر الآن (المرسل بيقارنه بوقت كل رسالة)
    write = { update: { name: base + '/chats/' + a }, updateMask: { fieldPaths: [] },
      updateTransforms: [{ fieldPath: 'delivered.`' + uid + '`', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: true } };
  } else if (kind === 'call') {
    write = { update: { name: base + '/calls/' + a, fields: { ringAt: { integerValue: String(Date.now()) } } },
      updateMask: { fieldPaths: ['ringAt'] }, currentDocument: { exists: true } };
  } else throw new Error('bad kind');
  const r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/' + base + ':commit', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + at }, payload: JSON.stringify({ writes: [write] }),
  });
  const code = r.getResponseCode();
  if (code !== 200) console.error('ack ' + code + ' ' + r.getContentText().slice(0, 200));
  return { ok: code === 200 };
}

function removeToken_(at, uid, token) {
  const base = 'projects/' + CFG.PROJECT_ID + '/databases/(default)/documents';
  UrlFetchApp.fetch('https://firestore.googleapis.com/v1/' + base + ':commit', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + at },
    payload: JSON.stringify({ writes: [{ transform: { document: base + '/users/' + uid,
      fieldTransforms: [{ fieldPath: 'fcmTokens', removeAllFromArray: { values: [{ stringValue: token }] } }] } }] }),
  });
}

/** اختبار من المحرر: شغّلها بعد ما تضيف FCM_SA عشان تتأكد إن التوكن بيتعمل */
function testPushSetup() {
  const sa = saConfig_();
  if (!sa) throw new Error('ضيف FCM_SA في Script properties الأول');
  Logger.log('OK, access token length = ' + accessToken_(sa).length);
}

/* ---------- أدوات ---------- */

function indexSheet_(ss) {
  let sh = ss.getSheetByName(CFG.INDEX_SHEET);
  if (sh) return sh;
  const sheets = ss.getSheets();
  const first = sheets[0];
  if (sheets.length === 1 && first.getLastRow() === 0) { sh = first; sh.setName(CFG.INDEX_SHEET); }  // الورقة الفاضية الأولى
  else sh = ss.insertSheet(CFG.INDEX_SHEET, 0);
  sh.setRightToLeft(true);
  sh.setFrozenRows(1);
  userCols_(sh);                                              // بيكتب العناوين
  return sh;
}

function normH_(s) {
  return String(s || '').trim().toLowerCase()
    .replace(/[\u200b-\u200f\u00a0\ufeff]/g, '')     // مسافات/محارف مخفية (NBSP، RTL mark...)
    .replace(/[\s_\-()]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
}

/** بيرجّع {الحقل: رقم العمود} من صف العناوين. أي عمود ناقص بيتضاف في آخر الصف. */
function userCols_(sh) {
  const names = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(normH_);
  const map = {};
  USER_COLS.forEach(function (c) {
    let col = 0;
    c[1].forEach(function (n) { if (!col) { const i = names.indexOf(normH_(n)); if (i >= 0) col = i + 1; } });
    if (!col) {
      let last = names.length;
      while (last > 0 && !names[last - 1]) last--;
      col = last + 1;
      names[col - 1] = normH_(c[1][0]);
      if (col > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), col - sh.getMaxColumns());
      sh.getRange(1, col).setValue(c[1][0]).setFontWeight('bold').setBackground('#10252a').setFontColor('#ffffff');
    }
    map[c[0]] = col;
  });
  return map;
}

function userInfo_(idx, uid) {
  const C = userCols_(idx);
  const r = findRow_(idx, C.uid, uid);
  if (!r) return null;
  const v = idx.getRange(r, 1, 1, Math.max(idx.getLastColumn(), 1)).getValues()[0];
  return { uid: v[C.uid - 1], handle: v[C.handle - 1], name: v[C.name - 1], tab: v[C.tab - 1] || v[C.handle - 1] };
}

function findRow_(sh, col, val, firstRow) {
  const start = firstRow || 2, last = sh.getLastRow();
  if (last < start) return 0;
  const vals = sh.getRange(start, col, last - start + 1, 1).getValues();
  for (let i = 0; i < vals.length; i++) if (String(vals[i][0]) === String(val)) return start + i;
  return 0;
}

function uidFromToken_(tok) {
  const p = tok.split('.')[1];
  if (!p) throw new Error('bad token');
  const b64 = p.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((p.length + 3) % 4);
  const payload = JSON.parse(Utilities.newBlob(Utilities.base64Decode(b64)).getDataAsString());
  const uid = payload.user_id || payload.sub;
  if (!uid) throw new Error('bad token');
  return uid;       // مش بنثق فيه لوحده: أي قراءة من Firestore بعده بتتحقق من التوكن فعلياً
}

function getDoc_(path, tok) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + CFG.PROJECT_ID + '/databases/(default)/documents/' + path;
  const r = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('firestore ' + r.getResponseCode() + ' ' + r.getContentText().replace(/\s+/g, ' ').slice(0, 140));
  return fields_(JSON.parse(r.getContentText()).fields || {});
}

function fields_(f) {
  const o = {};
  Object.keys(f).forEach(function (k) { o[k] = val_(f[k]); });
  return o;
}
function val_(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('mapValue' in v) return fields_(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val_);
  return null;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}


/* =====================================================================
 *  أدوات المدير (من قايمة Weshapp في الشيت) — بتشتغل على طلبك بس
 * ===================================================================== */

function hex_(bytes) { return bytes.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join(''); }

/** ID/تليفون → صف المستخدم في الفهرس */
function findUser_(idx, q) {
  const C = userCols_(idx), s = String(q || '').trim().replace(/^@/, '');
  const digits = s.replace(/\D/g, '');
  const last = idx.getLastRow();
  if (last < 2 || !s) return null;
  const w = Math.max(idx.getLastColumn(), 1), rows = idx.getRange(2, 1, last - 1, w).getValues();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], ph = String(r[C.phone - 1] || '').replace(/\D/g, '');
    if (String(r[C.handle - 1]).toLowerCase() === s.toLowerCase() || (digits.length >= 8 && ph && (ph === digits || ph.slice(-10) === digits.slice(-10)))) {
      return { row: i + 2, C: C, uid: String(r[C.uid - 1]), handle: String(r[C.handle - 1]), name: String(r[C.name - 1]), tab: String(r[C.tab - 1] || r[C.handle - 1]) };
    }
  }
  return null;
}

/** كلمة سر مؤقتة: بتتعمل جديدة (مش بنعرف القديمة)، بتظهر لك مرة واحدة بس ومبتتخزنش في الشيت */
function adminResetPassword() {
  const ui = SpreadsheetApp.getUi();
  const ans = ui.prompt('تعيين كلمة سر مؤقتة', 'اكتب ID المستخدم أو رقم تليفونه:', ui.ButtonSet.OK_CANCEL);
  if (ans.getSelectedButton() !== ui.Button.OK) return;
  const idx = indexSheet_(SpreadsheetApp.getActiveSpreadsheet()), u = findUser_(idx, ans.getResponseText());
  if (!u) return ui.alert('مفيش مستخدم بالبيانات دي.');
  if (ui.alert('تأكيد', 'هتتغيّر كلمة سر "' + u.name + '" (@' + u.handle + '). اللي معاه كلمة السر القديمة مش هينفع يدخل بيها. نكمّل؟', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  const sa = saConfig_();
  if (!sa) return ui.alert('ضيف FCM_SA في Script properties الأول.');
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let pw = ''; for (let i = 0; i < 8; i++) pw += chars.charAt(Math.floor(Math.random() * chars.length));
  const r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/projects/' + CFG.PROJECT_ID + '/accounts:update', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + accessToken_(sa) }, payload: JSON.stringify({ localId: u.uid, password: pw }),
  });
  if (r.getResponseCode() !== 200) return ui.alert('فشل: ' + r.getContentText().slice(0, 300) + '\n\n(تأكد إن حساب الخدمة عنده صلاحية Firebase Authentication Admin)');
  // علامة: التطبيق يسأل المستخدم يغيّر الباسورد أول ما يدخل
  const fr = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + CFG.PROJECT_ID + '/databases/(default)/documents/users/' + u.uid + '?updateMask.fieldPaths=mustChangePw', {
    method: 'patch', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + accessToken_(sa) }, payload: JSON.stringify({ fields: { mustChangePw: { booleanValue: true } } }),
  });
  const flagNote = fr.getResponseCode() === 200 ? '' : '\n\n⚠️ تعذّر وضع علامة "غيّر كلمة السر" (' + fr.getResponseCode() + '): ' + fr.getContentText().slice(0, 150);
  // البصمة في الشيت تتحدّث عشان تفضل مطابقة (نفس صيغة التطبيق: SHA-256 لـ uid:password)
  idx.getRange(u.row, u.C.pw).setValue(hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, u.uid + ':' + pw, Utilities.Charset.UTF_8)));
  ui.alert('كلمة السر المؤقتة', 'المستخدم: ' + u.name + ' (@' + u.handle + ')\nكلمة السر: ' + pw + '\n\nقوله يدخل بيها وبعدين يغيّرها. مش هتظهر تاني.' + flagNote, ui.ButtonSet.OK);
}

/** بيحفظ ملف الرسالة المحددة بس (صورة/صوت/مستند) في Drive ويحط رابطه في خانة الرسالة. الباقي ميتخزنش. */
function openSelectedMedia() {
  const ui = SpreadsheetApp.getUi(), ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getActiveSheet();
  const row = ss.getActiveRange() ? ss.getActiveRange().getRow() : 0;
  if (sh.getName() === CFG.INDEX_SHEET || row < MSG_FIRST_ROW) return ui.alert('اختار خانة جوه صف رسالة في ورقة مستخدم الأول.');
  const v = sh.getRange(row, 1, 1, MSG_HEADERS.length).getValues()[0], msgId = String(v[5] || ''), peerHandle = String(v[2] || '');
  if (!msgId) return ui.alert('الصف ده مفيهوش msgId.');
  const sa = saConfig_(); if (!sa) return ui.alert('ضيف FCM_SA في Script properties الأول.');
  const idx = indexSheet_(ss), C = userCols_(idx);
  const ownerRow = findRow_(idx, C.tab, sh.getName()), peerRow = findRow_(idx, C.handle, peerHandle);
  if (!ownerRow || !peerRow) return ui.alert('مقدرتش أحدد المحادثة (المستخدم أو الطرف التاني مش في الفهرس).');
  const a = String(idx.getRange(ownerRow, C.uid).getValue()), b = String(idx.getRange(peerRow, C.uid).getValue());
  const chatId = [a, b].sort().join('_'), at = accessToken_(sa);
  const props = PropertiesService.getScriptProperties(), saved = props.getProperty('media_' + msgId);
  if (saved) { try { return showLink_(DriveApp.getFileById(saved).getUrl(), sh, row); } catch (e) { /* اتمسح من Drive: نعيد الحفظ */ } }
  let msg; try { msg = getDoc_('chats/' + chatId + '/messages/' + msgId, at); } catch (e) { return ui.alert('الرسالة مش موجودة: ' + e.message); }
  if (!msg.fid) return ui.alert('الرسالة دي مفيهاش ملف (نوعها: ' + (msg.kind || 'نص') + ').');
  const first = getDoc_('chats/' + chatId + '/media/' + msg.fid + '_0', at), n = Number(first.n) || 1;
  let bytes = Utilities.base64Decode(first.data);
  for (let i = 1; i < n; i++) bytes = bytes.concat(Utilities.base64Decode(getDoc_('chats/' + chatId + '/media/' + msg.fid + '_' + i, at).data));
  const mime = String(first.mime || msg.mime || 'application/octet-stream'), ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'application/pdf': 'pdf' })[mime] || 'bin';
  let folder; const it = DriveApp.getFoldersByName('Weshapp media'); folder = it.hasNext() ? it.next() : DriveApp.createFolder('Weshapp media');
  const file = folder.createFile(Utilities.newBlob(bytes, mime, msgId + '.' + ext));
  props.setProperty('media_' + msgId, file.getId());
  showLink_(file.getUrl(), sh, row);
}

function showLink_(url, sh, row) {
  const cell = sh.getRange(row, 5), txt = String(cell.getValue());
  cell.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(txt).setLinkUrl(url).build());
  SpreadsheetApp.getUi().alert('اتحفظ في Drive (مجلد "Weshapp media") وبقى رابط في خانة الرسالة:\n' + url);
}
