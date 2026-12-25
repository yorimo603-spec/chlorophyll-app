/* fsle.js (v6) — طبقة الجبهات والدوامات البحرية (FSLE) أمام الساحل الجزائري */
(function () {
  'use strict';
  var D = document;
  var OTHERS = ['mCur', 'mWav', 'mWind'] /* الحرارة والكلوروفيل تبقى تحت الخيوط */;
  var data = null, vals = null, on = false, layer = null, grace = 0, gain = 1;
  // مثل TimeZero: الضعيف شفاف، ثم خيط أزرق داكن، وقلبه أخضر فأصفر
  var STOPS = [[0, 30, 45, 120, 0], [0.22, 30, 45, 120, 0], [0.36, 32, 50, 135, 170], [0.55, 30, 80, 150, 225],
               [0.70, 40, 150, 130, 235], [0.85, 150, 205, 70, 245], [1, 250, 235, 70, 255]];
  var LUT = [];
  for (var n = 0; n < 256; n++) {
    var t = n / 255, i = 1;
    while (i < STOPS.length - 1 && t > STOPS[i][0]) i++;
    var a = STOPS[i - 1], b = STOPS[i], k = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
    LUT.push([a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k, a[4] + (b[4] - a[4]) * k]);
  }

  function decode(d) {
    var s = atob(d.b), v = new Uint8Array(s.length), nx = d.nx, ny = d.ny, i;
    for (i = 0; i < s.length; i++) v[i] = s.charCodeAt(i);
    // تمديد نحو الساحل، ثم يُقصّ بقناع اليابسة
    for (var pass = 0; pass < 6; pass++) {
      var o = new Uint8Array(v);
      for (i = 0; i < v.length; i++) {
        if (v[i] !== 255) continue;
        var near = [i % nx ? o[i - 1] : 255, i % nx < nx - 1 ? o[i + 1] : 255,
                    i >= nx ? o[i - nx] : 255, i < nx * (ny - 1) ? o[i + nx] : 255];
        for (var k = 0; k < 4; k++) if (near[k] !== 255) { v[i] = near[k]; break; }
      }
    }
    // تنحيف الخيوط: إبراز القمم بالنسبة لمحيطها
    var R = 5, tmp = new Float32Array(v.length), avg = new Float32Array(v.length), x, y, j, sum, cnt, q;
    for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) {
      sum = 0; cnt = 0;
      for (j = Math.max(0, x - R); j <= Math.min(nx - 1, x + R); j++) { q = v[y * nx + j]; if (q !== 255) { sum += q; cnt++; } }
      tmp[y * nx + x] = cnt ? sum / cnt : -1;
    }
    for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) {
      sum = 0; cnt = 0;
      for (j = Math.max(0, y - R); j <= Math.min(ny - 1, y + R); j++) { q = tmp[j * nx + x]; if (q >= 0) { sum += q; cnt++; } }
      avg[y * nx + x] = cnt ? sum / cnt : 0;
    }
    for (i = 0; i < v.length; i++) {
      if (v[i] !== 255) v[i] = Math.max(0, Math.min(254, Math.round(v[i] + 0.9 * (v[i] - avg[i]))));
    }
    return v;
  }

  var css = D.createElement('style');
  css.textContent =
    '#fpan{position:fixed;left:64px;right:8px;top:calc(8px + env(safe-area-inset-top,0px));z-index:1002;display:none;direction:ltr;' +
    'color:#fff;font-size:12px;padding:6px 10px;border-radius:12px;background:rgba(10,20,35,.88);text-align:center}' +
    '#fpan canvas{display:block;width:100%;height:8px;border-radius:4px;margin:4px 0}' +
    '#fpan .row{display:flex;align-items:center;gap:8px;direction:rtl}' +
    '#fpan input{flex:1;direction:ltr}' +
    '';
  D.head.appendChild(css);

  var panel = D.createElement('div');
  panel.id = 'fpan';
  D.body.appendChild(panel);

  var hidden = D.createElement('button');
  hidden.id = 'mFsl';
  hidden.style.display = 'none';
  D.body.appendChild(hidden);

  var menu = D.querySelector('#lpan .lg');
  if (menu) {
    var tile = D.createElement('button');
    tile.className = 'lc';
    tile.setAttribute('data-b', 'mFsl');
    tile.innerHTML = '<span class="lt" style="background:linear-gradient(135deg,#14286e,#00bec8 55%,#fad73c)"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M3 17c5 0 5-10 10-10 4 0 5 6 1 7-3 1-4-3-1-3M13 19c4 0 6-2 8-6"/></svg></span><span class="ln">الجبهات</span>';
    tile.onclick = function () {
      setOn(!on);
      var lp = D.getElementById('lpan');
      if (lp) lp.classList.remove('open');
      D.body.classList.remove('lp-open');
    };
    menu.appendChild(tile);
  }

  function offOthers() {
    OTHERS.forEach(function (id) {
      var b = D.getElementById(id);
      if (b && b.className === 'on') b.click();
    });
    var p = D.getElementById('mPlk'), pt = D.querySelector('.lc[data-b="mPlk"]');
    if (p && pt && p.className === 'on') pt.click();
  }

  function cubic(t) {
    var t2 = t * t, t3 = t2 * t;
    return [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2];
  }

  var FsleLayer = L.Layer.extend({
    onAdd: function (m) {
      this._map = m;
      if (!this._c) {
        this._c = D.createElement('canvas');
        this._c.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
        this._c.className = 'leaflet-zoom-animated';
      }
      (m.getPane('fslePane') || m.createPane('fslePane')).appendChild(this._c);
      m.getPane('fslePane').style.zIndex = 450;
      m.getPane('fslePane').style.pointerEvents = 'none';
      m.on('moveend resize', this._draw, this);
      m.on('zoom', this._onZoom, this);
      m.on('zoomanim', this._onZoomAnim, this);
      this._draw();
    },
    onRemove: function (m) {
      m.off('moveend resize', this._draw, this);
      m.off('zoom', this._onZoom, this);
      m.off('zoomanim', this._onZoomAnim, this);
      if (this._c.parentNode) this._c.parentNode.removeChild(this._c);
    },
    _place: function (fn) {
      if (!this._tl || !this._br || !this._W) return;
      var nw = fn(this._tl), se = fn(this._br), sc = (se.x - nw.x) / this._W;
      if (sc > 0) L.DomUtil.setTransform(this._c, nw, sc);
    },
    _onZoom: function () {
      var m = this._map;
      this._place(function (ll) { return m.latLngToLayerPoint(ll); });
    },
    _onZoomAnim: function (e) {
      var m = this._map;
      this._place(function (ll) { return m._latLngToNewLayerPoint(ll, e.zoom, e.center); });
    },
    _draw: function () {
      var m = this._map;
      if (!m || !vals) return;
      var sz = m.getSize(), W = sz.x, H = sz.y;
      if (!(W > 0 && H > 0)) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2), c = this._c, x = c.getContext('2d');
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      c.style.width = W + 'px'; c.style.height = H + 'px';
      L.DomUtil.setPosition(c, m.containerPointToLayerPoint([0, 0]));
      this._tl = m.containerPointToLatLng(L.point(0, 0));
      this._br = m.containerPointToLatLng(L.point(W, H));
      this._W = W;
      // حساب اللون لكل نقطة من الشاشة (حدة ثابتة في كل تكبير)
      var w = Math.round(W / 1.5), h = Math.round(H / 1.5);
      var off = this._buf || (this._buf = D.createElement('canvas'));
      off.width = w; off.height = h;
      var ox = off.getContext('2d'), im = ox.createImageData(w, h), px = im.data;
      var nx = data.nx, ny = data.ny;
      var fade = Math.max(0.55, Math.min(1, 1 - (m.getZoom() - 8) * 0.15)); // تخف عند التكبير القريب
      var lonL = this._tl.lng, lonR = this._br.lng;
      for (var y = 0; y < h; y++) {
        var lat = m.containerPointToLatLng([0, (y + 0.5) / h * H]).lat;
        var fy = (lat - data.lat0) / data.d;
        if (fy < 0 || fy > ny - 1) continue;
        var y0 = Math.min(ny - 2, Math.floor(fy)), ty = fy - y0;
        for (var i = 0; i < w; i++) {
          var fx = (lonL + (i + 0.5) / w * (lonR - lonL) - data.lon0) / data.d;
          if (fx < 0 || fx > nx - 1) continue;
          var x0 = Math.min(nx - 2, Math.floor(fx)), tx = fx - x0;
          var k = y0 * nx + x0;
          if (vals[k] === 255 || vals[k + 1] === 255 || vals[k + nx] === 255 || vals[k + nx + 1] === 255) continue;
          var wx = cubic(tx), wy = cubic(ty), v = 0;
          for (var r = 0; r < 4; r++) {
            var row = Math.max(0, Math.min(ny - 1, y0 + r - 1)) * nx;
            for (var q = 0; q < 4; q++) {
              var z = vals[row + Math.max(0, Math.min(nx - 1, x0 + q - 1))];
              v += (z === 255 ? vals[k] : z) * wx[q] * wy[r];
            }
          }
          v *= gain;
          var col = LUT[v > 255 ? 255 : (v < 0 ? 0 : v | 0)], p = (y * w + i) * 4;
          px[p] = col[0]; px[p + 1] = col[1]; px[p + 2] = col[2]; px[p + 3] = col[3] * fade;
        }
      }
      ox.putImageData(im, 0, 0);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.drawImage(off, 0, 0, W, H);
      if (window.LAND && LAND.ready()) {
        LAND.clip(x, m, W, H);
        c.style.visibility = 'visible';
      } else {
        c.style.visibility = 'hidden';
        var self = this;
        clearTimeout(this._rt);
        this._rt = setTimeout(function () { if (self._map) self._draw(); }, 400);
      }
    }
  });

  function show() {
    if (!on || !data) return;
    if (!data.b) { panel.innerHTML = 'بيانات قديمة: شغّل FSLE update من Actions'; return; }
    if (!vals) vals = decode(data);
    if (!layer) layer = new FsleLayer();
    if (!map.hasLayer(layer)) layer.addTo(map);
    panel.innerHTML = '<div dir="rtl">الجبهات (FSLE) · نموذج · ' + data.date + '</div>' +
      '<canvas width="256" height="1"></canvas>' +
      '<div class="row"><span>الشدة</span><input type="range" min="0.7" max="2" step="0.1" value="' + gain + '"></div>';
    var g = panel.querySelector('canvas').getContext('2d');
    LUT.forEach(function (c, i) { g.fillStyle = 'rgb(' + c.map(Math.round).join(',') + ')'; g.fillRect(i, 0, 1, 1); });
    panel.querySelector('input').onchange = function () { gain = +this.value; layer._draw(); };
  }

  function setOn(v) {
    if (v === on) return;
    on = v;
    hidden.className = v ? 'on' : '';
    panel.style.display = v ? 'block' : 'none';
    D.body.classList.toggle('fs-open', v);
    if (!v) {
      if (layer && map.hasLayer(layer)) map.removeLayer(layer);
      return;
    }
    offOthers();
    grace = Date.now() + 1500;
    if (data) { show(); return; }
    panel.innerHTML = 'جارٍ التحميل…';
    fetch('fsle_dz.json?t=' + Date.now()).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      data = d;
      show();
    }).catch(function () { panel.innerHTML = 'تعذّر تحميل البيانات'; });
  }

  // إذا فُعّلت طبقة أخرى تُغلق هذه الطبقة
  setInterval(function () {
    if (!on || Date.now() < grace) return;
    var ids = OTHERS.concat('mPlk');
    for (var i = 0; i < ids.length; i++) {
      var b = D.getElementById(ids[i]);
      if (b && b.className === 'on') { setOn(false); return; }
    }
  }, 400);
})();
