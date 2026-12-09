var map = L.map('map', {maxZoom: 19, minZoom: 5}).setView([36.6, 3.0], 6);

var sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 19, maxNativeZoom: 17, attribution: 'Tiles © Esri'
}).addTo(map);

map.createPane('labels');
map.getPane('labels').style.zIndex = 650;
map.getPane('labels').style.pointerEvents = 'none';
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
  pane: 'labels', maxZoom: 19, maxNativeZoom: 17
}).addTo(map);

['bChl', 'bDepth', 'bPal', 'bShade', 'dtools', 'dlegend'].forEach(function (id) {
  var el = document.getElementById(id);
  if (el) el.style.display = 'none';
});

var chlLayer = null;
var data = null;
var bnd = null;
var chlBig = null;
var chlDz = null;
var genP = null;
var barCv = null;
var layersCtl = L.control.layers(null, null, {collapsed: true}).addTo(map);
document.getElementById('info').textContent = 'جاري التحميل...';

function getDepth(latlng) {
  var url = 'https://rest.emodnet-bathymetry.eu/depth_sample?geom=POINT(' + latlng.lng + '%20' + latlng.lat + ')';
  return fetch(url)
    .then(function (r) { return r.json(); })
    .then(function (j) {
      var v = null;
      if (typeof j === 'number') v = j;
      else if (j && typeof j.avg === 'number') v = j.avg;
      else if (j && typeof j.depth === 'number') v = j.depth;
      if (v === null || v >= 0) return '';
      return 'العمق: ' + Math.abs(Math.round(v)) + ' متر';
    })
    .catch(function () { return ''; });
}

var DIRS = ['الشمال', 'الشمال الشرقي', 'الشرق', 'الجنوب الشرقي', 'الجنوب', 'الجنوب الغربي', 'الغرب', 'الشمال الغربي'];
function dirName(deg) {
  if (typeof deg !== 'number') return '—';
  return DIRS[Math.round(deg / 45) % 8];
}
function num(v, d) {
  return (typeof v === 'number') ? v.toFixed(d) : '—';
}
function getJson(u) {
  return fetch(u).then(function (r) { return r.json(); }).catch(function () { return null; });
}
function getSea(latlng) {
  var la = latlng.lat.toFixed(4), lo = latlng.lng.toFixed(4);
  var mu = 'https://marine-api.open-meteo.com/v1/marine?latitude=' + la + '&longitude=' + lo +
    '&current=wave_height,wave_direction,wave_period&hourly=wave_height&forecast_days=2&timezone=auto';
  var wu = 'https://api.open-meteo.com/v1/forecast?latitude=' + la + '&longitude=' + lo +
    '&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=wind_speed_10m,wind_gusts_10m&wind_speed_unit=kn&forecast_days=2&timezone=auto';
  return Promise.all([getJson(mu), getJson(wu)]).then(function (r) {
    var m = r[0], w = r[1];
    var lines = [];
    var wc = w && w.current, mc = m && m.current;
    if (wc) {
      lines.push('الرياح: ' + num(wc.wind_speed_10m, 0) + ' عقدة (هبات ' + num(wc.wind_gusts_10m, 0) + ') من ' + dirName(wc.wind_direction_10m));
    }
    if (mc && typeof mc.wave_height === 'number') {
      lines.push('الموج: ' + num(mc.wave_height, 1) + ' م، الفترة ' + num(mc.wave_period, 0) + ' ث، من ' + dirName(mc.wave_direction));
    }
    if (wc && w.hourly && w.hourly.time) {
      var times = w.hourly.time, start = 0;
      while (start < times.length && times[start] <= wc.time) start++;
      var fc = [];
      for (var k = 2; k <= 11; k += 3) {
        var i = start + k;
        if (i >= times.length) break;
        var wh = (m && m.hourly && m.hourly.wave_height) ? m.hourly.wave_height[i] : null;
        fc.push(times[i].substr(11, 5) + ' → رياح ' + num(w.hourly.wind_speed_10m[i], 0) + ' عقدة' +
          (typeof wh === 'number' ? '، موج ' + num(wh, 1) + ' م' : ''));
      }
      if (fc.length) lines.push('<b>الساعات القادمة:</b><br>' + fc.join('<br>'));
    }
    return lines.join('<br>');
  });
}

