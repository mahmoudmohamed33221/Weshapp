// ===== حارس الحماية: منع النسخ / القائمة المطوّلة / كليك يمين / أدوات المطوّر =====
// على الـAPK الحماية الأساسية بتيجي من MainActivity.java (منع الضغطة المطوّلة + منع لقطة الشاشة + قفل الـDevTools).
// (الضغطة المطوّلة مسموحة جوه خانات الكتابة بس عشان اللصق.) الملف ده بيكمّلها على مستوى الصفحة (وبيفيد كمان لو اتفتح من متصفح الكمبيوتر).
(function () {
  'use strict';
  var isField = function (t) { return !!(t && t.closest && t.closest('input,textarea,[contenteditable="true"]')); };
  var stop = function (e) { try { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); } catch (x) {} return false; };

  // 1) أحداث النسخ والقائمة والسحب والتحديد (التحديد مسموح جوه خانات الكتابة بس)
  // النسخ/القص مسموحين جوه خانات الكتابة (زي خانة الرسالة) عشان المستخدم يقدر ينسخ كلامه
  ['copy', 'cut'].forEach(function (n) { document.addEventListener(n, function (e) { if (!isField(e.target)) stop(e); }, true); });
  ['dragstart', 'drop'].forEach(function (n) { document.addEventListener(n, stop, true); });
  // استثناء: الضغطة المطوّلة / كليك يمين جوه خانات الكتابة (إيميل، باسورد، بحث، رسالة…) عشان اللصق يشتغل
  ['contextmenu', 'auxclick'].forEach(function (n) { document.addEventListener(n, function (e) { if (!isField(e.target)) stop(e); }, true); });
  document.addEventListener('selectstart', function (e) { if (!isField(e.target)) stop(e); }, true);
  document.addEventListener('mousedown', function (e) { if (e.button === 2 && !isField(e.target)) stop(e); }, true);
  // لو اتعمل تحديد بأي طريقة برا خانات الكتابة: نمسحه فوراً
  document.addEventListener('selectionchange', function () {
    try {
      var s = window.getSelection && window.getSelection();
      if (s && !s.isCollapsed && !isField(document.activeElement)) s.removeAllRanges();
    } catch (e) {}
  });

  // 2) اختصارات الكيبورد
  document.addEventListener('keydown', function (e) {
    var k = String(e.key || '').toLowerCase(), c = e.ctrlKey || e.metaKey;
    if (e.key === 'F12' || (e.key === 'ContextMenu') || (e.shiftKey && e.key === 'F10')) return stop(e);
    if (c && e.shiftKey && 'ijcknm'.indexOf(k) >= 0) return stop(e);         // DevTools
    if (c && 'uspd'.indexOf(k) >= 0) return stop(e);                          // عرض المصدر / حفظ / طباعة
    if (c && !isField(e.target) && 'cxa'.indexOf(k) >= 0) return stop(e);     // نسخ / قص / تحديد الكل برا الخانات
    if (e.key === 'PrintScreen') { try { navigator.clipboard && navigator.clipboard.writeText(''); } catch (x) {} return stop(e); }
  }, true);
  document.addEventListener('keyup', function (e) {
    if (e.key === 'PrintScreen') { try { navigator.clipboard && navigator.clipboard.writeText(''); } catch (x) {} }
  }, true);

  // 3) الطباعة
  window.addEventListener('beforeprint', function () { document.documentElement.classList.add('ws-lock'); });
  window.addEventListener('afterprint', function () { document.documentElement.classList.remove('ws-lock'); });

  // 4) كشف أدوات المطوّر على الكمبيوتر (مش على الموبايل): نغطّي المحتوى لحد ما تتقفل
  var native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var fine = window.matchMedia && matchMedia('(pointer:fine)').matches;
  if (!native && fine) {
    var open = false;
    var set = function (v) { if (v !== open) { open = v; document.documentElement.classList.toggle('ws-lock', v); } };
    setInterval(function () {
      var big = (window.outerWidth - window.innerWidth > 170) || (window.outerHeight - window.innerHeight > 170);
      var t = performance.now(); (function () { debugger; })(); var slow = performance.now() - t > 120;
      set(big || slow);
    }, 1200);
  }

  // 5) مفيش طباعة في الكونسول
  try { ['log', 'info', 'debug', 'warn', 'table', 'dir', 'trace'].forEach(function (m) { console[m] = function () {}; }); } catch (e) {}
})();
