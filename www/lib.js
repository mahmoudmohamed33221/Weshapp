// رقم التليفون بصيغة دولية بدون + (الافتراضي مصر): 01012345678 -> 201012345678
const normPhone = p => { let d = String(p).replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = '20' + d.slice(1); return d; };
const HANDLE = /^[a-z][a-z0-9_]{2,19}$/;
// البحث عن حد: رقم تليفون أو ID
const parseQuery = q => { q = String(q).trim().toLowerCase().replace(/^@/, ''); return /^[+\d\s\-()]+$/.test(q) ? { col: 'phones', key: normPhone(q) } : { col: 'handles', key: q }; };

// تحويل الحروف العربي لإنجليزي (أول حرف بس هو اللي بنحتاجه)
const AR = { 'ا':'a','أ':'a','إ':'a','آ':'a','ء':'a','ؤ':'w','ئ':'y','ب':'b','ت':'t','ث':'t','ج':'j','ح':'h','خ':'k','د':'d','ذ':'z','ر':'r','ز':'z','س':'s','ش':'s','ص':'s','ض':'d','ط':'t','ظ':'z','ع':'a','غ':'g','ف':'f','ق':'q','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','ة':'h','و':'w','ي':'y','ى':'a','پ':'b','چ':'j','گ':'g' };
const latin = s => Array.from(String(s).normalize('NFKD')).map(c => /[a-z]/i.test(c) ? c.toLowerCase() : (AR[c] || '')).join('');
const rnd = n => String(Math.floor(Math.random() * 9 * 10 ** (n - 1)) + 10 ** (n - 1));
// ID تلقائي: أول حرف من الاسم + _ + رقم عشوائي قصير (4 أرقام، وبعد 3 محاولات متكررة 5 أرقام)
const makeHandle = (name, tries = 0) => {
  const first = String(name).trim().split(/\s+/)[0] || '';
  return (latin(first)[0] || latin(name)[0] || 'u') + '_' + rnd(tries < 3 ? 4 : 5);
};
// بصمة كلمة السر (SHA-256) — مش بنبعت كلمة السر نفسها لأي حد
const sha256 = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map(x => x.toString(16).padStart(2, '0')).join('');
if (typeof module !== 'undefined') module.exports = { normPhone, parseQuery, HANDLE, makeHandle, latin };