function updateUi() {
  var chlOn = chlLayer && map.hasLayer(chlLayer);
  document.getElementById('legend').style.display = chlOn ? 'block' : 'none';
  var bar = document.getElementById('bar');
  if (barCv) barCv.style.display = chlOn ? 'block' : 'none';
  if (bar && chlOn) bar.style.background = 'none';
}
map.on('overlayadd', function (e) {
  updateUi();
});
map.on('overlayremove', updateUi);

/* ===== ألوان مثل TimeZero ===== */
var STOPS = [
  [0.00, [60, 15, 140]],
  [0.10, [25, 25, 190]],
  [0.22, [0, 70, 235]],
  [0.31, [50, 150, 255]],
  [0.40, [0, 225, 240]],
  [0.50, [40, 205, 60]],
  [0.60, [170, 225, 15]],
  [0.68, [255, 225, 0]],
  [0.78, [255, 140, 0]],
  [0.90, [235, 50, 30]],
  [1.00, [215, 20, 45]]
];

var FIX_MIN = 0.05;
var FIX_MAX = 5;
var LMIN = Math.log10(FIX_MIN), LMAX = Math.log10(FIX_MAX);

/* المقياس التلقائي الخطي مثل TimeZero: من أدنى إلى أعلى قيمة ظاهرة.
   AMIN/AMAX بصيغة log10 للتوافق مع model.js */
var AMIN = LMIN, AMAX = LMAX;
var VMIN = FIX_MIN, VMAX = FIX_MAX;

/* قص القيم المتطرفة: 0 = أدنى وأعلى قيمة فعلية.
   إذا بدت الخريطة زرقاء جداً بسبب قيمة شاذة جرّب 0.01 (اكتبها بأرقام إنجليزية ونقطة) */
var TRIM = 0;

/* حدود القيم المعقولة (تُتجاهل القيم خارجها عند حساب المقياس) */
var LCAP = Math.log10(5);
var LFLOOR = Math.log10(0.005);

var FILL_M = 8000;
var FILL_MIN_PX = 40;
var FILL_MAX_PX = 300;
var BLUR_PX = 4;

/* دمج ناعم بين طبقة الجزائر (دقة عالية) والطبقة العامة: عرض التدرج بالبكسل.
   رقم أكبر = دمج أنعم (وأبطأ قليلاً) */
var FEATHER_PX = 28;

function colorAt(t) {
  t = Math.max(0, Math.min(1, t));
  for (var i = 1; i < STOPS.length; i++) {
    if (t <= STOPS[i][0]) {
      var a0 = STOPS[i - 1], b0 = STOPS[i];
      var u = (t - a0[0]) / (b0[0] - a0[0]);
      return [
        a0[1][0] + (b0[1][0] - a0[1][0]) * u,
        a0[1][1] + (b0[1][1] - a0[1][1]) * u,
        a0[1][2] + (b0[1][2] - a0[1][2]) * u
      ];
    }
  }
  return STOPS[STOPS.length - 1][1];
}

var LUT = [];
for (var li = 0; li < 256; li++) {
  var lc = colorAt(li / 255 * 0.9999);
  LUT.push([Math.round(lc[0]), Math.round(lc[1]), Math.round(lc[2])]);
}

/* شريط الألوان يُرسم في canvas حتى لا يسودّ في وضع الظلام الإجباري */
(function () {
  var bar = document.getElementById('bar');
  if (!bar) return;
  var cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 1;
  var cx = cv.getContext('2d');
  var im = cx.createImageData(256, 1);
  for (var q = 0; q < 256; q++) {
    var cc = colorAt(q / 255);
    im.data[q * 4] = Math.round(cc[0]);
    im.data[q * 4 + 1] = Math.round(cc[1]);
    im.data[q * 4 + 2] = Math.round(cc[2]);
    im.data[q * 4 + 3] = 255;
  }
  cx.putImageData(im, 0, 0);
  cv.style.cssText = 'width:100%;height:100%;display:block;border-radius:inherit';
  bar.appendChild(cv);
  barCv = cv;
})();

