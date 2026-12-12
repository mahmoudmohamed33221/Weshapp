package com.mgaper.weshapp;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

/**
 * حماية الـAPK:
 *  - FLAG_SECURE: يمنع لقطة الشاشة وتسجيل الشاشة ويخفي محتوى التطبيق في "التطبيقات الأخيرة".
 *  - منع الضغطة المطوّلة على الـWebView (مفيش تحديد/نسخ/قائمة النظام).
 *  - قفل فحص الـWebView (chrome://inspect).
 * وللمكالمات: لما التطبيق يتفتح من إشعار مكالمة بيظهر فوق شاشة القفل ويشغّل الشاشة.
 * لو عايز تسمح بلقطات الشاشة: شيل سطر FLAG_SECURE.
 */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        callScreen(getIntent());
        super.onCreate(savedInstanceState);
        lockdown();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        callScreen(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        lockdown();
    }

    private void callScreen(Intent it) {
        try {
            if (it != null && "call".equals(it.getStringExtra("type")) && Build.VERSION.SDK_INT >= 27) {
                setShowWhenLocked(true);
                setTurnScreenOn(true);
            }
        } catch (Throwable ignored) { }
    }

    private void lockdown() {
        try {
            WebView.setWebContentsDebuggingEnabled(false);
            WebView w = getBridge().getWebView();
            w.setLongClickable(false);
            w.setOnLongClickListener(v -> true);
            w.setHapticFeedbackEnabled(false);
            w.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        } catch (Throwable ignored) { }
    }
}
