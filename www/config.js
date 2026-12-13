window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyAcGpqSxgJKmVqQkGru7Jil1vDYbK2V73Y",
  authDomain: "weshapp-1aa2f.firebaseapp.com",
  projectId: "weshapp-1aa2f",
  appId: "1:1021400254960:android:a7aee14a3c627783c0f535"
};
// رابط Apps Script (Web app) بعد النشر. سيبه فاضي لو مش عايز مزامنة مع الشيت.
window.SHEET_URL = "https://script.google.com/macros/s/AKfycbyaCXk3KqjGTAn17AWveI3_rTyJ3kO5k6mjG6R7jbebXrWwmxrlo0YPD_I3cXWq3Vlo/exec";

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
