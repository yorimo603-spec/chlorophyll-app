/* plankton.js (v3) — طبقة البلانكتون الحيواني (نموذج Copernicus) بتحديث يومي.
   تقرأ ملفات docs/zoo_latest.json و zoo_1..3.json وتظهر في قائمة الطبقات. */
(function () {
  'use strict';
  var D = document;
  var FILES = ['zoo_latest.json', 'zoo_1.json', 'zoo_2.json', 'zoo_3.json'];
  var LABELS = ['قبل 3 أيام', 'قبل يومين', 'أمس', 'اليوم']; // من اليسار إلى اليمين
  var OTHERS = ['mChl', 'mCur', 'mWav', 'mTemp', 'mWind'];
  var data = [null, null, null, null], imgs = [null, null, null, null];
  var lo = null, hi = null, on = false, cur = 3, layer = null, grace = 0, token = 0;

  var css = D.createElement('style');
  css.textContent =
    '#zpan{position:fixed;left:0;right:0;bottom:env(safe-area-inset-bottom,0px);z-index:1001;display:none;direction:ltr}' +
    '#zdays{display:flex;height:46px;box-shadow:0 -2px 8px rgba(0,0,0,.35)}' +
    '#zdays button{flex:1;border:0;border-radius:0;padding:0;background:#4a4a4a;color:#fff;font:inherit;font-size:15px;direction:rtl;-webkit-tap-highlight-color:transparent}' +
    '#zdays button.alt{background:#3a3a3a}' +
    '#zdays button.on{background:#d4980a;font-weight:600}' +
    '#zleg{position:relative;height:calc(52px + env(safe-area-inset-bottom,0px));overflow:hidden}' +
    '#zleg span{position:absolute;top:0;line-height:24px;font-size:13px;font-weight:600;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.8);white-space:nowrap}' +
    '#zleg .zt{top:24px;line-height:26px;left:0;right:0;text-align:center;font-size:12px;direction:rtl;pointer-events:none}' +
    'body.zp-open #lbtn{bottom:calc(116px + env(safe-area-inset-bottom,0px))!important}' +
    'body.zp-open .leaflet-bottom{bottom:calc(104px + env(safe-area-inset-bottom,0px))}';
  D.head.appendChild(css);

  var panel = D.createElement('div');
  panel.id = 'zpan';
  var seg = '';
  for (var i = 0; i < 4; i++) seg += '<button data-i="' + i + '" class="' + (i % 2 ? 'alt' : '') + '">' + LABELS[i] + '</button>';
  panel.innerHTML = '<div id="zdays">' + seg + '</div><div id="zleg"></div>';
  D.body.appendChild(panel);
  var legEl = D.getElementById('zleg');

  // زر مخفي تقرأ منه قائمة الطبقات حالة التفعيل
  var hidden = D.createElement('button');
  hidden.id = 'mPlk';
  hidden.style.display = 'none';
  D.body.appendChild(hidden);

  // بطاقة الطبقة في القائمة
  var grid = D.querySelector('#lpan .lg');
  if (grid) {
    var tile = D.createElement('button');
    tile.className = 'lc';
    tile.setAttribute('data-b', 'mPlk');
    tile.innerHTML = '<span class="lt" style="background:linear-gradient(135deg,#3c1a8c,#1f8a9c 50%,#c9d84a)"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="8" r="2.2"/><circle cx="15" cy="6" r="1.6"/><circle cx="17" cy="14" r="2.6"/><circle cx="8" cy="17" r="1.8"/><circle cx="12" cy="11" r="1.2"/></svg></span><span class="ln">البلانكتون</span>';
    tile.onclick = function () {
      setOn(!on);
      var lp = D.getElementById('lpan');
      if (lp) lp.classList.remove('open');
      D.body.classList.remove('lp-open');
    };
    grid.appendChild(tile);
  }

  function offOthers() {
    OTHERS.forEach(function (id) {
      var b = D.getElementById(id);
      if (b && b.className === 'on') b.click();
    });
  }

  function render(d) {
    var lats = d.lats, lons = d.lons, ny = lats.length, nx = lons.length;
    var asc = lats[0] < lats[ny - 1];
    var minLat = Math.min(lats[0], lats[ny - 1]), maxLat = Math.max(lats[0], lats[ny - 1]);
    var minLon = lons[0], maxLon = lons[nx - 1];
    var W = nx, yTop = merc(maxLat), yBot = merc(minLat);
    var H = Math.round(W * (yTop - yBot) / ((maxLon - minLon) * Math.PI / 180));
    var cv = D.createElement('canvas');
    cv.width = W; cv.height = H;
    var cx = cv.getContext('2d'), img = cx.createImageData(W, H), px = img.data;
    var span = hi - lo;
    // شبكة مع تمديد القيم قليلاً نحو الساحل ثم يُقصّ بقناع اليابسة الحقيقي
    var grid = new Float32Array(nx * ny);
    for (var gy = 0; gy < ny; gy++) {
      for (var gx = 0; gx < nx; gx++) {
        var gv = d.values[gy][gx];
        grid[gy * nx + gx] = (gv === null || gv === undefined) ? NaN : gv;
      }
    }
    for (var pass = 0; pass < 4; pass++) {
      var nxt = new Float32Array(grid);
      for (var yy2 = 0; yy2 < ny; yy2++) {
        for (var xx2 = 0; xx2 < nx; xx2++) {
          var ii = yy2 * nx + xx2;
          if (grid[ii] === grid[ii]) continue;
          var sm = 0, ct = 0;
          for (var oy = -1; oy <= 1; oy++) {
            var ay = yy2 + oy;
            if (ay < 0 || ay >= ny) continue;
            for (var ox = -1; ox <= 1; ox++) {
              var ax = xx2 + ox;
              if (ax < 0 || ax >= nx) continue;
              var q = grid[ay * nx + ax];
              if (q === q) { sm += q; ct++; }
            }
          }
          if (ct) nxt[ii] = sm / ct;
        }
      }
      grid = nxt;
    }
    for (var y = 0; y < H; y++) {
      var lat = invMerc(yTop - (y + 0.5) / H * (yTop - yBot));
      var fy = (asc ? (lat - minLat) : (maxLat - lat)) / (maxLat - minLat) * (ny - 1);
      var y0 = Math.floor(fy), ty = fy - y0;
      for (var x = 0; x < W; x++) {
        var s = 0, ws = 0;
        for (var dy = 0; dy < 2; dy++) {
          var yy = y0 + dy;
          if (yy < 0 || yy >= ny) continue;
          var v = grid[yy * nx + x];
          if (v !== v) continue;
          var w = dy ? ty : 1 - ty;
          s += v * w; ws += w;
        }
        if (ws < 0.3) continue;
        var t = (s / ws - lo) / span;
        t = t < 0 ? 0 : (t > 0.9999 ? 0.9999 : t);
        var c = colorAt(t), p = (y * W + x) * 4;
        px[p] = c[0]; px[p + 1] = c[1]; px[p + 2] = c[2]; px[p + 3] = 235;
      }
    }
    cx.putImageData(img, 0, 0);
    return { cv: cv, bounds: [[minLat, minLon], [maxLat, maxLon]] };
  }

  function setScale(d) {
    var a = [];
    d.values.forEach(function (r) { r.forEach(function (v) { if (v !== null) a.push(v); }); });
    a.sort(function (p, q) { return p - q; });
    if (a.length < 10) { lo = 0; hi = 1; return; }
    lo = a[Math.floor(a.length * 0.02)];
    hi = a[Math.floor(a.length * 0.98)];
    if (hi - lo < 0.01) hi = lo + 0.01;
  }

  var PlkLayer = L.Layer.extend({
    onAdd: function (m) {
      this._map = m;
      if (!this._c) {
        var c = D.createElement('canvas');
        c.style.position = 'absolute';
        c.style.left = '0';
        c.style.top = '0';
        c.style.pointerEvents = 'none';
        c.className = 'leaflet-zoom-animated';
        this._c = c;
        this._x = c.getContext('2d');
      }
      m.getPane('overlayPane').appendChild(this._c);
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
    setImg: function (i) { this._i = i; if (this._map) this._draw(); },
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
      if (!m || !this._i) return;
      var sz = m.getSize(), W = sz.x, H = sz.y;
      if (!(W > 0 && H > 0)) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2), c = this._c, x = this._x;
      var cw = Math.round(W * dpr), ch = Math.round(H * dpr);
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      c.style.width = W + 'px';
      c.style.height = H + 'px';
      L.DomUtil.setPosition(c, m.containerPointToLayerPoint([0, 0]));
      this._tl = m.containerPointToLatLng(L.point(0, 0));
      this._br = m.containerPointToLatLng(L.point(W, H));
      this._W = W;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, W, H);
      var b = this._i.bounds, cv = this._i.cv;
      var nw = m.latLngToContainerPoint([b[1][0], b[0][1]]);
      var se = m.latLngToContainerPoint([b[0][0], b[1][1]]);
      var dw = se.x - nw.x, dh = se.y - nw.y;
      if (dw > 0 && dh > 0) {
        var u0 = Math.max(0, -nw.x / dw), u1 = Math.min(1, (W - nw.x) / dw);
        var v0 = Math.max(0, -nw.y / dh), v1 = Math.min(1, (H - nw.y) / dh);
        if (u1 > u0 && v1 > v0) {
          x.imageSmoothingEnabled = true;
          x.drawImage(cv, u0 * cv.width, v0 * cv.height, (u1 - u0) * cv.width, (v1 - v0) * cv.height,
            nw.x + u0 * dw, nw.y + v0 * dh, (u1 - u0) * dw, (v1 - v0) * dh);
        }
      }
      // قص اليابسة بنفس طريقة الكلوروفيل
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

  function legend(date) {
    var parts = [];
    for (var k = 0; k <= 10; k++) {
      var c = colorAt(k / 10 * 0.9999);
      parts.push('rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ') ' + (k * 10) + '%');
    }
    var h = '<div style="position:absolute;inset:0;background:linear-gradient(to right,' + parts.join(',') + ')"></div>';
    h += '<span class="zt">البلانكتون الحيواني (ملي مول كربون/م³) · نموذج حاسوبي · ' + (date || '') + '</span>';
    var n = 4;
    for (var j = 0; j <= n; j++) {
      var v = lo + (hi - lo) * j / n;
      var st = j === 0 ? 'left:8px' : (j === n ? 'right:8px' : 'left:' + (j / n * 100) + '%;transform:translateX(-50%)');
      h += '<span style="' + st + '">' + v.toFixed(2) + '</span>';
    }
    legEl.innerHTML = h;
  }

  function mark() {
    var bs = panel.querySelectorAll('#zdays button');
    for (var i = 0; i < bs.length; i++) {
      bs[i].className = (i % 2 ? 'alt' : '') + (i === cur ? ' on' : '');
    }
  }

  function showDay(i) {
    cur = i; mark();
    var fi = 3 - i, my = ++token;
    function draw() {
      if (my !== token || !on) return;
      if (!imgs[fi]) imgs[fi] = render(data[fi]);
      if (!layer) layer = new PlkLayer();
      if (!map.hasLayer(layer)) layer.addTo(map);
      layer.setImg(imgs[fi]);
      legend(data[fi].date);
    }
    if (data[fi]) { draw(); return; }
    fetch(FILES[fi] + '?t=' + Date.now()).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      data[fi] = d;
      if (lo === null) setScale(d);
      draw();
    }).catch(function () {
      legEl.innerHTML = '<span class="zt">تعذّر تحميل البيانات</span>';
    });
  }

  function setOn(v) {
    if (v === on) return;
    on = v;
    hidden.className = v ? 'on' : '';
    panel.style.display = v ? 'block' : 'none';
    D.body.classList.toggle('zp-open', v);
    if (v) {
      offOthers();
      grace = Date.now() + 1500;
      showDay(cur);
    } else {
      token++;
      if (layer && map.hasLayer(layer)) map.removeLayer(layer);
    }
  }

  panel.querySelector('#zdays').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (b) showDay(+b.getAttribute('data-i'));
  });
  if (window.L && L.DomEvent) {
    L.DomEvent.disableClickPropagation(panel);
    L.DomEvent.disableScrollPropagation(panel);
  }

  // قراءة القيمة عند نقطة (يستعملها المؤشر في وسط الخريطة)
  window.PLK = {
    isOn: function () { return on; },
    at: function (lat, lng) {
      var d = data[3 - cur];
      if (!d) return null;
      var la = d.lats, lo = d.lons, ny = la.length, nx = lo.length;
      var iy = Math.round((lat - la[0]) / (la[ny - 1] - la[0]) * (ny - 1));
      var ix = Math.round((lng - lo[0]) / (lo[nx - 1] - lo[0]) * (nx - 1));
      if (iy < 0 || iy >= ny || ix < 0 || ix >= nx) return null;
      var v = d.values[iy][ix];
      return (v === null || v === undefined) ? null : v;
    }
  };

  // إذا فُعّلت طبقة أخرى من القائمة، تُغلق طبقة البلانكتون
  setInterval(function () {
    if (!on || Date.now() < grace) return;
    for (var i = 0; i < OTHERS.length; i++) {
      var b = D.getElementById(OTHERS[i]);
      if (b && b.className === 'on') { setOn(false); return; }
    }
  }, 400);
})();