function fmtNum(l) {
  var v = Math.pow(10, l);
  return v < 10 ? v.toFixed(2) : v.toFixed(1);
}
function setLegendNums(lo, hi) {
  var nm = document.getElementById('nums');
  if (nm) {
    nm.innerHTML = '<span>' + fmtNum(lo) + '</span><span>' + fmtNum(hi) + '</span>';
  }
}
setLegendNums(AMIN, AMAX);

function merc(lat) {
  var s = Math.sin(lat * Math.PI / 180);
  return Math.log((1 + s) / (1 - s)) / 2;
}
function invMerc(y) {
  return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;
}

function fillCoast(src, nx, ny, passes) {
  var cur = src;
  for (var p = 0; p < passes; p++) {
    var nxt = new Float32Array(cur);
    for (var y = 0; y < ny; y++) {
      for (var x = 0; x < nx; x++) {
        var i = y * nx + x;
        if (cur[i] === cur[i]) continue;
        var sum = 0, cnt = 0;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = y + dy;
          if (yy < 0 || yy >= ny) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = x + dx;
            if (xx < 0 || xx >= nx) continue;
            var v = cur[yy * nx + xx];
            if (v !== v) continue;
            sum += v; cnt++;
          }
        }
        if (cnt > 0) nxt[i] = sum / cnt;
      }
    }
    cur = nxt;
  }
  return cur;
}

function prep(d, passes) {
  var ny = d.lats.length, nx = d.lons.length;
  var latAsc = d.lats[0] < d.lats[ny - 1];
  var minLat = Math.min.apply(null, d.lats), maxLat = Math.max.apply(null, d.lats);
  var minLon = Math.min.apply(null, d.lons), maxLon = Math.max.apply(null, d.lons);
  var grid = new Float32Array(nx * ny);
  var ageGrid = new Float32Array(nx * ny);
  var hasAge = !!d.age;
  for (var r = 0; r < ny; r++) {
    var di = latAsc ? ny - 1 - r : r;
    for (var c = 0; c < nx; c++) {
      var v = d.values[di][c];
      grid[r * nx + c] = (v === null || v === undefined || v <= 0) ? NaN : Math.log10(v);
      var a = hasAge ? d.age[di][c] : null;
      ageGrid[r * nx + c] = (a === null || a === undefined) ? NaN : a;
    }
  }
  grid = fillCoast(grid, nx, ny, passes);
  return {
    d: d, nx: nx, ny: ny, grid: grid, ageGrid: ageGrid, hasAge: hasAge,
    bnd: {minLat: minLat, maxLat: maxLat, minLon: minLon, maxLon: maxLon}
  };
}

/* (للتوافق مع model.js) */
function render(p, scale) {
  var nx = p.nx, ny = p.ny, grid = p.grid, ageGrid = p.ageGrid, b = p.bnd;
  var W = nx * scale;
  var yTop = merc(b.maxLat), yBot = merc(b.minLat);
  var H = Math.round(W * (yTop - yBot) / ((b.maxLon - b.minLon) * Math.PI / 180));
  var big = document.createElement('canvas');
  big.width = W; big.height = H;
  var bctx = big.getContext('2d');
  var img = bctx.createImageData(W, H);

  for (var y = 0; y < H; y++) {
    var ym = yTop - (y + 0.5) / H * (yTop - yBot);
    var lat = invMerc(ym);
    var fy = (b.maxLat - lat) / (b.maxLat - b.minLat) * (ny - 1);
    var y0 = Math.floor(fy), ty = fy - y0;
    for (var x = 0; x < W; x++) {
      var fx = (x + 0.5) / W * (nx - 1);
      var x0 = Math.floor(fx), tx = fx - x0;
      var sum = 0, wsum = 0;
      for (var dy = 0; dy < 2; dy++) {
        var yy = y0 + dy;
        if (yy < 0 || yy >= ny) continue;
        for (var dx = 0; dx < 2; dx++) {
          var xx = x0 + dx;
          if (xx < 0 || xx >= nx) continue;
          var g = grid[yy * nx + xx];
          if (g !== g) continue;
          var w = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty);
          sum += g * w; wsum += w;
        }
      }
      if (wsum < 0.5) continue;
      var t = (sum / wsum - LMIN) / (LMAX - LMIN);
      t = Math.max(0, Math.min(0.9999, t));
      var col2 = colorAt(t);
      var alpha = 245;
      if (p.hasAge) {
        var ry = Math.min(ny - 1, Math.max(0, Math.round(fy)));
        var rx = Math.min(nx - 1, Math.max(0, Math.round(fx)));
        var ag = ageGrid[ry * nx + rx];
        if (ag !== ag) ag = 2;
        alpha = 245 - 15 * Math.min(ag, 4);
      }
      var pp = (y * W + x) * 4;
      img.data[pp] = col2[0];
      img.data[pp + 1] = col2[1];
      img.data[pp + 2] = col2[2];
      img.data[pp + 3] = alpha;
    }
  }
  bctx.putImageData(img, 0, 0);
  return big;
}

