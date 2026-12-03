/* ===== تهيئة الخريطة ===== */
var map = L.map('map', {
  maxZoom: 19,
  minZoom: 5,
  preferCanvas: true
}).setView([36.6, 3.0], 6);

L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 19,
  maxNativeZoom: 17,
  attribution: 'Tiles &copy; Esri'
}).addTo(map);

map.createPane('labels');
map.getPane('labels').style.zIndex = 650;
map.getPane('labels').style.pointerEvents = 'none';

L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
  pane: 'labels',
  maxZoom: 19,
  maxNativeZoom: 17
}).addTo(map);

/* إخفاء عناصر الأعماق القديمة إن وجدت */
['bChl', 'bDepth', 'bPal', 'bShade', 'dtools', 'dlegend'].forEach(function (id) {
  var el = document.getElementById(id);
  if (el) el.style.display = 'none';
});

/* ===== حالة التطبيق ===== */
var state = {
  chlLayer: null,
  data: null,
  bnd: null,
  chlBig: null
};

var layersCtl = L.control.layers(null, null, { collapsed: true }).addTo(map);

function setInfo(html, isHtml) {
  var el = document.getElementById('info');
  if (!el) return;
  if (isHtml) el.innerHTML = html;
  else el.textContent = html;
}

setInfo('جاري التحميل...', false);

/* ===== أدوات مساعدة للشبكة والشبكات الجغرافية ===== */
function fetchWithTimeout(url, timeoutMs) {
  timeoutMs = timeoutMs || 8000;
  var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var timer = null;
  var opts = controller ? { signal: controller.signal } : {};

  if (controller) {
    timer = setTimeout(function () {
      controller.abort();
    }, timeoutMs);
  }

  return fetch(url, opts)
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .catch(function () {
      return null;
    })
    .finally(function () {
      if (timer) clearTimeout(timer);
    });
}

function merc(lat) {
  var clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  var s = Math.sin(clamped * Math.PI / 180);
  return Math.log((1 + s) / (1 - s)) / 2;
}

