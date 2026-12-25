/* fsle.js (v2) — طبقة الجبهات والدوامات البحرية (FSLE) أمام الساحل الجزائري */
(function () {
  'use strict';
  var D = document;
  var OTHERS = ['mChl', 'mCur', 'mWav', 'mTemp', 'mWind'];
  var data = null, img = null, hi = 0.5, on = false, layer = null, grace = 0;
  // القيمة (0..1) ثم اللون والشفافية
  var STOPS = [[0, 20, 40, 110, 40], [0.25, 25, 90, 170, 110], [0.5, 0, 190, 200, 180],
               [0.75, 250, 215, 60, 230], [1, 255, 80, 40, 245]];

  function color(t) {
    for (var i = 1; i < STOPS.length; i++) {
      if (t <= STOPS[i][0]) {
        var a = STOPS[i - 1], b = STOPS[i], k = (t - a[0]) / (b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k,
                a[3] + (b[3] - a[3]) * k, a[4] + (b[4] - a[4]) * k];
      }
    }
    return [255, 80, 40, 245];
  }

  var css = D.createElement('style');
  css.textContent =
    '#fpan{position:fixed;left:0;right:0;bottom:0;z-index:1001;display:none;direction:ltr;color:#fff;font-size:13px;' +
    'padding:8px 12px calc(10px + env(safe-area-inset-bottom,0px));background:rgba(10,20,35,.9);text-align:center}' +
    '#fpan .fsbar{display:block!important;opacity:1!important;filter:none!important;height:14px!important;border-radius:7px;margin:6px 0;background:linear-gradient(to right,#14286e,#195aaa,#00bec8,#fad73c,#ff5028)!important}' +
    '#fpan .ends{display:flex;justify-content:space-between}' +
    'body.fs-open #lbtn{bottom:calc(96px + env(safe-area-inset-bottom,0px))!important}' +
    'body.fs-open .leaflet-bottom{bottom:calc(86px + env(safe-area-inset-bottom,0px))}';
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

  function yOf(lat) { return Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)); }
  function latOf(y) { return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI; }

  function render(d) {
    var nx = d.nx, ny = d.ny;
    var minLat = d.lat0, maxLat = d.lat0 + (ny - 1) * d.d;
    var minLon = d.lon0, maxLon = d.lon0 + (nx - 1) * d.d;
    var g = new Float32Array(nx * ny), a = [], i;
    for (i = 0; i < g.length; i++) {
      g[i] = d.v[i] === null ? NaN : d.v[i];
      if (d.v[i] !== null) a.push(d.v[i]);
    }
    a.sort(function (p, q) { return p - q; });
    if (a.length) hi = Math.max(0.3, a[Math.floor(a.length * 0.98)]);
    // تمديد نحو الساحل، ثم يُقصّ بقناع اليابسة
    for (var pass = 0; pass < 3; pass++) {
      var nxt = new Float32Array(g);
      for (var r = 0; r < ny; r++) {
        for (var c = 0; c < nx; c++) {
          var k = r * nx + c;
          if (g[k] === g[k]) continue;
          var s = 0, n = 0;
          [c > 0 ? g[k - 1] : NaN, c < nx - 1 ? g[k + 1] : NaN,
           r > 0 ? g[k - nx] : NaN, r < ny - 1 ? g[k + nx] : NaN].forEach(function (q) {
            if (q === q) { s += q; n++; }
          });
          if (n) nxt[k] = s / n;
        }
      }
      g = nxt;
    }
    var yTop = yOf(maxLat), yBot = yOf(minLat);
    var S = 3, W = (nx - 1) * S + 1, H = Math.round(W * (yTop - yBot) / ((maxLon - minLon) * Math.PI / 180));
    var cv = D.createElement('canvas');
    cv.width = W; cv.height = H;
    var cx = cv.getContext('2d'), im = cx.createImageData(W, H), px = im.data;
    for (var y = 0; y < H; y++) {
      var lat = latOf(yTop - (y + 0.5) / H * (yTop - yBot));
      var fy = (lat - minLat) / d.d;
      var y0 = Math.max(0, Math.min(ny - 2, Math.floor(fy))), t = fy - y0;
      for (var x = 0; x < W; x++) {
        var x0 = Math.min(nx - 2, Math.floor(x / S)), u = x / S - x0, k0 = y0 * nx + x0;
        var v = (g[k0] * (1 - u) + g[k0 + 1] * u) * (1 - t) + (g[k0 + nx] * (1 - u) + g[k0 + nx + 1] * u) * t;
        if (v !== v) continue;
        var col = color(Math.min(1, v / hi)), p = (y * W + x) * 4;
        px[p] = col[0]; px[p + 1] = col[1]; px[p + 2] = col[2]; px[p + 3] = col[3];
      }
    }
    cx.putImageData(im, 0, 0);
    return { cv: cv, bounds: [[minLat, minLon], [maxLat, maxLon]] };
  }

  var FsleLayer = L.Layer.extend({
    onAdd: function (m) {
      this._map = m;
      if (!this._c) {
        this._c = D.createElement('canvas');
        this._c.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
        this._c.className = 'leaflet-zoom-animated';
      }
      m.getPane('overlayPane').appendChild(this._c);
      m.on('moveend resize', this._draw, this);
      m.on('zoomanim', this._anim, this);
      this._draw();
    },
    onRemove: function (m) {
      m.off('moveend resize', this._draw, this);
      m.off('zoomanim', this._anim, this);
      if (this._c.parentNode) this._c.parentNode.removeChild(this._c);
    },
    _anim: function (e) {
      if (!this._tl) return;
      var m = this._map;
      L.DomUtil.setTransform(this._c, m._latLngToNewLayerPoint(this._tl, e.zoom, e.center),
        m.getZoomScale(e.zoom, this._z));
    },
    _draw: function () {
      var m = this._map;
      if (!m || !img) return;
      var sz = m.getSize(), W = sz.x, H = sz.y;
      if (!(W > 0 && H > 0)) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2), c = this._c, x = c.getContext('2d');
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      c.style.width = W + 'px'; c.style.height = H + 'px';
      L.DomUtil.setPosition(c, m.containerPointToLayerPoint([0, 0]));
      this._tl = m.containerPointToLatLng([0, 0]);
      this._z = m.getZoom();
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      var b = img.bounds;
      var nw = m.latLngToContainerPoint([b[1][0], b[0][1]]);
      var se = m.latLngToContainerPoint([b[0][0], b[1][1]]);
      x.drawImage(img.cv, nw.x, nw.y, se.x - nw.x, se.y - nw.y);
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
    if (!img) img = render(data);
    if (!layer) layer = new FsleLayer();
    if (!map.hasLayer(layer)) layer.addTo(map);
    panel.innerHTML = '<div dir="rtl">الجبهات البحرية (FSLE) · نموذج حاسوبي · ' + data.date + '</div>' +
      '<div class="fsbar"></div><div class="ends"><span>0 هادئ</span><span>جبهة قوية ' + hi.toFixed(2) + ' /يوم</span></div>';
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