/* (للتوافق) */
var ChlLayer = L.Layer.extend({
  onAdd: function (m) {
    this._map = m;
    if (!this._c) {
      var c = document.createElement('canvas');
      c.style.position = 'absolute';
      c.style.left = '0';
      c.style.top = '0';
      c.style.pointerEvents = 'none';
      this._c = c;
      this._x = c.getContext('2d');
    }
    m.getPane('overlayPane').appendChild(this._c);
    m.on('moveend resize zoomend', this._draw, this);
    m.on('zoomstart', this._hide, this);
    this._draw();
  },
  onRemove: function (m) {
    m.off('moveend resize zoomend', this._draw, this);
    m.off('zoomstart', this._hide, this);
    if (this._c.parentNode) this._c.parentNode.removeChild(this._c);
  },
  _hide: function () {
    this._c.style.visibility = 'hidden';
  },
  _img: function (x, m, W, H, canvas, b) {
    var nw = m.latLngToContainerPoint([b.maxLat, b.minLon]);
    var se = m.latLngToContainerPoint([b.minLat, b.maxLon]);
    var dw = se.x - nw.x, dh = se.y - nw.y;
    if (!(dw > 0 && dh > 0)) return;
    var u0 = Math.max(0, (0 - nw.x) / dw), u1 = Math.min(1, (W - nw.x) / dw);
    var v0 = Math.max(0, (0 - nw.y) / dh), v1 = Math.min(1, (H - nw.y) / dh);
    if (u1 > u0 && v1 > v0) {
      x.imageSmoothingEnabled = true;
      x.drawImage(canvas,
        u0 * canvas.width, v0 * canvas.height,
        (u1 - u0) * canvas.width, (v1 - v0) * canvas.height,
        nw.x + u0 * dw, nw.y + v0 * dh,
        (u1 - u0) * dw, (v1 - v0) * dh);
    }
  },
  _draw: function () {
    var m = this._map;
    if (!m || !chlBig || !bnd) return;
    var sz = m.getSize(), W = sz.x, H = sz.y;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var c = this._c, x = this._x;
    var cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    c.style.width = W + 'px';
    c.style.height = H + 'px';
    L.DomUtil.setPosition(c, m.containerPointToLayerPoint([0, 0]));
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    this._img(x, m, W, H, chlBig, bnd);
    if (chlDz) {
      var b2 = chlDz.bnd;
      var p1 = m.latLngToContainerPoint([b2.maxLat, b2.minLon]);
      var p2 = m.latLngToContainerPoint([b2.minLat, b2.maxLon]);
      x.clearRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      this._img(x, m, W, H, chlDz.canvas, b2);
    }
    if (window.LAND && LAND.ready()) LAND.clip(x, m, W, H);
    c.style.visibility = 'visible';
  }
});