function invMerc(y) {
  return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function isNum(v) {
  return typeof v === 'number' && isFinite(v);
}

/* ===== الأعماق (EMODnet) ===== */
function getDepth(latlng) {
  var url = 'https://rest.emodnet-bathymetry.eu/depth_sample?geom=POINT(' +
    encodeURIComponent(latlng.lng.toFixed(5) + ' ' + latlng.lat.toFixed(5)) + ')';

  return fetchWithTimeout(url, 7000).then(function (j) {
    var v = null;
    if (isNum(j)) v = j;
    else if (j && isNum(j.avg)) v = j.avg;
    else if (j && isNum(j.depth)) v = j.depth;

    if (v === null || v >= 0) return '';
    return 'العمق: ' + Math.abs(Math.round(v)) + ' متر';
  });
}

/* ===== الرياح والأمواج (Open-Meteo) ===== */
var DIRS = [
  'الشمال', 'الشمال الشرقي', 'الشرق', 'الجنوب الشرقي',
  'الجنوب', 'الجنوب الغربي', 'الغرب', 'الشمال الغربي'
];

function dirName(deg) {
  if (!isNum(deg)) return '—';
  var norm = ((deg % 360) + 360) % 360;
  return DIRS[Math.round(norm / 45) % 8];
}

function fmtNum(v, d) {
  return isNum(v) ? v.toFixed(d) : '—';
}

function getSea(latlng) {
  var la = latlng.lat.toFixed(4);
  var lo = latlng.lng.toFixed(4);

  var mu = 'https://marine-api.open-meteo.com/v1/marine?latitude=' + la + '&longitude=' + lo +
    '&current=wave_height,wave_direction,wave_period&hourly=wave_height&forecast_days=2&timezone=auto';

  var wu = 'https://api.open-meteo.com/v1/forecast?latitude=' + la + '&longitude=' + lo +
    '&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=wind_speed_10m,wind_gusts_10m&wind_speed_unit=kn&forecast_days=2&timezone=auto';

  return Promise.all([fetchWithTimeout(mu, 8000), fetchWithTimeout(wu, 8000)]).then(function (r) {
    var m = r[0];
    var w = r[1];
    var lines = [];
    var wc = w && w.current;
    var mc = m && m.current;

    if (wc) {
      lines.push(
        'الرياح: ' + fmtNum(wc.wind_speed_10m, 0) +
        ' عقدة (هبات ' + fmtNum(wc.wind_gusts_10m, 0) +
        ') من ' + dirName(wc.wind_direction_10m)
      );
    }

    if (mc && isNum(mc.wave_height)) {
      lines.push(
        'الموج: ' + fmtNum(mc.wave_height, 1) +
        ' م، الفترة ' + fmtNum(mc.wave_period, 0) +
        ' ث، من ' + dirName(mc.wave_direction)
      );
    }

    if (wc && w.hourly && Array.isArray(w.hourly.time) && Array.isArray(w.hourly.wind_speed_10m)) {
      var times = w.hourly.time;
      var start = 0;
      while (start < times.length && times[start] <= wc.time) start++;

      var fc = [];
      for (var k = 2; k <= 11; k += 3) {
        var i = start + k;
        if (i >= times.length) break;
        var wh = (m && m.hourly && Array.isArray(m.hourly.wave_height)) ? m.hourly.wave_height[i] : null;
        fc.push(
          times[i].substr(11, 5) +
          ' → رياح ' + fmtNum(w.hourly.wind_speed_10m[i], 0) + ' عقدة' +
          (isNum(wh) ? '، موج ' + fmtNum(wh, 1) + ' م' : '')
        );
      }
      if (fc.length) {
        lines.push('<b>الساعات القادمة:</b><br>' + fc.join('<br>'));
      }
    }

    return lines.join('<br>');
  });
}

/* ===== واجهة مفتاح الألوان ===== */
function updateUi() {
  var legend = document.getElementById('legend');
  if (!legend) return;
  var chlOn = !!(state.chlLayer && map.hasLayer(state.chlLayer));
  legend.style.display = chlOn ? 'block' : 'none';
}

map.on('overlayadd', updateUi);
map.on('overlayremove', updateUi);

var STOPS = [
  [0.00, [45, 20, 140]],
  [0.15, [20, 70, 220]],
  [0.30, [0, 170, 255]],
  [0.45, [0, 225, 170]],
  [0.60, [110, 235, 60]],
  [0.75, [255, 235, 0]],
  [0.88, [255, 110, 0]],
  [1.00, [200, 0, 40]]
];

var LMIN = Math.log10(0.05);
var LMAX = Math.log10(1.2);

function colorAt(t) {
  t = clamp(t, 0, 1);
  for (var i = 1; i < STOPS.length; i++) {
    if (t <= STOPS[i][0]) {
      var a0 = STOPS[i - 1];
      var b0 = STOPS[i];
      var span = (b0[0] - a0[0]) || 1;
      var u = (t - a0[0]) / span;
      return [
        Math.round(a0[1][0] + (b0[1][0] - a0[1][0]) * u),
        Math.round(a0[1][1] + (b0[1][1] - a0[1][1]) * u),
        Math.round(a0[1][2] + (b0[1][2] - a0[1][2]) * u)
      ];
    }
  }
  return STOPS[STOPS.length - 1][1];
}

var barEl = document.getElementById('bar');
if (barEl) {
  var gp = STOPS.map(function (s) {
    return 'rgb(' + s[1][0] + ',' + s[1][1] + ',' + s[1][2] + ') ' + (s[0] * 100) + '%';
  });
  barEl.style.background = 'linear-gradient(to right,' + gp.join(',') + ')';
}

/* ===== معالجة الشبكة ===== */
function fillCoast(src, nx, ny, passes) {
  var cur = new Float32Array(src);
  for (var p = 0; p < passes; p++) {
    var nxt = new Float32Array(cur);
    var changed = false;
    for (var y = 0; y < ny; y++) {
      for (var x = 0; x < nx; x++) {
        var i = y * nx + x;
        if (!Number.isNaN(cur[i])) continue;
        var sum = 0, cnt = 0;
        for (var dy = -1; dy <= 1; dy++) {
          var yy = y + dy;
          if (yy < 0 || yy >= ny) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var xx = x + dx;
            if (xx < 0 || xx >= nx) continue;
            var v = cur[yy * nx + xx];
            if (Number.isNaN(v)) continue;
            sum += v;
            cnt++;
          }
        }
        if (cnt > 0) {
          nxt[i] = sum / cnt;
          changed = true;
        }
      }
    }
    cur = nxt;
    if (!changed) break;
  }
  return cur;
}

function smoothGrid(src, nx, ny) {
  var out = new Float32Array(nx * ny);
  for (var y = 0; y < ny; y++) {
    for (var x = 0; x < nx; x++) {
      var i = y * nx + x;
      if (Number.isNaN(src[i])) {
        out[i] = NaN;
        continue;
      }
      var sum = 0, wt = 0;
      for (var dy = -1; dy <= 1; dy++) {
        var yy = y + dy;
        if (yy < 0 || yy >= ny) continue;
        for (var dx = -1; dx <= 1; dx++) {
          var xx = x + dx;
          if (xx < 0 || xx >= nx) continue;
          var v = src[yy * nx + xx];
          if (Number.isNaN(v)) continue;
          var k = (dx === 0 && dy === 0) ? 4 : ((dx === 0 || dy === 0) ? 2 : 1);
          sum += v * k;
          wt += k;
        }
      }
      out[i] = wt > 0 ? (sum / wt) : NaN;
    }
  }
  return out;
}

