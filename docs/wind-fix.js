/* wind-fix.js
   يشغّل wind.js بعد تقصير ذيول الرياح وجعلها أنظف.
   ملف wind.js الأصلي يبقى كما هو. */
(function () {
  var FADE = 0.82;    // سرعة تلاشي الذيل: 0.91 = طويل (القديم) ، أصغر = أقصر
  var ALPHA = 0.9;    // قوة بياض الخط
  var WIDTH = 1.3;    // سماكة الخط

  var req = new XMLHttpRequest();
  req.open('GET', 'wind.js?t=' + Date.now(), false);
  req.send();
  var src = req.responseText;
  src = src.replace('Math.pow(0.91,f)', 'Math.pow(' + FADE + ',f)');
  src = src.replace("rgba(255,255,255,0.8)", 'rgba(255,255,255,' + ALPHA + ')');
  src = src.replace('cx.lineWidth=1;', 'cx.lineWidth=' + WIDTH + ';');
  var el = document.createElement('script');
  el.text = src;
  document.head.appendChild(el);
})();
