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
const USER_HEADERS = ['UID', 'ID', 'الاسم', 'الإيميل', 'التليفون', 'تاريخ التسجيل', 'آخر ظهور', 'اسم الورقة'];
const MSG_HEADERS = ['الوقت', 'النوع', 'ID الطرف التاني', 'اسم الطرف التاني', 'الرسالة', 'msgId'];
const MSG_FIRST_ROW = 7;

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Weshapp')
    .addItem('تجهيز الشيت', 'setup')
    .addToUi();
}

/** شغّلها مرة واحدة: بتجهز ورقة الفهرس */
function setup() {
  indexSheet_(SpreadsheetApp.getActiveSpreadsheet());
}

function doGet() {
  return json_({ ok: true, app: 'Weshapp' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const body = JSON.parse(e.postData.contents);
    const tok = String(body.idToken || '');
    if (!tok) throw new Error('no token');
    if (body.action === 'register') return json_(registerUser_(tok));
    if (body.action === 'msg') return json_(logMessage_(tok, String(body.chatId), String(body.msgId)));
    throw new Error('unknown action');
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

/* ---------- المستخدمين ---------- */

function registerUser_(tok) {
  const uid = uidFromToken_(tok);
  const d = getDoc_('users/' + uid, tok);          // لو التوكن مش صح أو مش بتاعه هيفشل هنا
  if (!d || !d.handle) throw new Error('user doc missing');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const idx = indexSheet_(ss);
  const now = new Date();
  const phone = d.phone ? '+' + d.phone : '';
  let row = findRow_(idx, 1, uid);
  if (!row) {
    row = Math.max(idx.getLastRow(), 1) + 1;
    idx.getRange(row, 1, 1, 8).setValues([[uid, d.handle, d.name || '', d.email || '', phone, now, now, d.handle]]);
  } else {
    idx.getRange(row, 3, 1, 3).setValues([[d.name || '', d.email || '', phone]]);
    idx.getRange(row, 7).setValue(now);
  }
  const tab = userTab_(ss, { handle: d.handle, name: d.name, email: d.email, phone: phone });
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
  const text = String(msg.text || '').slice(0, 5000);
  const when = msg.at ? new Date(msg.at) : new Date();
  let written = 0;
  if (me) written += appendMsg_(ss, me.tab, [when, 'مُرسَلة', peer ? peer.handle : '?', peer ? peer.name : (chat.names || {})[other] || '', text, msgId]);
  if (peer) written += appendMsg_(ss, peer.tab, [when, 'مستلمة', me.handle, me.name, text, msgId]);
  return { ok: true, written: written };
}

function appendMsg_(ss, tabName, rowValues) {
  const sh = ss.getSheetByName(tabName);
  if (!sh) return 0;
  if (findRow_(sh, 6, rowValues[5], MSG_FIRST_ROW)) return 0;   // اتسجلت قبل كده
  const r = Math.max(sh.getLastRow() + 1, MSG_FIRST_ROW);
  sh.getRange(r, 1, 1, MSG_HEADERS.length).setValues([rowValues]);
  return 1;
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
  sh.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]).setFontWeight('bold').setBackground('#10252a').setFontColor('#ffffff');
  sh.getRange(2, 1, 5000, 5).setNumberFormat('@');
  sh.getRange(2, 6, 5000, 2).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  sh.setFrozenRows(1);
  return sh;
}

function userInfo_(idx, uid) {
  const r = findRow_(idx, 1, uid);
  if (!r) return null;
  const v = idx.getRange(r, 1, 1, 8).getValues()[0];
  return { uid: v[0], handle: v[1], name: v[2], tab: v[7] };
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
  if (r.getResponseCode() !== 200) throw new Error('firestore ' + r.getResponseCode());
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
  if ('booleanValue' in v) return v.booleanValue;
  if ('mapValue' in v) return fields_(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val_);
  return null;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