/* ===== طبقة الكلوروفيل ===== */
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
    this._draw();
  },
  onRemove: function (m) {
    m.off('moveend resize zoomend', this._draw, this);
    if (this._c && this._c.parentNode) {
      this._c.parentNode.removeChild(this._c);
    }
  },
  _draw: function () {
    var m = this._map;
    var chlBig = state.chlBig;
    var bnd = state.bnd;
    if (!m || !chlBig || !bnd || !this._c || !this._x) return;

    var sz = m.getSize();
    var W = sz.x;
    var H = sz.y;
    if (W <= 0 || H <= 0) return;

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var c = this._c;
    var x = this._x;
    var cw = Math.round(W * dpr);
    var ch = Math.round(H * dpr);

    if (c.width !== cw || c.height !== ch) {
      c.width = cw;
      c.height = ch;
    }

    c.style.width = W + 'px';
    c.style.height = H + 'px';
    L.DomUtil.setPosition(c, m.containerPointToLayerPoint([0, 0]));

    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);

    var nw = m.latLngToContainerPoint([bnd.maxLat, bnd.minLon]);
    var se = m.latLngToContainerPoint([bnd.minLat, bnd.maxLon]);
    var dw = se.x - nw.x;
    var dh = se.y - nw.y;

    if (dw > 0 && dh > 0) {
      var u0 = clamp((0 - nw.x) / dw, 0, 1);
      var u1 = clamp((W - nw.x) / dw, 0, 1);
      var v0 = clamp((0 - nw.y) / dh, 0, 1);
      var v1 = clamp((H - nw.y) / dh, 0, 1);

      if (u1 > u0 && v1 > v0) {
        x.imageSmoothingEnabled = true;
        x.drawImage(
          chlBig,
          u0 * chlBig.width, v0 * chlBig.height,
          (u1 - u0) * chlBig.width, (v1 - v0) * chlBig.height,
          nw.x + u0 * dw, nw.y + v0 * dh,
          (u1 - u0) * dw, (v1 - v0) * dh
        );
      }
    }

    if (window.LAND && typeof LAND.ready === 'function' && LAND.ready() && typeof LAND.clip === 'function') {
      try {
        LAND.clip(x, m, W, H);
      } catch (err) {
        console.warn('LAND.clip error:', err);
      }
    }

    c.style.visibility = 'visible';
  }
});

if (window.LAND && typeof LAND.load === 'function') {
  LAND.load(function () {
    if (state.chlLayer && map.hasLayer(state.chlLayer)) {
      state.chlLayer._draw();
    }
  });
}

/* ===== قراءة القيمة عند النقر ===== */
function sampleChlorophyll(latlng, d, bnd) {
  var ny = d.lats.length;
  var nx = d.lons.length;
  if (!ny || !nx) return null;

  var latAsc = d.lats[0] < d.lats[ny - 1];
  var lonAsc = d.lons[0] < d.lons[nx - 1];

  var f = (latlng.lat - bnd.minLat) / (bnd.maxLat - bnd.minLat);
  var g = (latlng.lng - bnd.minLon) / (bnd.maxLon - bnd.minLon);

  if (f < 0 || f > 1 || g < 0 || g > 1) {
    return 'خارج منطقة بيانات الكلوروفيل';
  }

  var rowFromTop = Math.round((1 - f) * (ny - 1));
  var i = latAsc ? (ny - 1 - rowFromTop) : rowFromTop;
  var col = Math.round(g * (nx - 1));
  var j = lonAsc ? col : (nx - 1 - col);

  var val = (d.values[i] && d.values[i][j] !== undefined) ? d.values[i][j] : null;
  if (!isNum(val) || val <= 0) {
    return 'لا توجد بيانات كلوروفيل هنا (يابسة أو غيوم)';
  }

  return 'الكلوروفيل: ' + val.toFixed(2) + ' ملغ/م³';
}

map.on('click', function (e) {
  var chlTxt = '';
  if (state.chlLayer && map.hasLayer(state.chlLayer) && state.data && state.bnd) {
    chlTxt = sampleChlorophyll(e.latlng, state.data, state.bnd) || '';
  }

  var initialContent = (chlTxt ? chlTxt + '<br>' : '') + 'جاري تحميل المعلومات...';
  var popup = L.popup({ maxWidth: 280 })
    .setLatLng(e.latlng)
    .setContent(initialContent)
    .openOn(map);

  Promise.all([getDepth(e.latlng), getSea(e.latlng)]).then(function (res) {
    var parts = [];
    if (chlTxt) parts.push(chlTxt);
    if (res[0]) parts.push(res[0]);
    if (res[1]) parts.push(res[1]);
    if (!parts.length) parts.push('المعلومات غير متوفرة هنا');
    popup.setContent(parts.join('<br>'));
  });
});

