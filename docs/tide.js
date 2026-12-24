/* tide.js (v2): المد والجزر من Copernicus (docs/tide_dz.json) */
(function () {
  'use strict';
  if (typeof map === 'undefined') return;
  var D = document, on = false, data = null;

  var panel = D.createElement('div');
  panel.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:1003;display:none;background:#0b1829;color:#fff;padding:8px 10px calc(10px + env(safe-area-inset-bottom,0px));direction:rtl;box-shadow:0 -2px 10px rgba(0,0,0,.5)';
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b>المد والجزر</b><button id="tdX" style="border:0;background:none;color:#fff;font-size:22px">✕</button></div>' +
    '<div id="tdNow" style="font-size:14px;margin-bottom:4px"></div>' +
    '<canvas id="tdCv" style="width:100%;height:120px;direction:ltr"></canvas>' +
    '<div id="tdList" style="font-size:13px;line-height:1.7"></div>' +
    '<div style="font-size:11px;opacity:.6">نموذج Copernicus · الارتفاع نسبة لمتوسط الأيام المعروضة · لا يصلح للملاحة</div>';
  D.body.appendChild(panel);
  L.DomEvent.disableClickPropagation(panel);
  L.DomEvent.disableScrollPropagation(panel);
  var now = D.getElementById('tdNow'), list = D.getElementById('tdList'), cv = D.getElementById('tdCv');

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function hm(d) { return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function clear(msg) { now.textContent = msg; list.innerHTML = ''; cv.width = cv.width; }

  function show() {
    if (!on || !data) return;
    var c0 = map.getCenter(), best = null, bd = 1e9;
    data.points.forEach(function (p) {
      var dy = p[0] - c0.lat, dx = (p[1] - c0.lng) * 0.8, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = p; }
    });
    if (Math.sqrt(bd) > 0.4) return clear('خارج التغطية: حرّك الخريطة نحو الساحل الجزائري');

    var times = data.times.map(function (t) { return new Date(t); });
    var s = 0, t0 = Date.now();
    times.forEach(function (t, i) { if (t.getTime() <= t0) s = i; });
    var T = times.slice(s, s + 49), V = best[2].slice(s, s + 49);
    if (V.length < 3) return clear('البيانات قديمة، شغّل Tide update');
    now.textContent = 'الآن: ' + V[0] + ' سم · ' + (V[1] > V[0] ? '⬆️ الماء يرتفع' : (V[1] < V[0] ? '⬇️ الماء ينخفض' : 'شبه ثابت'));

    var W = cv.clientWidth, H = 120, r = window.devicePixelRatio || 1;
    cv.width = W * r; cv.height = H * r;
    var c = cv.getContext('2d');
    c.scale(r, r);
    var min = Math.min.apply(null, V), max = Math.max.apply(null, V), span = (max - min) || 1;
    function X(i) { return i / (V.length - 1) * W; }
    function Y(x) { return 12 + (max - x) / span * (H - 34); }
    c.beginPath();
    V.forEach(function (x, i) { c[i ? 'lineTo' : 'moveTo'](X(i), Y(x)); });
    c.strokeStyle = '#38bdf8'; c.lineWidth = 2.5; c.stroke();
    c.lineTo(W, H - 16); c.lineTo(0, H - 16); c.closePath();
    c.fillStyle = 'rgba(56,189,248,.25)'; c.fill();
    c.fillStyle = '#94a3b8'; c.font = '10px sans-serif';
    for (var h = 6; h < V.length - 2; h += 6) c.fillText(p2(T[h].getHours()) + ':00', X(h) - 14, H - 3);

    var rows = [];
    for (var k = 1; k < V.length - 1 && rows.length < 4; k++) {
      var high = V[k] > V[k - 1] && V[k] >= V[k + 1];
      var low = V[k] < V[k - 1] && V[k] <= V[k + 1];
      if (high || low) rows.push((high ? '🔼 مد' : '🔽 جزر') + ' · <span dir="ltr">' + hm(T[k]) + '</span> · ' + V[k] + ' سم');
    }
    list.innerHTML = rows.join('<br>');
  }

  function setOn(v) {
    on = v;
    panel.style.display = v ? 'block' : 'none';
    if (!v) return;
    now.textContent = 'جارٍ التحميل…';
    fetch('tide_dz.json?t=' + Date.now())
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (d) { data = d; show(); })
      .catch(function () { clear('تعذّر تحميل البيانات'); });
  }
  D.getElementById('tdX').onclick = function () { setOn(false); };
  map.on('moveend', show);

  var grid = D.querySelector('#lpan .lg');
  if (grid) {
    var tile = D.createElement('button');
    tile.className = 'lc';
    tile.setAttribute('data-b', 'mTide');
    tile.innerHTML = '<span class="lt" style="background:linear-gradient(135deg,#0f2a5e,#0e7490);font-size:30px">🌊</span><span class="ln">المد والجزر</span>';
    tile.onclick = function () {
      setOn(!on);
      var lp = D.getElementById('lpan');
      if (lp) lp.classList.remove('open');
      D.body.classList.remove('lp-open');
    };
    grid.appendChild(tile);
  }
})();