function samp(p, lat, lon, out) {
  var b = p.bnd;
  if (lat < b.minLat || lat > b.maxLat || lon < b.minLon || lon > b.maxLon) return -1;
  var nx = p.nx, ny = p.ny, grid = p.grid;
  var fy = (b.maxLat - lat) / (b.maxLat - b.minLat) * (ny - 1);
  var fx = (lon - b.minLon) / (b.maxLon - b.minLon) * (nx - 1);
  var y0 = Math.floor(fy), x0 = Math.floor(fx);
  var ty = fy - y0, tx = fx - x0;
  var sum = 0, wsum = 0;
  for (var dy = 0; dy < 2; dy++) {
    var yy = y0 + dy;
    if (yy < 0 || yy >= ny) continue;
    for (var dx = 0; dx < 2; dx++) {
      var xx = x0 + dx;
      if (xx < 0 || xx >= nx) continue;
      var g = grid[yy * nx + xx];
      if (g !== g) continue;
      var w = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty);
      sum += g * w; wsum += w;
    }
  }
  if (wsum < 0.5) return 0;
  out[0] = sum / wsum;
  var ag = 0;
  if (p.hasAge) {
    var ry = Math.min(ny - 1, Math.max(0, Math.round(fy)));
    var rx = Math.min(nx - 1, Math.max(0, Math.round(fx)));
    ag = p.ageGrid[ry * nx + rx];
    if (ag !== ag) ag = 2;
  }
  out[1] = ag;
  return 1;
}

/* تمويه صندوقي سريع (أفقي ثم عمودي) — يُستعمل لعمل حواف ناعمة عند دمج الطبقتين */
function boxBlur(src, W, H, r) {
  var tmp = new Float32Array(W * H);
  var out = new Float32Array(W * H);
  var P = new Float32Array(Math.max(W, H) + 1);
  var x, y, x0, x1, y0, y1, row;
  for (y = 0; y < H; y++) {
    row = y * W;
    P[0] = 0;
    for (x = 0; x < W; x++) P[x + 1] = P[x] + src[row + x];
    for (x = 0; x < W; x++) {
      x0 = x - r; if (x0 < 0) x0 = 0;
      x1 = x + r; if (x1 > W - 1) x1 = W - 1;
      tmp[row + x] = (P[x1 + 1] - P[x0]) / (x1 - x0 + 1);
    }
  }
  for (x = 0; x < W; x++) {
    P[0] = 0;
    for (y = 0; y < H; y++) P[y + 1] = P[y] + tmp[y * W + x];
    for (y = 0; y < H; y++) {
      y0 = y - r; if (y0 < 0) y0 = 0;
      y1 = y + r; if (y1 > H - 1) y1 = H - 1;
      out[y * W + x] = (P[y1 + 1] - P[y0]) / (y1 - y0 + 1);
    }
  }
  return out;
}

function sweep(d, v, a, sea, W, H, R) {
  var i, j, x, y, nd;
  for (var pass = 0; pass < 2; pass++) {
    for (y = 0; y < H; y++) {
      var row = y * W;
      for (x = 1; x < W; x++) {
        i = row + x; j = i - 1; nd = d[j] + 1;
        if (nd < d[i] && nd <= R && (!sea || sea[i])) { d[i] = nd; if (v) { v[i] = v[j]; a[i] = a[j]; } }
      }
      for (x = W - 2; x >= 0; x--) {
        i = row + x; j = i + 1; nd = d[j] + 1;
        if (nd < d[i] && nd <= R && (!sea || sea[i])) { d[i] = nd; if (v) { v[i] = v[j]; a[i] = a[j]; } }
      }
    }
    for (x = 0; x < W; x++) {
      for (y = 1; y < H; y++) {
        i = y * W + x; j = i - W; nd = d[j] + 1;
        if (nd < d[i] && nd <= R && (!sea || sea[i])) { d[i] = nd; if (v) { v[i] = v[j]; a[i] = a[j]; } }
      }
      for (y = H - 2; y >= 0; y--) {
        i = y * W + x; j = i + W; nd = d[j] + 1;
        if (nd < d[i] && nd <= R && (!sea || sea[i])) { d[i] = nd; if (v) { v[i] = v[j]; a[i] = a[j]; } }
      }
    }
  }
}

