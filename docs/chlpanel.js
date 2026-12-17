/* chlpanel.js (v2) — لوحة سفلية لطبقة الكلوروفيل بأسلوب Windy
   شريط الأيام + زر الكنتور + المقياس الملوّن في الأسفل.
   اللوحة القديمة (#mpanel) تبقى مخفية وتعمل في الخلفية. */
(function () {
  'use strict';
  var D = document;
  // من اليسار إلى اليمين: الأقدم ← الأحدث
  var LABELS = ['قبل 3 أيام', 'قبل يومين', 'أمس', 'اليوم'];
  var ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M2 8c2.5-2.5 4.5 2.5 7 0s4.5 2.5 7 0 4.5 2.5 6 0"/><path d="M2 16c2.5-2.5 4.5 2.5 7 0s4.5 2.5 7 0 4.5 2.5 6 0"/></svg>';

  var css = D.createElement('style');
  css.textContent =
    ':root{--cph:90px}' +
    '#mpanel{display:none!important}' +
    '#info{top:10px!important}' +
    /* تاريخ البطاقة العلوية = اليوم المختار */
    '#info.min[data-s]::before{content:attr(data-s)}' +
    '#cpan{position:fixed;left:0;right:0;bottom:env(safe-area-inset-bottom,0px);z-index:1001;display:none;direction:ltr}' +
    '#ctl{position:relative;display:flex;height:56px}' +
    '#cBtn{flex:0 0 56px;width:56px;height:56px;padding:0;border:0;border-radius:0;background:#4d4d4d;color:#fff3e2;display:flex;align-items:center;justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '#cBtn.on{background:#d4980a}' +
    '#cBtn:active{filter:brightness(1.2)}' +
    '#ctrack{position:relative;flex:1;min-width:0;touch-action:none;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}' +
    '#ctrack::before{content:"";position:absolute;left:-6px;right:-6px;top:-46px;bottom:0}' +
    '#cseg{position:absolute;left:0;top:0;right:0;bottom:0;display:flex;overflow:hidden}' +
    '#cseg .cs{flex:1;display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;direction:rtl;white-space:nowrap;background:#4a4a4a}' +
    '#cseg .cs.alt{background:#3a3a3a}' +
    '#chd{position:absolute;top:0;bottom:0;left:12.5%;width:0;pointer-events:none;transition:left .18s ease}' +
    /* خط ذهبي قصير بدون دائرة، حتى لا يغطي اسم اليوم */
    '#cline{position:absolute;top:0;height:14px;left:-1.5px;width:3px;background:#d4980a}' +
    '#cbub{position:absolute;bottom:100%;left:0;transform:translateX(-50%);margin-bottom:8px;background:#d4980a;color:#fff;font-size:17px;line-height:1;font-weight:500;padding:6px 14px;border-radius:10px;white-space:nowrap;direction:ltr;box-shadow:0 2px 6px rgba(0,0,0,.35)}' +
    '#cbub::after{content:"";position:absolute;left:50%;top:100%;margin-left:-8px;border-style:solid;border-width:8px 8px 0 8px;border-color:#d4980a transparent transparent transparent}' +
    /* المقياس القديم يُنقل إلى اللوحة ويصبح شريطاً بأرقام فوقه */
    '#cpan #legend{position:relative!important;display:block;top:auto!important;left:auto!important;right:auto!important;bottom:auto!important;width:auto!important;max-width:none!important;height:30px;margin:0!important;padding:0!important;background:none!important;border:0!important;box-shadow:none!important;border-radius:0!important;overflow:hidden;direction:ltr}' +
    '#cpan #legend>div:first-child{position:absolute;left:0;right:0;top:0;line-height:30px;text-align:center;z-index:2;color:#fff;font-size:12px;font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.85);pointer-events:none;direction:rtl}' +
    '#cpan #bar{position:absolute!important;left:0;top:0;width:100%!important;height:30px!important;margin:0!important;border-radius:0!important}' +
    '#cpan #nums{position:absolute;left:0;right:0;top:0;height:30px;line-height:30px;padding:0 10px;box-sizing:border-box;z-index:3;direction:ltr;color:#fff;font-size:13px;font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.85);pointer-events:none}' +
    /* زر الطبقات فوق فقاعة التاريخ، وحقوق الخريطة فوق اللوحة */
    'html body.cp-open #lbtn{bottom:calc(var(--cph) + 48px + env(safe-area-inset-bottom,0px))!important}' +
    'html body.cp-open .leaflet-bottom{bottom:calc(var(--cph) + 4px + env(safe-area-inset-bottom,0px))!important}';
  D.head.appendChild(css);

  var seg = '';
  for (var j = 0; j < 4; j++) {
    seg += '<div class="cs' + (j % 2 ? ' alt' : '') + '">' + LABELS[j] + '</div>';
  }
  var panel = D.createElement('div');
  panel.id = 'cpan';
  panel.innerHTML =
    '<div id="ctl">' +
    '<button id="cBtn" aria-label="كنتور">' + ICON + '</button>' +
    '<div id="ctrack"><div id="cseg">' + seg + '</div>' +
    '<div id="chd"><div id="cbub">--</div><div id="cline"></div></div></div>' +
    '</div>';
  D.body.appendChild(panel);

  // انقل المقياس القديم إلى اللوحة (يبقى app.js يحدّثه كما هو)
  var legend = D.getElementById('legend');
  if (legend) panel.appendChild(legend);

  var btn = D.getElementById('cBtn');
  var trk = D.getElementById('ctrack');
  var hd = D.getElementById('chd');
  var bub = D.getElementById('cbub');

  function mapObj() {
    try { return (typeof map !== 'undefined') ? map : null; } catch (e) { return null; }
  }
  function chlOn() {
    var m = mapObj();
    return !!(m && window.chlLayer && m.hasLayer(chlLayer));
  }
  function isBtn(id) {
    var b = D.getElementById(id);
    return !!(b && b.className === 'on');
  }
  function other() {
    return !!((window.TEMP && TEMP.isOn && TEMP.isOn()) || isBtn('fbCur') || isBtn('fbWav'));
  }
  // رقم اليوم الحالي: 0 = اليوم ... 3 = قبل 3 أيام
  function curIndex() {
    var r = D.getElementById('cdays');
    if (!r) return 0;
    for (var i = 0; i < r.children.length; i++) {
      if (r.children[i].className === 'on') return i;
    }
    return 0;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // تاريخ اليوم المختار بصيغة dd-mm-yyyy
  function fullDate(i) {
    var s = window.__ld;
    if (!s) return '';
    var p = s.split('-');
    var d = new Date(Date.UTC(+p[2], +p[1] - 1, +p[0]));
    if (isNaN(d.getTime())) return '';
    d.setUTCDate(d.getUTCDate() - i);
    return pad(d.getUTCDate()) + '-' + pad(d.getUTCMonth() + 1) + '-' + d.getUTCFullYear();
  }

  function refresh() {
    var show = chlOn() && !other();
    panel.style.display = show ? 'block' : 'none';
    if (show) D.body.classList.add('cp-open'); else D.body.classList.remove('cp-open');
    if (!show) return;
    var i = curIndex();
    hd.style.left = ((3 - i + 0.5) * 25) + '%';
    var full = fullDate(i);
    var t = full ? full.slice(0, 5) : LABELS[3 - i];
    if (bub.textContent !== t) bub.textContent = t;
    var inf = D.getElementById('info');
    if (inf && full) inf.setAttribute('data-s', full);
    var c = D.getElementById('mCont');
    btn.className = (c && c.className === 'on') ? 'on' : '';
    D.documentElement.style.setProperty('--cph', panel.offsetHeight + 'px');
  }

  btn.onclick = function () {
    var c = D.getElementById('mCont');
    if (c) c.click();
    setTimeout(refresh, 80);
  };

  var dragging = false;
  function setFromX(x) {
    var r = trk.getBoundingClientRect();
    if (!r.width) return;
    var f = Math.max(0, Math.min(0.9999, (x - r.left) / r.width));
    var i = 3 - Math.floor(f * 4);
    if (i !== curIndex()) {
      var row = D.getElementById('cdays');
      if (row && row.children[i]) row.children[i].click();
    }
    refresh();
  }
  trk.addEventListener('pointerdown', function (e) {
    dragging = true;
    try { trk.setPointerCapture(e.pointerId); } catch (er) {}
    setFromX(e.clientX);
    e.preventDefault();
  });
  trk.addEventListener('pointermove', function (e) {
    if (dragging) { setFromX(e.clientX); e.preventDefault(); }
  });
  function endDrag() { dragging = false; }
  trk.addEventListener('pointerup', endDrag);
  trk.addEventListener('pointercancel', endDrag);

  setInterval(refresh, 300);
  refresh();
})();