/* ===== تحميل وبناء طبقة الكلوروفيل ===== */
fetchWithTimeout('chl_latest.json?' + Date.now(), 12000)
  .then(function (d) {
    if (!d || !Array.isArray(d.lats) || !Array.isArray(d.lons) || !Array.isArray(d.values)) {
      throw new Error('Invalid JSON structure');
    }

    state.data = d;
    var ny = d.lats.length;
    var nx = d.lons.length;
    var latAsc = d.lats[0] < d.lats[ny - 1];
    var lonAsc = d.lons[0] < d.lons[nx - 1];

    var minLat = Math.min.apply(null, d.lats);
    var maxLat = Math.max.apply(null, d.lats);
    var minLon = Math.min.apply(null, d.lons);
    var maxLon = Math.max.apply(null, d.lons);

    state.bnd = { minLat: minLat, maxLat: maxLat, minLon: minLon, maxLon: maxLon };

    var grid = new Float32Array(nx * ny);
    for (var r = 0; r < ny; r++) {
      var di = latAsc ? (ny - 1 - r) : r;
      for (var c = 0; c < nx; c++) {
        var dj = lonAsc ? c : (nx - 1 - c);
        var v = (d.values[di] && d.values[di][dj] !== undefined) ? d.values[di][dj] : null;
        grid[r * nx + c] = (!isNum(v) || v <= 0) ? NaN : Math.log10(v);
      }
    }

    grid = fillCoast(grid, nx, ny, 7);
    grid = smoothGrid(smoothGrid(grid, nx, ny), nx, ny);

    var scale = clamp(Math.floor(3000 / Math.max(nx, 1)), 2, 4);
    var W = nx * scale;
    var yTop = merc(maxLat);
    var yBot = merc(minLat);
    var lonSpanRad = (maxLon - minLon) * Math.PI / 180;
    var H = Math.max(1, Math.round(W * (yTop - yBot) / (lonSpanRad || 1)));

    var big = document.createElement('canvas');
    big.width = W;
    big.height = H;
    var bctx = big.getContext('2d');
    var img = bctx.createImageData(W, H);

    for (var y = 0; y < H; y++) {
      var ym = yTop - (y + 0.5) / H * (yTop - yBot);
      var lat = invMerc(ym);
      var fy = clamp((maxLat - lat) / ((maxLat - minLat) || 1) * (ny - 1), 0, ny - 1);
      var y0 = Math.floor(fy);
      var ty = fy - y0;

      for (var x = 0; x < W; x++) {
        var fx = clamp((x + 0.5) / W * (nx - 1), 0, nx - 1);
        var x0 = Math.floor(fx);
        var tx = fx - x0;

        var sum = 0;
        var wsum = 0;

        for (var dy = 0; dy < 2; dy++) {
          var yy = y0 + dy;
          if (yy < 0 || yy >= ny) continue;
          var wy = dy ? ty : (1 - ty);

          for (var dx = 0; dx < 2; dx++) {
            var xx = x0 + dx;
            if (xx < 0 || xx >= nx) continue;
            var g = grid[yy * nx + xx];
            if (Number.isNaN(g)) continue;
            var w = (dx ? tx : (1 - tx)) * wy;
            sum += g * w;
            wsum += w;
          }
        }

        if (wsum <= 0.15) continue;

        var valLog = sum / wsum;
        var t = clamp((valLog - LMIN) / ((LMAX - LMIN) || 1), 0, 0.9999);
        var col2 = colorAt(t);
        var p = (y * W + x) * 4;

        img.data[p] = col2[0];
        img.data[p + 1] = col2[1];
        img.data[p + 2] = col2[2];
        img.data[p + 3] = 215;
      }
    }

    bctx.putImageData(img, 0, 0);
    state.chlBig = big;

    state.chlLayer = new ChlLayer().addTo(map);
    layersCtl.addOverlay(state.chlLayer, 'الكلوروفيل');

    setInfo('الكلوروفيل في البحر المتوسط<br>تاريخ البيانات: ' + (d.date || '—'), true);
    map.fitBounds([[34.8, -3.0], [38.5, 9.5]]);
    updateUi();
  })
  .catch(function () {
    setInfo('تعذر تحميل بيانات الكلوروفيل', false);
  });
