package com.mgaper.weshapp;

import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import org.json.JSONObject;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
import java.util.Map;

/**
 * بيستقبل رسايل FCM قبل مكوّن Capacitor:
 *  - type=call + ring=1  -> إشعار مكالمة بشاشة كاملة (حتى والموبايل مقفول) + نغمة متكررة + اهتزاز، ولمّا تضغط عليه يفتح التطبيق على شاشة الرد.
 *  - type=callend        -> يوقف الرنين.
 *  - أي رسالة تانية      -> بتتمرّر لـ Capacitor زي ما هي.
 * لو التطبيق مفتوح قدامك: مبنعرضش حاجة (الواجهة بترن لوحدها).
 */
public class WsMessagingService extends FirebaseMessagingService {
    private static final String CH = "ws_calls_ring";
    private static final int NID = 7001;

    private static void plugin(String method, Class<?> type, Object arg) {
        try {
            Class.forName("com.capacitorjs.plugins.pushnotifications.PushNotificationsPlugin").getMethod(method, type).invoke(null, arg);
        } catch (Throwable ignored) { }
    }

    @Override public void onNewToken(String token) {
        super.onNewToken(token);
        plugin("onNewToken", String.class, token);
    }

    @Override public void onMessageReceived(RemoteMessage msg) {
        try {
            Map<String, String> d = msg.getData();
            String type = d == null ? null : d.get("type");
            if ("callend".equals(type)) {
                ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).cancel(NID);
                return;
            }
            if ("ack".equals(type)) {          // رسالة صامتة: "الرسالة وصلت للتليفون" -> نبلّغ السيرفر عشان المرسل يشوف علامتين صح رصاصي حتى والتطبيق مقفول
                ack(d);
                return;
            }
            if ("call".equals(type) && "1".equals(d.get("ring"))) {
                if (!foreground()) { ring(d); ack(d); }   // ack هنا = "التليفون بيرن" -> المتصل يشوف "جاري الرنين" بدل "جاري الاتصال"
                return;
            }
        } catch (Throwable ignored) { }
        super.onMessageReceived(msg);
        plugin("sendRemoteMessage", RemoteMessage.class, msg);
    }

    /**
     * تأكيد استلام من الجهاز للسيرفر (Apps Script). التوقيع (as) بيطلع من السيرفر نفسه ومربوط بالمستلم والرسالة،
     * فمفيش حد يقدر يزوّر "وصلت" لرسالة مش بتاعته. مفيش أي بيانات حساسة بتتبعت.
     * بيتنفّذ في thread منفصل بمهلة قصيرة عشان ميعطّلش الخدمة.
     */
    private void ack(final Map<String, String> d) {
        final String url = d.get("aurl");
        if (url == null || !(url.startsWith("https://script.google.com/") || url.startsWith("https://script.googleusercontent.com/"))) return;
        Thread t = new Thread(new Runnable() {
            @Override public void run() {
                HttpURLConnection c = null;
                try {
                    JSONObject j = new JSONObject();
                    j.put("action", "ack");
                    j.put("kind", d.get("ak"));
                    j.put("a", d.get("aa") == null ? "" : d.get("aa"));
                    j.put("b", d.get("ab") == null ? "" : d.get("ab"));
                    j.put("uid", d.get("au"));
                    j.put("sig", d.get("as"));
                    byte[] body = j.toString().getBytes("UTF-8");
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(8000);
                    c.setReadTimeout(8000);
                    c.setInstanceFollowRedirects(false);   // السكربت بينفّذ الطلب أول ما يوصل؛ الـredirect بعده للرد بس
                    c.setRequestMethod("POST");
                    c.setDoOutput(true);
                    c.setRequestProperty("Content-Type", "text/plain;charset=utf-8");
                    c.setFixedLengthStreamingMode(body.length);
                    OutputStream os = c.getOutputStream();
                    os.write(body);
                    os.close();
                    c.getResponseCode();
                } catch (Throwable ignored) {
                } finally {
                    if (c != null) try { c.disconnect(); } catch (Throwable ignored) { }
                }
            }
        });
        t.start();
        try { t.join(10000); } catch (InterruptedException ignored) { }
    }

    private boolean foreground() {
        try {
            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            List<ActivityManager.RunningAppProcessInfo> ps = am.getRunningAppProcesses();
            if (ps == null) return false;
            for (ActivityManager.RunningAppProcessInfo p : ps)
                if (p.processName.equals(getPackageName())) return p.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND;
        } catch (Throwable ignored) { }
        return false;
    }

    private void ring(Map<String, String> d) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        Uri tone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) {
            NotificationChannel c = new NotificationChannel(CH, "المكالمات الواردة", NotificationManager.IMPORTANCE_HIGH);
            c.setSound(tone, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            c.enableVibration(true);
            c.setVibrationPattern(new long[]{0, 600, 400, 600, 400, 600});
            c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(c);
        }
        Intent it = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (it == null) return;
        it.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        for (Map.Entry<String, String> e : d.entrySet()) it.putExtra(e.getKey(), e.getValue());
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(this, NID, it, fl);
        String name = d.get("name") == null ? "Weshapp" : d.get("name");
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CH)
            .setSmallIcon(android.R.drawable.sym_action_call)
            .setContentTitle(name)
            .setContentText(d.get("b") == null ? "مكالمة واردة" : d.get("b"))
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true).setAutoCancel(true)
            .setTimeoutAfter(45000)
            .setSound(tone, android.media.AudioManager.STREAM_RING)
            .setVibrate(new long[]{0, 600, 400, 600, 400, 600})
            .setContentIntent(pi)
            .setFullScreenIntent(pi, true);
        Notification n = b.build();
        n.flags |= Notification.FLAG_INSISTENT;          // النغمة بتتكرر لحد ما ترد أو تنتهي
        nm.notify(NID, n);
    }
}
