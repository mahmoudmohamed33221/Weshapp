window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyAcGpqSxgJKmVqQkGru7Jil1vDYbK2V73Y",
  authDomain: "weshapp-1aa2f.firebaseapp.com",
  projectId: "weshapp-1aa2f",
  appId: "1:1021400254960:android:a7aee14a3c627783c0f535"
};
// رابط Apps Script (Web app) بعد النشر. سيبه فاضي لو مش عايز مزامنة مع الشيت.
window.SHEET_URL = "https://script.google.com/macros/s/AKfycbxwbU7N1sONqPFXFLP3m29KvXtJfqxIx8MEeSySPS1qb2cmF9kQ8HTPSB5xV5xp2DmH/exec";

// ===== خوادم المكالمات (WebRTC) =====
// STUN مجاني بيشتغل على أغلب الشبكات. لو المكالمة مش بتتوصل بين شبكتين مختلفتين (داتا/واي فاي) لازم TURN.
// سجّل في أي خدمة TURN (مثلاً Metered أو Cloudflare Calls أو coturn خاص بيك) وحط بياناتك هنا بدل السطر المعلّق.
window.ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  // TURN احتياطي مجاني (Open Relay من Metered) — بيخلّي المكالمات تشتغل بين داتا وواي فاي. الصوت/الفيديو مشفّر (DTLS-SRTP) حتى وهو معدّي من السيرفر.
  // الأفضل تعمل حساب Metered مجاني بتاعك وتحط METERED_APP و METERED_KEY في Script properties بتاعة الـGS (السكربت بيبعتهم للتطبيق لوحده).
  { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
  // { urls: 'turn:YOUR_TURN_HOST:443?transport=tcp', username: 'USER', credential: 'PASS' },
];

// ===== اختياري =====
// نص ورابط الدعوة اللي بيتبعت في رسالة SMS لما تدوس "دعوة" جنب رقم مش مسجّل (حط رابط تحميل التطبيق في INVITE_URL).
// window.INVITE_TEXT = 'أنا بستخدم Weshapp للمحادثات 💬 حمّل التطبيق وسجّل برقمك وكلمني.';
// window.INVITE_URL = 'https://…';
// الاتصال بـFirestore بـlong polling إجباري (أثبت على أندرويد). غيّرها لـfalse لو عايز الوضع التلقائي.
// window.FORCE_LONG_POLLING = false;
