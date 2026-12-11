// رقم التليفون بصيغة دولية بدون + (الافتراضي مصر): 01012345678 -> 201012345678
const normPhone = p => { let d = String(p).replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = '20' + d.slice(1); return d; };
const HANDLE = /^[a-z][a-z0-9_]{2,19}$/;
// البحث عن حد: رقم تليفون أو ID
const parseQuery = q => { q = String(q).trim().toLowerCase().replace(/^@/, ''); return /^[+\d\s\-()]+$/.test(q) ? { col: 'phones', key: normPhone(q) } : { col: 'handles', key: q }; };
if (typeof module !== 'undefined') module.exports = { normPhone, parseQuery, HANDLE };
