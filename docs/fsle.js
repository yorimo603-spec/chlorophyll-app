/* fsle.js (v3) — طبقة الجبهات والدوامات البحرية (FSLE) أمام الساحل الجزائري */
(function () {
  'use strict';
  var D = document;
  var OTHERS = ['mChl', 'mCur', 'mWav', 'mTemp', 'mWind'];
  var data = null, lines = null, hi = 1, on = false, layer = null, grace = 0;
  var COLORS = ['#7fe7ff', '#ffe14d', '#ff5a36']; // ضعيفة، متوسطة، قوية
  
  var css = D.createElement('style');
  css.textContent =
    '#fpan{position:fixed;left:0;right:0;bottom:0;z-index:1001;display:none;direction:ltr;color:#fff;font-size:13px;' +
    'padding:8px 12px calc(10px + env(safe-area-inset-bottom,0px));background:rgba(10,20,35,.9);text-align:center}' +
    '#fpan .fsbar{display:block!important;opacity:1!important;filter:none!important;height:14px!important;border-radius:7px;margin:6px 0;background:linear-gradient(to right,#7fe7ff,#ffe14d,#ff5a36)!important}' +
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

  // استخراج خطوط القمم (مراكز الجبهات) من الشبكة
  function ridges(d) {
    var nx = d.nx, ny = d.ny, g = new Float32Array(nx * ny), a = [], i, r, c, pass;
    var sea = new Uint8Array(nx * ny);
    for (i = 0; i < g.length; i++) {
      sea[i] = d.v[i] === null ? 0 : 1;
      g[i] = sea[i] ? d.v[i] : 0;
      if (sea[i] && d.v[i] > 0) a.push(d.v[i]);
    }
    a.sort(function (p, q) { return p - q; });
    if (!a.length) return [];
    var min = a[Math.floor(a.length * 0.80)];
    hi = Math.max(min * 1.5, a[Math.floor(a.length * 0.99)]);
    for (pass = 0; pass < 3; pass++) { // تنعيم خفيف
      var n = new Float32Array(g);
      for (r = 1; r < ny - 1; r++) for (c = 1; c < nx - 1; c++) {
        i = r * nx + c;
        n[i] = (4 * g[i] + 2 * (g[i - 1] + g[i + 1] + g[i - nx] + g[i + nx]) +
          g[i - nx - 1] + g[i - nx + 1] + g[i + nx - 1] + g[i + nx + 1]) / 16;
      }
      g = n;
    }
    var pt = new Array(nx * ny);
    for (r = 1; r < ny - 1; r++) for (c = 1; c < nx - 1; c++) {
      i = r * nx + c;
      var v = g[i];
      if (v < min || !sea[i]) continue;
      var gx = (g[i + 1] - g[i - 1]) / 2, gy = (g[i + nx] - g[i - nx]) / 2;
      var xx = g[i + 1] - 2 * v + g[i - 1], yy = g[i + nx] - 2 * v + g[i - nx];
      var xy = (g[i + nx + 1] - g[i + nx - 1] - g[i - nx + 1] + g[i - nx - 1]) / 4;
      var l = (xx + yy) / 2 - Math.sqrt((xx - yy) * (xx - yy) / 4 + xy * xy);
      if (l >= 0) continue;
      var ux = xy, uy = l - xx;
      if (Math.abs(ux) + Math.abs(uy) < 1e-9) { ux = xx < yy ? 1 : 0; uy = 1 - ux; }
      var len = Math.sqrt(ux * ux + uy * uy); ux /= len; uy /= len;
      var t = -(gx * ux + gy * uy) / l;
      if (Math.abs(t * ux) > 0.6 || Math.abs(t * uy) > 0.6) continue;
      pt[i] = { x: c + t * ux, y: r + t * uy, tx: -uy, ty: ux, v: v };
    }
    var segs = [], near = [1, nx - 1, nx, nx + 1, 2, nx - 2, nx + 2, 2 * nx - 1, 2 * nx, 2 * nx + 1];
    var deg = new Uint8Array(nx * ny), link = [];
    for (i = 0; i < pt.length; i++) {
      var p = pt[i];
      if (!p) continue;
      for (var k = 0; k < near.length; k++) {
        var q = pt[i + near[k]];
        if (!q) continue;
        var dx = q.x - p.x, dy = q.y - p.y, m = Math.sqrt(dx * dx + dy * dy);
        if (m > 2.3 || m < 0.05) continue;
        var cp = Math.abs(dx * p.tx + dy * p.ty) / m, cq = Math.abs(dx * q.tx + dy * q.ty) / m;
        if (cp > 0.8 && cq > 0.8) link.push([m, i, i + near[k]]);
      }
    }
    link.sort(function (u, w) { return u[0] - w[0]; });
    var par = new Int32Array(nx * ny);
    for (i = 0; i < par.length; i++) par[i] = i;
    function root(j) { while (par[j] !== j) { par[j] = par[par[j]]; j = par[j]; } return j; }
    link.forEach(function (e) {
      var A = e[1], B = e[2];
      if (deg[A] > 1 || deg[B] > 1 || root(A) === root(B)) return;
      deg[A]++; deg[B]++; par[root(A)] = root(B);
      segs.push([pt[A], pt[B], A]);
    });
    var size = {};
    segs.forEach(function (e) { var k = root(e[2]); size[k] = (size[k] || 0) + 1; });
    // حذف الخطوط القصيرة جداً
    return segs.filter(function (e) { return size[root(e[2])] >= 6; }).map(function (e) {
      var s = ((e[0].v + e[1].v) / 2 - min) / (hi - min);
      return [e[0].x, e[0].y, e[1].x, e[1].y, s > 0.6 ? 2 : (s > 0.25 ? 1 : 0)];
    });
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
      if (!m || !lines) return;
      var sz = m.getSize(), W = sz.x, H = sz.y;
      if (!(W > 0 && H > 0)) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2), c = this._c, x = c.getContext('2d');
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      c.style.width = W + 'px'; c.style.height = H + 'px';
      L.DomUtil.setPosition(c, m.containerPointToLayerPoint([0, 0]));
      this._tl = m.containerPointToLatLng(L.point(0, 0));
      this._br = m.containerPointToLatLng(L.point(W, H));
      this._W = W;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.lineCap = 'round';
      var width = Math.max(1.4, Math.min(3.5, (m.getZoom() - 5) * 0.7));
      function P(gx, gy) {
        return m.latLngToContainerPoint([data.lat0 + gy * data.d, data.lon0 + gx * data.d]);
      }
      var scr = lines.map(function (s) { return [P(s[0], s[1]), P(s[2], s[3]), s[4]]; });
      function stroke(level, color, w) {
        x.beginPath();
        scr.forEach(function (s) {
          if (level !== null && s[2] !== level) return;
          x.moveTo(s[0].x, s[0].y); x.lineTo(s[1].x, s[1].y);
        });
        x.strokeStyle = color; x.lineWidth = w; x.stroke();
      }
      stroke(null, 'rgba(0,15,40,.55)', width + 3); // ظل داكن للوضوح
      for (var k = 0; k < 3; k++) stroke(k, COLORS[k], width * (0.8 + k * 0.3));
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
    if (!lines) lines = ridges(data);
    if (!layer) layer = new FsleLayer();
    if (!map.hasLayer(layer)) layer.addTo(map);
    panel.innerHTML = '<div dir="rtl">الجبهات البحرية (FSLE) · نموذج حاسوبي · ' + data.date + '</div>' +
      '<div class="fsbar"></div><div class="ends"><span>ضعيفة</span><span>متوسطة</span><span>قوية</span></div>';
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