/* ملاحظة: لا نسمّي أي خاصية "_off" لأن Leaflet يستعملها داخلياً (this._off) */
var AutoChlLayer = L.Layer.extend({
  onAdd: function (m) {
    this._map = m;
    if (!this._c) {
      var c = document.createElement('canvas');
      c.style.position = 'absolute';
      c.style.left = '0';
      c.style.top = '0';
      c.style.pointerEvents = 'none';
      c.className = 'leaflet-zoom-animated';
      this._c = c;
      this._x = c.getContext('2d');
      this._offc = document.createElement('canvas');
      this._mk = document.createElement('canvas');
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
  /* أثناء التقريب (بالإصبعين أو الأزرار) لا نخفي الطبقة: نكبّر الصورة الحالية مؤقتاً
     ثم تُعاد الدقة الكاملة عند رفع اليد */
  _place: function (fn) {
    if (!this._tl || !this._br || !this._W) return;
    var nw = fn(this._tl), se = fn(this._br);
    var sc = (se.x - nw.x) / this._W;
    if (!(sc > 0)) return;
    L.DomUtil.setTransform(this._c, nw, sc);
  },
  _onZoom: function () {
    var m = this._map;
    this._place(function (ll) { return m.latLngToLayerPoint(ll); });
  },
  _onZoomAnim: function (e) {
    var m = this._map;
    this._place(function (ll) { return m._latLngToNewLayerPoint(ll, e.zoom, e.center); });
  },
  _sea: function (W, H) {
    if (!(window.LAND && LAND.ready())) return null;
    var mk = this._mk;
    if (mk.width !== W || mk.height !== H) { mk.width = W; mk.height = H; }
    var mx = mk.getContext('2d');
    mx.setTransform(1, 0, 0, 1, 0, 0);
    mx.clearRect(0, 0, W, H);
    mx.fillStyle = '#000';
    mx.fillRect(0, 0, W, H);
    LAND.clip(mx, this._map, W, H);
    var id = mx.getImageData(0, 0, W, H).data;
    var s = new Uint8Array(W * H);
    for (var k = 0; k < s.length; k++) s[k] = id[k * 4 + 3] > 128 ? 1 : 0;
    return s;
  },
  _draw: function () {
    var m = this._map;
    if (!m || !genP) return;
    var sz = m.getSize(), W = sz.x, H = sz.y;
    if (!(W > 0 && H > 0)) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var c = this._c, x = this._x, off = this._offc;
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

    var lons = new Float64Array(W), lats = new Float64Array(H);
    for (var i = 0; i < W; i++) lons[i] = m.containerPointToLatLng(L.point(i + 0.5, 0)).lng;
    for (var j = 0; j < H; j++) lats[j] = m.containerPointToLatLng(L.point(0, j + 0.5)).lat;

    var N0 = W * H;
    var vals = new Float32Array(N0);
    var ages = new Float32Array(N0);
    var vG = new Float32Array(N0), aG = new Float32Array(N0);
    var vD = new Float32Array(N0), aD = new Float32Array(N0);
    var okD = new Float32Array(N0);
    var out = [0, 0];
    var count = 0;
    var anyD = false;
    for (var y = 0; y < H; y++) {
      var lat = lats[y];
      for (var xx = 0; xx < W; xx++) {
        var k = y * W + xx;
        var lon = lons[xx];
        var rD = -1;
        if (chlDz) rD = samp(chlDz.p, lat, lon, out);
        if (rD === 1) {
          vD[k] = out[0]; aD[k] = out[1]; okD[k] = 1; anyD = true;
        } else {
          vD[k] = NaN; okD[k] = 0;
        }
        var rG = samp(genP, lat, lon, out);
        if (rG === 1) {
          vG[k] = out[0]; aG[k] = out[1];
        } else {
          vG[k] = NaN;
        }
      }
    }

    /* دمج ناعم: قرب حدود طبقة الجزائر (أو حيث تنقصها قياسات) ننتقل تدريجياً إلى الطبقة العامة */
    var soft = anyD ? boxBlur(okD, W, H, FEATHER_PX) : null;
    for (var q0 = 0; q0 < N0; q0++) {
      var hasD = vD[q0] === vD[q0];
      var hasG = vG[q0] === vG[q0];
      if (hasD && hasG) {
        var aw = (soft[q0] - 0.5) * 2;
        if (aw < 0) aw = 0;
        if (aw > 1) aw = 1;
        aw = aw * aw * (3 - 2 * aw);
        vals[q0] = aw * vD[q0] + (1 - aw) * vG[q0];
        ages[q0] = aw > 0.5 ? aD[q0] : aG[q0];
        count++;
      } else if (hasD) {
        vals[q0] = vD[q0]; ages[q0] = aD[q0]; count++;
      } else if (hasG) {
        vals[q0] = vG[q0]; ages[q0] = aG[q0]; count++;
      } else {
        vals[q0] = NaN;
      }
    }

    /* المقياس التلقائي الخطي: أدنى وأعلى قياس حقيقي معقول ظاهر (قبل ملء الساحل) */
    if (count > 50) {
      var lmin = 1e9, lmax = -1e9;
      var stride = Math.max(1, Math.floor(count / 20000));
      var smp = [];
      var n = 0;
      for (var q = 0; q < vals.length; q++) {
        var vv = vals[q];
        if (vv === vv && vv <= LCAP && vv >= LFLOOR) {
          if (vv < lmin) lmin = vv;
          if (vv > lmax) lmax = vv;
          if (TRIM > 0 && n % stride === 0) smp.push(vv);
          n++;
        }
      }
      if (n > 20) {
        var lo = lmin, hi = lmax;
        if (TRIM > 0 && smp.length > 10) {
          var s = Float32Array.from(smp).sort();
          lo = s[Math.floor(TRIM * (s.length - 1))];
          hi = s[Math.floor((1 - TRIM) * (s.length - 1))];
        }
        VMIN = Math.pow(10, lo);
        VMAX = Math.pow(10, hi);
        if (VMAX - VMIN < 0.02) {
          var mid = (VMAX + VMIN) / 2;
          VMIN = Math.max(0.001, mid - 0.01);
          VMAX = mid + 0.01;
        }
        AMIN = Math.log10(VMIN);
        AMAX = Math.log10(VMAX);
      }
    }
    setLegendNums(AMIN, AMAX);

    var cLat = m.getCenter().lat;
    var mpp = 156543.03 * Math.cos(cLat * Math.PI / 180) / Math.pow(2, m.getZoom());
    var fillPx = Math.round(Math.max(FILL_MIN_PX, Math.min(FILL_MAX_PX, FILL_M / mpp)));

    var sea = this._sea(W, H);
    if (sea) {
      var N = W * H;
      var dd = new Float32Array(N), dl = new Float32Array(N), emp = new Uint8Array(N);
      for (var e = 0; e < N; e++) {
        emp[e] = (vals[e] !== vals[e]) ? 1 : 0;
        dd[e] = emp[e] ? 1e9 : 0;
        dl[e] = sea[e] ? 1e9 : 0;
      }
      sweep(dl, null, null, null, W, H, fillPx);
      sweep(dd, vals, ages, sea, W, H, fillPx);
      for (var e2 = 0; e2 < N; e2++) {
        if (emp[e2] && vals[e2] === vals[e2] && dl[e2] > fillPx) vals[e2] = NaN;
      }
    }

    if (off.width !== W || off.height !== H) { off.width = W; off.height = H; }
    var octx = off.getContext('2d');
    var img = octx.createImageData(W, H);
    var span = VMAX - VMIN;
    for (var p = 0; p < vals.length; p++) {
      var v = vals[p];
      if (v !== v) continue;
      var t = (Math.pow(10, v) - VMIN) / span;
      if (t < 0) t = 0;
      if (t > 1) t = 1;
      var col = LUT[(t * 255) | 0];
      var pp = p * 4;
      img.data[pp] = col[0];
      img.data[pp + 1] = col[1];
      img.data[pp + 2] = col[2];
      img.data[pp + 3] = 245 - 15 * Math.min(ages[p], 4);
    }
    octx.putImageData(img, 0, 0);
    x.imageSmoothingEnabled = true;
    if ('filter' in x) x.filter = 'blur(' + BLUR_PX + 'px)';
    x.drawImage(off, 0, 0, W, H);
    if ('filter' in x) x.filter = 'none';

    if (window.LAND && LAND.ready()) LAND.clip(x, m, W, H);
    c.style.visibility = 'visible';
  }
});

if (window.LAND) {
  LAND.load(function () {
    if (chlLayer && map.hasLayer(chlLayer)) chlLayer._draw();
  });
}

function recAt(p, ll) {
  var d = p.d, b = p.bnd;
  var ny = d.lats.length, nx = d.lons.length;
  var latAsc = d.lats[0] < d.lats[ny - 1];
  var f = (ll.lat - b.minLat) / (b.maxLat - b.minLat);
  var g2 = (ll.lng - b.minLon) / (b.maxLon - b.minLon);
  if (f < 0 || f > 1 || g2 < 0 || g2 > 1) return undefined;
  var k = Math.round(f * (ny - 1));
  var i2 = latAsc ? k : ny - 1 - k;
  var j2 = Math.round(g2 * (nx - 1));
  var v = d.values[i2][j2];
  var a = (d.age && d.age[i2] !== undefined) ? d.age[i2][j2] : null;
  return {v: v, a: (typeof a === 'number') ? a : null, d: d};
}

function ageText(a) {
  if (a === 0) return 'آخر يوم متاح';
  if (a === 1) return 'قبل يوم';
  if (a === 2) return 'قبل يومين';
  return 'قبل ' + a + ' أيام';
}

function dateMinus(dateStr, days) {
  var t = new Date(dateStr + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() - days);
  return t.toISOString().substr(0, 10);
}

map.on('click', function (e) {
  var txt = '';
  if (chlLayer && map.hasLayer(chlLayer) && data && bnd) {
    var rec;
    if (chlDz) rec = recAt({d: chlDz.d, bnd: chlDz.bnd}, e.latlng);
    if (!rec || rec.v === null || rec.v === undefined) {
      var r2 = recAt({d: data, bnd: bnd}, e.latlng);
      if (r2) rec = r2;
    }
    if (!rec) {
      txt = 'خارج منطقة بيانات الكلوروفيل';
    } else if (rec.v === null || rec.v === undefined) {
      txt = 'لا توجد قياسات كلوروفيل هنا' + (data.days ? ' خلال آخر ' + data.days + ' أيام' : '') + ' (غيوم أو يابسة)';
    } else {
      txt = 'الكلوروفيل: ' + rec.v + ' ملغ/م³';
      if (rec.a !== null && rec.d && rec.d.date) {
        txt += '<br>عمر القياس: ' + ageText(rec.a) + ' (' + dateMinus(rec.d.date, rec.a) + ')';
      }
    }
  }
  var popup = L.popup({maxWidth: 270}).setLatLng(e.latlng).setContent((txt || '') + (txt ? '<br>' : '') + 'جاري تحميل المعلومات...').openOn(map);
  Promise.all([getDepth(e.latlng), getSea(e.latlng)]).then(function (res) {
    var parts2 = [];
    if (txt) parts2.push(txt);
    if (res[0]) parts2.push(res[0]);
    if (res[1]) parts2.push(res[1]);
    if (!parts2.length) parts2.push('المعلومات غير متوفرة هنا');
    popup.setContent(parts2.join('<br>'));
  });
});

fetch('chl_latest.json?' + Date.now())
  .then(function (r) { return r.json(); })
  .then(function (d) {
    data = d;
    var p = prep(d, 3);
    genP = p;
    bnd = p.bnd;

    chlLayer = new AutoChlLayer().addTo(map);
    layersCtl.addOverlay(chlLayer, 'الكلوروفيل');
    document.getElementById('info').innerHTML =
      'الكلوروفيل في البحر المتوسط (قياسات حقيقية)<br>آخر يوم: ' + d.date +
      (d.days ? '<br>مدمج من آخر ' + d.days + ' أيام' : '');
    map.fitBounds([[34.8, -3.0], [38.5, 9.5]]);
    updateUi();

    fetch('chl_dz.json?' + Date.now())
      .then(function (r) { return r.json(); })
      .then(function (d2) {
        var p2 = prep(d2, 4);
        chlDz = {d: d2, bnd: p2.bnd, p: p2};
        if (chlLayer && map.hasLayer(chlLayer)) chlLayer._draw();
      })
      .catch(function () {});
  })
  .catch(function () {
    document.getElementById('info').textContent = 'تعذر تحميل بيانات الكلوروفيل';
  });
