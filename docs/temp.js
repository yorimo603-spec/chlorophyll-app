/* temp.js - حرارة سطح البحر والفواصل الحرارية (SST & Thermal Fronts)
   يقرأ طبقة tem من forecast_latest.json ويستعمل FC إن وُجد، مع دعم مرن للشبكات */
(function () {
  'use strict';
  if (!(window.L && L.Map && L.Map.addInitHook)) return;

  var DATA_URL = 'forecast_latest.json';
  var S = 2;                          // خطوة الشبكة بالبكسل (2 = دقة عالية، 3 = أسرع)
  var COLOR_A = 225;                  // شفافية طبقة الألوان (0 - 255)
  var FIX_LO = 15.0, FIX_HI = 23.0;   // المقياس اليدوي الافتراضي (°م)
  var LBL_STEP_PX = 125;              // تباعد أرقام درجات الحرارة على الخريطة
  var MAX_DPR = Math.min(window.devicePixelRatio || 1, 2);

  // عتبات التدرّج الحراري بالدرجة المئوية لكل كيلومتر (°م/كم)
  var FRONT_THRESHOLDS = {
    weak: 0.09,     // فاصل ضعيف / بداية تباين
    moderate: 0.20, // فاصل متوسط
    strong: 0.38    // فاصل حراري قوي / حد واضح
  };

  // تدرّج لوني بحري واضح يبرز الفروقات الحرارية
  var PSTOPS = [
    [0.00, '#311068'],
    [0.12, '#1d4ed8'],
    [0.25, '#0284c7'],
    [0.38, '#06b6d4'],
    [0.50, '#22c55e'],
    [0.62, '#eab308'],
    [0.75, '#f97316'],
    [0.88, '#ef4444'],
    [1.00, '#7f1d1d']
  ];

  var map = null;
  var ui = null;
  var cv = null;
  var ctx = null;
  var sc = document.createElement('canvas');
  var scx = sc.getContext('2d');

  // بيانات الشبكة والزمن
  var gridModel = null; // { W, H, T, lon0, dlon, lat0, dlat, sst, times }
  var baseMs = 0;
  var stepMs = 10800000;

  // حالة التشغيل والأدوات
  var isOn = false;
  var showColor = true;
  var showIso = true;
  var showFronts = true;
  var autoRange = true;
  var playing = false;
  var playTimer = null;
  var loading = false;
  var rafId = 0;

  var state = {
    f: 0,
    lastClick: null
  };

  // شبكة الشاشة والحسابات
  var vw = 0, vh = 0, gw = 0, gh = 0;
  var field = null; // Float32Array بحجم gw * gh
  var cx0 = null, cfx = null, wx = null;
  var ry0 = null, rfy = null, wy = null;
  var latRow = null;
  var kmPerPxRow = null;

  var lo = FIX_LO;
  var hi = FIX_HI;
  var lockedRange = null; // { lo, hi } عند التثبيت

  // ذاكرة مؤقتة للفواصل وخطوط الحرارة
  var cacheKey = '';
  var cachedFronts = null; // { weak: Path2D, mod: Path2D, strong: Path2D, stats }
  var cachedIso = null;    // { minor: Path2D, major: Path2D, labels: [] }

  var dirty = {
    geo: true,
    field: true,
    range: true,
    overlays: true
  };

  function isNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  function hexToRgb(hex) {
    return [
      parseInt(hex.substr(1, 2), 16),
      parseInt(hex.substr(3, 2), 16),
      parseInt(hex.substr(5, 2), 16)
    ];
  }

  var LUT = (function () {
    var arr = new Array(256);
    for (var i = 0; i < 256; i++) {
      var t = i / 255;
      var k = 1;
      while (k < PSTOPS.length - 1 && t > PSTOPS[k][0]) k++;
      var a = PSTOPS[k - 1];
      var b = PSTOPS[k];
      var span = (b[0] - a[0]) || 1;
      var u = clamp((t - a[0]) / span, 0, 1);
      var ca = hexToRgb(a[1]);
      var cb = hexToRgb(b[1]);
      arr[i] = [
        Math.round(ca[0] + (cb[0] - ca[0]) * u),
        Math.round(ca[1] + (cb[1] - ca[1]) * u),
        Math.round(ca[2] + (cb[2] - ca[2]) * u)
      ];
    }
    return arr;
  })();

  function fmtTime(ms) {
    try {
      return new Date(ms).toLocaleString('ar-DZ-u-nu-latn', {
        timeZone: 'Africa/Algiers',
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
    } catch (e) {
      return new Date(ms).toISOString().substr(0, 16).replace('T', ' ');
    }
  }

  function gradientCss() {
    var parts = [];
    for (var i = 0; i < PSTOPS.length; i++) {
      parts.push(PSTOPS[i][1] + ' ' + (PSTOPS[i][0] * 100) + '%');
    }
    return 'linear-gradient(to right,' + parts.join(',') + ')';
  }

  function compassDirAr(deg) {
    if (!isNum(deg)) return '—';
    var dirs = [
      'شمال', 'شمال شرقي', 'شرق', 'جنوب شرقي',
      'جنوب', 'جنوب غربي', 'غرب', 'شمال غربي'
    ];
    var d = ((deg % 360) + 360) % 360;
    return dirs[Math.round(d / 45) % 8];
  }

  function buildUI() {
    var existing = document.getElementById('tpanel');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var p = document.createElement('div');
    p.id = 'tpanel';
    p.className = 'box';
    p.style.cssText =
      'display:none;left:50%;transform:translateX(-50%);bottom:88px;' +
      'width:min(95vw,430px);box-sizing:border-box;z-index:1001;font-size:12px;padding:7px 9px';

    p.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:2px">' +
        '<span style="font-weight:700;font-size:12px">🌡️ حرارة سطح البحر والفواصل (SST)</span>' +
        '<span id="tStats" style="font-size:10px;opacity:0.85"></span>' +
      '</div>' +
      '<div style="height:9px;border-radius:4px;margin:3px 0 2px;background:' + gradientCss() + '"></div>' +
      '<div id="tNums" style="display:flex;justify-content:space-between;direction:ltr;font-size:10px"></div>' +
      '<div style="display:flex;gap:5px;align-items:center;margin:5px 0">' +
        '<button id="tPlay" title="تشغيل / إيقاف" style="padding:3px 7px;font-size:11px;cursor:pointer">▶</button>' +
        '<input id="tSlider" type="range" min="0" max="1" step="0.05" value="0" style="flex:1;min-width:0">' +
        '<span id="tTime" style="min-width:96px;text-align:center;font-size:11px">...</span>' +
        '<button id="tReload" title="تحديث البيانات" style="padding:3px 7px;font-size:11px;cursor:pointer">↻</button>' +
      '</div>' +
      '<div style="display:flex;gap:4px;flex-wrap:wrap">' +
        '<button id="tColor" class="on" style="flex:1;min-width:70px;padding:5px 3px;font-size:11px">🎨 الألوان</button>' +
        '<button id="tIso" class="on" style="flex:1;min-width:70px;padding:5px 3px;font-size:11px">📏 خطوط الحرارة</button>' +
        '<button id="tFront" class="on" style="flex:1;min-width:70px;padding:5px 3px;font-size:11px">〰️ الفواصل</button>' +
        '<button id="tAuto" class="on" style="flex:1;min-width:70px;padding:5px 3px;font-size:11px">🎯 مقياس تلقائي</button>' +
      '</div>' +
      '<div id="tRead" style="font-size:11.5px;line-height:1.55;margin-top:5px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.12)">' +
        'جاري تحميل بيانات الحرارة...' +
      '</div>';

    document.body.appendChild(p);

    return {
      panel: p,
      stats: document.getElementById('tStats'),
      nums: document.getElementById('tNums'),
      play: document.getElementById('tPlay'),
      slider: document.getElementById('tSlider'),
      time: document.getElementById('tTime'),
      reload: document.getElementById('tReload'),
      bColor: document.getElementById('tColor'),
      bIso: document.getElementById('tIso'),
      bFront: document.getElementById('tFront'),
      bAuto: document.getElementById('tAuto'),
      read: document.getElementById('tRead')
    };
  }

  function updateLegend() {
    if (!ui || !ui.nums) return;
    var html = '';
    for (var i = 0; i < 5; i++) {
      var v = lo + (hi - lo) * i / 4;
      html += '<span>' + (Math.round(v * 10) / 10).toFixed(1) + '°</span>';
    }
    ui.nums.innerHTML = html;
  }

  function updateTimeLabel() {
    if (!ui || !ui.time) return;
    var ms = baseMs + state.f * stepMs;
    var rounded = Math.round(ms / 3600000) * 3600000;
    ui.time.textContent = fmtTime(rounded);
  }

  function stopPlayback() {
    playing = false;
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
    if (ui && ui.play) ui.play.textContent = '▶';
  }

  function togglePlayback() {
    if (!gridModel || gridModel.T <= 1) return;
    if (playing) {
      stopPlayback();
      return;
    }
    playing = true;
    if (ui && ui.play) ui.play.textContent = '⏸';
    playTimer = setInterval(function () {
      if (!isOn || !gridModel) {
        stopPlayback();
        return;
      }
      var nextF = state.f + 0.25;
      if (nextF > gridModel.T - 1) nextF = 0;
      state.f = nextF;
      if (ui && ui.slider) ui.slider.value = state.f;
      updateTimeLabel();
      dirty.field = true;
      dirty.overlays = true;
      if (autoRange) dirty.range = true;
      scheduleRender();
      if (state.lastClick) refreshReadout(state.lastClick.lat, state.lastClick.lng);
    }, 140);
  }

  /* ===== تحويل شبكة البيانات بمرونة ===== */
  function normalizeGrid(layer) {
    if (window.FC && typeof FC.makeGrid === 'function' && typeof FC.flat === 'function') {
      var g = FC.makeGrid(layer);
      g.sst = FC.flat(layer.sst, g);
      return g;
    }
    if (layer && Array.isArray(layer.lats) && Array.isArray(layer.lons) && Array.isArray(layer.sst)) {
      var H = layer.lats.length;
      var W = layer.lons.length;
      var T = Array.isArray(layer.sst[0]) && Array.isArray(layer.sst[0][0]) ? layer.sst.length : 1;
      var latAsc = layer.lats[0] < layer.lats[H - 1];
      var lonAsc = layer.lons[0] < layer.lons[W - 1];
      var flatArr = new Float32Array(T * H * W);

      for (var t = 0; t < T; t++) {
        var slice = T > 1 ? layer.sst[t] : layer.sst;
        for (var r = 0; r < H; r++) {
          var sr = latAsc ? r : (H - 1 - r);
          for (var c = 0; c < W; c++) {
            var scIdx = lonAsc ? c : (W - 1 - c);
            var val = slice[sr] && slice[sr][scIdx];
            flatArr[t * H * W + r * W + c] = isNum(val) ? val : NaN;
          }
        }
      }

      var latsSorted = latAsc ? layer.lats.slice() : layer.lats.slice().reverse();
      var lonsSorted = lonAsc ? layer.lons.slice() : layer.lons.slice().reverse();

      return {
        W: W,
        H: H,
        T: T,
        lat0: latsSorted[0],
        dlat: H > 1 ? (latsSorted[H - 1] - latsSorted[0]) / (H - 1) : 0.05,
        lon0: lonsSorted[0],
        dlon: W > 1 ? (lonsSorted[W - 1] - lonsSorted[0]) / (W - 1) : 0.05,
        sst: flatArr
      };
    }
    return null;
  }

  function sampleRawGrid(lat, lon, fIdx) {
    if (!gridModel) return NaN;
    if (window.FC && typeof FC.sample === 'function') {
      return FC.sample(gridModel, gridModel.sst, fIdx, lat, lon);
    }
    var x = (lon - gridModel.lon0) / (gridModel.dlon || 1);
    var y = (lat - gridModel.lat0) / (gridModel.dlat || 1);
    if (x < 0 || x > gridModel.W - 1 || y < 0 || y > gridModel.H - 1) return NaN;

    var x0 = Math.min(Math.floor(x), gridModel.W - 2);
    var y0 = Math.min(Math.floor(y), gridModel.H - 2);
    var tx = x - x0;
    var ty = y - y0;

    var t0 = clamp(Math.floor(fIdx), 0, Math.max(0, gridModel.T - 2));
    var t1 = Math.min(t0 + 1, gridModel.T - 1);
    var tw = fIdx - t0;

    function atTime(t) {
      var baseIdx = t * gridModel.H * gridModel.W;
      var i00 = baseIdx + y0 * gridModel.W + x0;
      var v00 = gridModel.sst[i00];
      var v10 = gridModel.sst[i00 + 1];
      var v01 = gridModel.sst[i00 + gridModel.W];
      var v11 = gridModel.sst[i00 + gridModel.W + 1];

      var w00 = (1 - tx) * (1 - ty);
      var w10 = tx * (1 - ty);
      var w01 = (1 - tx) * ty;
      var w11 = tx * ty;
      var sum = 0, wsum = 0;
      if (isNum(v00)) { sum += v00 * w00; wsum += w00; }
      if (isNum(v10)) { sum += v10 * w10; wsum += w10; }
      if (isNum(v01)) { sum += v01 * w01; wsum += w01; }
      if (isNum(v11)) { sum += v11 * w11; wsum += w11; }
      return wsum < 0.25 ? NaN : sum / wsum;
    }

    var a = atTime(t0);
    if (tw > 0 && t1 !== t0) {
      var b = atTime(t1);
      if (!isNum(a)) return b;
      if (isNum(b)) return a * (1 - tw) + b * tw;
    }
    return a;
  }

  /* ===== بناء شبكة الشاشة ===== */
  function cubicW(t, out, o) {
    var t2 = t * t;
    var t3 = t2 * t;
    out[o] = -0.5 * t3 + t2 - 0.5 * t;
    out[o + 1] = 1.5 * t3 - 2.5 * t2 + 1;
    out[o + 2] = -1.5 * t3 + 2 * t2 + 0.5 * t;
    out[o + 3] = 0.5 * t3 - 0.5 * t2;
  }

  function buildGeo() {
    gw = Math.ceil(vw / S) + 2;
    gh = Math.ceil(vh / S) + 2;

    field = new Float32Array(gw * gh);
    cx0 = new Int16Array(gw);
    cfx = new Float32Array(gw);
    wx = new Float32Array(gw * 4);

    ry0 = new Int16Array(gh);
    rfy = new Float32Array(gh);
    wy = new Float32Array(gh * 4);

    latRow = new Float32Array(gh);
    kmPerPxRow = new Float32Array(gh);

    var zoom = map.getZoom();
    var baseKmPx = 0.15654303392 / Math.pow(2, zoom);

    var i, j, ll, p;
    for (i = 0; i < gw; i++) {
      ll = map.containerPointToLatLng([i * S, vh / 2]);
      p = (ll.lng - gridModel.lon0) / (gridModel.dlon || 1);
      if (!(p >= 0 && p <= gridModel.W - 1)) {
        cx0[i] = -1;
        continue;
      }
      var x0 = Math.min(Math.floor(p), Math.max(0, gridModel.W - 2));
      cx0[i] = x0;
      cfx[i] = p - x0;
      cubicW(p - x0, wx, i * 4);
    }

    for (j = 0; j < gh; j++) {
      ll = map.containerPointToLatLng([vw / 2, j * S]);
      latRow[j] = ll.lat;
      kmPerPxRow[j] = Math.max(1e-5, baseKmPx * Math.cos(ll.lat * Math.PI / 180) * S);

      p = (ll.lat - gridModel.lat0) / (gridModel.dlat || 1);
      if (!(p >= 0 && p <= gridModel.H - 1)) {
        ry0[j] = -1;
        continue;
      }
      var y0 = Math.min(Math.floor(p), Math.max(0, gridModel.H - 2));
      ry0[j] = y0;
      rfy[j] = p - y0;
      cubicW(p - y0, wy, j * 4);
    }

    sc.width = gw;
    sc.height = gh;
    cacheKey = '';
  }

  function atGrid(arr, t, j, i) {
    var y0 = ry0[j];
    var x0 = cx0[i];
    if (y0 < 0 || x0 < 0) return NaN;

    var gW = gridModel.W;
    var gH = gridModel.H;
    var tb = t * gH * gW;
    var sum = 0;
    var missing = false;

    for (var m = 0; m < 4 && !missing; m++) {
      var yy = clamp(y0 - 1 + m, 0, gH - 1);
      var row = tb + yy * gW;
      var rs = 0;
      for (var n = 0; n < 4; n++) {
        var xx = clamp(x0 - 1 + n, 0, gW - 1);
        var v = arr[row + xx];
        if (!isNum(v)) {
          missing = true;
          break;
        }
        rs += v * wx[i * 4 + n];
      }
      sum += rs * wy[j * 4 + m];
    }

    if (!missing && isNum(sum)) return sum;

    var fx = cfx[i];
    var fy = rfy[j];
    var b0 = tb + y0 * gW + x0;
    var a = arr[b0];
    var b = arr[b0 + 1];
    var c = arr[b0 + gW];
    var d = arr[b0 + gW + 1];

    var w0 = (1 - fx) * (1 - fy);
    var w1 = fx * (1 - fy);
    var w2 = (1 - fx) * fy;
    var w3 = fx * fy;
    var ss = 0, ws = 0;

    if (isNum(a)) { ss += a * w0; ws += w0; }
    if (isNum(b)) { ss += b * w1; ws += w1; }
    if (isNum(c)) { ss += c * w2; ws += w2; }
    if (isNum(d)) { ss += d * w3; ws += w3; }

    return ws < 0.35 ? NaN : (ss / ws);
  }

  function computeField() {
    var T = gridModel.T;
    var ff = clamp(state.f, 0, Math.max(0, T - 1));
    var t0 = clamp(Math.floor(ff), 0, Math.max(0, T - 2));
    var t1 = Math.min(t0 + 1, Math.max(0, T - 1));
    var w = ff - t0;

    var minVal = Infinity;
    var maxVal = -Infinity;

    for (var j = 0; j < gh; j++) {
      for (var i = 0; i < gw; i++) {
        var a = atGrid(gridModel.sst, t0, j, i);
        if (w > 0 && t1 !== t0) {
          var b = atGrid(gridModel.sst, t1, j, i);
          if (!isNum(a)) a = b;
          else if (isNum(b)) a = a * (1 - w) + b * w;
        }
        var val = isNum(a) ? a : NaN;
        field[j * gw + i] = val;
        if (isNum(val)) {
          if (val < minVal) minVal = val;
          if (val > maxVal) maxVal = val;
        }
      }
    }

    if (ui && ui.stats) {
      if (minVal < Infinity && maxVal > -Infinity) {
        ui.stats.textContent = 'المدى: ' + minVal.toFixed(1) + '° → ' + maxVal.toFixed(1) + '°';
      } else {
        ui.stats.textContent = '';
      }
    }

    cacheKey = '';
  }

  function computeRange() {
    if (!autoRange) {
      if (lockedRange) {
        lo = lockedRange.lo;
        hi = lockedRange.hi;
      } else {
        lo = FIX_LO;
        hi = FIX_HI;
      }
      return;
    }

    var vals = [];
    for (var i = 0; i < field.length; i++) {
      var v = field[i];
      if (isNum(v)) vals.push(v);
    }

    if (vals.length < 30) {
      lo = FIX_LO;
      hi = FIX_HI;
      return;
    }

    vals.sort(function (a, b) { return a - b; });
    var l = vals[Math.floor(vals.length * 0.03)];
    var h = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.97))];

    if (h - l < 1.5) {
      var mid = (h + l) / 2;
      l = mid - 0.75;
      h = mid + 0.75;
    }

    lo = Math.floor(l * 2) / 2;
    hi = Math.ceil(h * 2) / 2;
    if (hi - lo < 1.5) hi = lo + 1.5;
  }

  /* ===== رسم الألوان ===== */
  function paintColorField() {
    if (!showColor) return;
    var img = scx.createImageData(gw, gh);
    var d = img.data;
    var span = (hi - lo) || 1;

    for (var i = 0, n = gw * gh; i < n; i++) {
      var v = field[i];
      var p = i * 4;
      if (!isNum(v)) {
        d[p + 3] = 0;
        continue;
      }
      var idx = Math.round(clamp((v - lo) / span, 0, 1) * 255);
      var rgb = LUT[idx];
      d[p] = rgb[0];
      d[p + 1] = rgb[1];
      d[p + 2] = rgb[2];
      d[p + 3] = COLOR_A;
    }

    scx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sc, -S / 2, -S / 2, gw * S, gh * S);
    ctx.restore();
  }

  /* ===== استخراج الفواصل الحرارية (Non-Maximum Suppression) ===== */
  function computeFrontsData() {
    var N = gw * gh;
    var gx = new Float32Array(N);
    var gy = new Float32Array(N);
    var gradKm = new Float32Array(N);
    for (var z = 0; z < N; z++) gradKm[z] = NaN;

    var i, j, idx;
    for (j = 2; j < gh - 2; j++) {
      var kmPx = kmPerPxRow[j];
      for (i = 2; i < gw - 2; i++) {
        idx = j * gw + i;
        var vL = field[idx - 1];
        var vR = field[idx + 1];
        var vU = field[idx - gw];
        var vD = field[idx + gw];
        if (!isNum(vL) || !isNum(vR) || !isNum(vU) || !isNum(vD)) continue;

        var dValDx = (vR - vL) / (2 * S);
        var dValDy = (vD - vU) / (2 * S);
        var pxMag = Math.sqrt(dValDx * dValDx + dValDy * dValDy);

        gx[idx] = dValDx;
        gy[idx] = dValDy;
        gradKm[idx] = pxMag / kmPx; // °م/كم
      }
    }

    var smoothGrad = new Float32Array(N);
    var counts = { weak: 0, mod: 0, strong: 0, maxGrad: 0 };

    for (j = 3; j < gh - 3; j++) {
      for (i = 3; i < gw - 3; i++) {
        idx = j * gw + i;
        if (!isNum(gradKm[idx])) continue;
        var sum = 0, cnt = 0;
        for (var dj = -1; dj <= 1; dj++) {
          for (var di = -1; di <= 1; di++) {
            var q = gradKm[idx + dj * gw + di];
            if (isNum(q)) {
              sum += q;
              cnt++;
            }
          }
        }
        if (cnt > 0) smoothGrad[idx] = sum / cnt;
      }
    }

    var ridge = new Uint8Array(N);
    for (j = 3; j < gh - 3; j++) {
      for (i = 3; i < gw - 3; i++) {
        idx = j * gw + i;
        var gVal = smoothGrad[idx];
        if (!isNum(gVal) || gVal < FRONT_THRESHOLDS.weak) continue;

        var ux = gx[idx];
        var uy = gy[idx];
        var mag = Math.sqrt(ux * ux + uy * uy);
        if (mag < 1e-8) continue;

        ux /= mag;
        uy /= mag;
        var rx = Math.round(ux);
        var ry = Math.round(uy);
        var n1 = smoothGrad[idx + ry * gw + rx];
        var n2 = smoothGrad[idx - ry * gw - rx];

        if ((!isNum(n1) || gVal >= n1) && (!isNum(n2) || gVal > n2)) {
          ridge[idx] = 1;
        }
      }
    }

    var weakPath = new Path2D();
    var modPath = new Path2D();
    var strongPath = new Path2D();
    var halfLen = S * 0.9;

    for (j = 3; j < gh - 3; j++) {
      for (i = 3; i < gw - 3; i++) {
        idx = j * gw + i;
        if (!ridge[idx]) continue;

        var nb =
          ridge[idx - 1] + ridge[idx + 1] +
          ridge[idx - gw] + ridge[idx + gw] +
          ridge[idx - gw - 1] + ridge[idx - gw + 1] +
          ridge[idx + gw - 1] + ridge[idx + gw + 1];
        if (nb < 2) continue;

        var ax = gx[idx];
        var ay = gy[idx];
        var mm = Math.sqrt(ax * ax + ay * ay);
        if (mm < 1e-8) continue;

        // رسم خط الفاصل موازياً للجبهة (عمودياً على متجه التدرّج)
        var tx = -ay / mm;
        var ty = ax / mm;
        var px = i * S;
        var py = j * S;
        var gv = smoothGrad[idx];
        if (gv > counts.maxGrad) counts.maxGrad = gv;

        if (gv >= FRONT_THRESHOLDS.strong) {
          strongPath.moveTo(px - tx * halfLen, py - ty * halfLen);
          strongPath.lineTo(px + tx * halfLen, py + ty * halfLen);
          counts.strong++;
        } else if (gv >= FRONT_THRESHOLDS.moderate) {
          modPath.moveTo(px - tx * halfLen, py - ty * halfLen);
          modPath.lineTo(px + tx * halfLen, py + ty * halfLen);
          counts.mod++;
        } else {
          weakPath.moveTo(px - tx * halfLen, py - ty * halfLen);
          weakPath.lineTo(px + tx * halfLen, py + ty * halfLen);
          counts.weak++;
        }
      }
    }

    return {
      weak: weakPath,
      mod: modPath,
      strong: strongPath,
      stats: counts
    };
  }

  /* ===== خطوط متساوية الحرارة (Isotherms) ===== */
  function computeIsoData() {
    var span = Math.max(0.5, hi - lo);
    var minor = span <= 2.5 ? 0.25 : (span <= 5.5 ? 0.5 : 1.0);
    var majorEvery = minor === 0.25 ? 4 : 2;

    var pMinor = new Path2D();
    var pMajor = new Path2D();
    var labels = [];
    var taken = {};

    for (var j = 0; j < gh - 1; j++) {
      for (var i = 0; i < gw - 1; i++) {
        var a = field[j * gw + i];
        var b = field[j * gw + i + 1];
        var c = field[(j + 1) * gw + i + 1];
        var d = field[(j + 1) * gw + i];

        if (!isNum(a) || !isNum(b) || !isNum(c) || !isNum(d)) continue;

        var mn = Math.min(a, b, c, d);
        var mx = Math.max(a, b, c, d);
        var k0 = Math.ceil(mn / minor);
        var k1 = Math.floor(mx / minor);

        for (var k = k0; k <= k1; k++) {
          var Lv = k * minor;
          var pts = [];

          if ((a < Lv) !== (b < Lv)) {
            pts.push(i * S + (Lv - a) / ((b - a) || 1e-9) * S, j * S);
          }
          if ((b < Lv) !== (c < Lv)) {
            pts.push((i + 1) * S, j * S + (Lv - b) / ((c - b) || 1e-9) * S);
          }
          if ((d < Lv) !== (c < Lv)) {
            pts.push(i * S + (Lv - d) / ((c - d) || 1e-9) * S, (j + 1) * S);
          }
          if ((a < Lv) !== (d < Lv)) {
            pts.push(i * S, j * S + (Lv - a) / ((d - a) || 1e-9) * S);
          }

          if (pts.length < 4) continue;

          var isMajor = (k % majorEvery === 0);
          var targetPath = isMajor ? pMajor : pMinor;
          targetPath.moveTo(pts[0], pts[1]);
          targetPath.lineTo(pts[2], pts[3]);
          if (pts.length === 8) {
            targetPath.moveTo(pts[4], pts[5]);
            targetPath.lineTo(pts[6], pts[7]);
          }

          if (isMajor && labels.length < 100) {
            var mx2 = (pts[0] + pts[2]) / 2;
            var my2 = (pts[1] + pts[3]) / 2;
            if (mx2 > 22 && mx2 < vw - 22 && my2 > 22 && my2 < vh - 22) {
              var key = k + ':' + Math.floor(mx2 / LBL_STEP_PX) + ':' + Math.floor(my2 / LBL_STEP_PX);
              if (!taken[key]) {
                taken[key] = 1;
                var gx2 = (b + c - a - d) / 2;
                var gy2 = (d + c - a - b) / 2;
                var ang = Math.atan2(gx2, -gy2);
                if (ang > Math.PI / 2) ang -= Math.PI;
                if (ang < -Math.PI / 2) ang += Math.PI;
                labels.push({ x: mx2, y: my2, a: ang, t: Lv });
              }
            }
          }
        }
      }
    }

    return { minor: pMinor, major: pMajor, labels: labels };
  }

  function ensureOverlaysCache() {
    var key = [
      gw, gh, S,
      state.f.toFixed(3),
      map.getZoom(),
      lo.toFixed(2), hi.toFixed(2)
    ].join('|');

    if (key === cacheKey && cachedFronts && cachedIso) return;
    cachedFronts = computeFrontsData();
    cachedIso = computeIsoData();
    cacheKey = key;
  }

  function drawFrontsOverlay() {
    if (!showFronts || !cachedFronts) return;
    var layers = [
      { path: cachedFronts.weak, w: 1.0, a: 0.55 },
      { path: cachedFronts.mod, w: 1.5, a: 0.82 },
      { path: cachedFronts.strong, w: 2.1, a: 1.0 }
    ];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (var i = 0; i < layers.length; i++) {
      var l = layers[i];
      ctx.lineWidth = l.w + 1.6;
      ctx.strokeStyle = 'rgba(0,0,0,' + (0.3 * l.a) + ')';
      ctx.stroke(l.path);

      ctx.lineWidth = l.w;
      ctx.strokeStyle = 'rgba(255,255,255,' + l.a + ')';
      ctx.stroke(l.path);
    }
    ctx.restore();
  }

  function drawIsoOverlay() {
    if (!showIso || !cachedIso) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.lineWidth = 0.55;
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.stroke(cachedIso.minor);

    ctx.lineWidth = 0.95;
    ctx.strokeStyle = 'rgba(255,255,255,0.86)';
    ctx.stroke(cachedIso.major);

    ctx.font = '600 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.6;

    var labels = cachedIso.labels;
    for (var q = 0; q < labels.length; q++) {
      var lb = labels[q];
      ctx.save();
      ctx.translate(lb.x, lb.y);
      ctx.rotate(lb.a);
      var txt = (Math.round(lb.t * 10) / 10) + '°';
      ctx.strokeStyle = 'rgba(0,0,0,0.68)';
      ctx.strokeText(txt, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function render() {
    rafId = 0;
    if (!isOn || !gridModel || !ctx || !cv) return;

    var c = map.getContainer();
    var W = c.clientWidth;
    var H = c.clientHeight;
    if (!W || !H) return;

    var targetW = Math.round(W * MAX_DPR);
    var targetH = Math.round(H * MAX_DPR);
    if (cv.width !== targetW || cv.height !== targetH) {
      cv.width = targetW;
      cv.height = targetH;
      cv.style.width = W + 'px';
      cv.style.height = H + 'px';
      dirty.geo = true;
    }

    if (dirty.geo || !field || vw !== W || vh !== H) {
      vw = W;
      vh = H;
      buildGeo();
      dirty.geo = false;
      dirty.field = true;
      dirty.range = true;
      dirty.overlays = true;
    }

    if (dirty.field) {
      computeField();
      dirty.field = false;
      dirty.overlays = true;
    }

    if (dirty.range) {
      computeRange();
      dirty.range = false;
      dirty.overlays = true;
      updateLegend();
    }

    if (dirty.overlays || !cachedFronts || !cachedIso) {
      ensureOverlaysCache();
      dirty.overlays = false;
    }

    ctx.setTransform(MAX_DPR, 0, 0, MAX_DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    paintColorField();
    drawFrontsOverlay();
    drawIsoOverlay();

    if (window.LAND && typeof LAND.ready === 'function' && LAND.ready() && typeof LAND.clip === 'function') {
      try {
        LAND.clip(ctx, map, W, H);
      } catch (err) {
        console.warn('LAND.clip error:', err);
      }
    }
  }

  function scheduleRender() {
    if (rafId) return;
    rafId = requestAnimationFrame(render);
  }

  function clearCanvas() {
    if (!ctx || !cv) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
  }

  /* ===== قراءة النقطة والتحليل الحراري عند النقر ===== */
  function analyzePoint(lat, lon) {
    var v = sampleRawGrid(lat, lon, state.f);
    if (!isNum(v)) return null;

    var stepDeg = 0.03; // ~3.3 كم
    var cosLat = Math.max(0.15, Math.cos(lat * Math.PI / 180));

    var tNorth = sampleRawGrid(lat + stepDeg, lon, state.f);
    var tSouth = sampleRawGrid(lat - stepDeg, lon, state.f);
    var tEast = sampleRawGrid(lat, lon + stepDeg, state.f);
    var tWest = sampleRawGrid(lat, lon - stepDeg, state.f);

    var gradMag = null;
    var gradDir = null;
    var sideDelta = null;

    if (isNum(tNorth) && isNum(tSouth) && isNum(tEast) && isNum(tWest)) {
      var dTdLat = (tNorth - tSouth) / (2 * stepDeg * 111.0); // °م/كم شمالاً
      var dTdLon = (tEast - tWest) / (2 * stepDeg * cosLat * 111.0); // °م/كم شرقاً
      gradMag = Math.sqrt(dTdLat * dTdLat + dTdLon * dTdLon);

      // اتجاه التدرّج (نحو المياه الأدفأ) بالدرجات من الشمال مع عقارب الساعة
      var rad = Math.atan2(dTdLon, dTdLat);
      gradDir = ((rad * 180 / Math.PI) + 360) % 360;

      var spanLocal = Math.max(
        Math.abs(tNorth - tSouth),
        Math.abs(tEast - tWest)
      );
      sideDelta = spanLocal;
    }

    var frontLevel = 'لا يوجد فاصل واضح';
    if (isNum(gradMag)) {
      if (gradMag >= FRONT_THRESHOLDS.strong) frontLevel = 'فاصل حراري قوي';
      else if (gradMag >= FRONT_THRESHOLDS.moderate) frontLevel = 'فاصل حراري متوسط';
      else if (gradMag >= FRONT_THRESHOLDS.weak) frontLevel = 'تباين حراري خفيف';
    }

    return {
      temp: v,
      grad: gradMag,
      gradDir: gradDir,
      sideDelta: sideDelta,
      frontLevel: frontLevel
    };
  }

  function refreshReadout(lat, lon) {
    if (!ui || !ui.read) return;
    var res = analyzePoint(lat, lon);
    if (!res) {
      ui.read.textContent = 'لا توجد بيانات حرارة متاحة في هذه النقطة.';
      return;
    }

    var lines = [
      '🌡️ حرارة السطح: <b>' + res.temp.toFixed(1) + ' °م</b>' +
      ' <span style="opacity:0.8">(' + lat.toFixed(3) + '°, ' + lon.toFixed(3) + '°)</span>'
    ];

    if (isNum(res.grad)) {
      var dirTxt = compassDirAr(res.gradDir);
      lines.push(
        '〰️ التدرّج: <b>' + res.grad.toFixed(2) + ' °م/كم</b> — <b>' + res.frontLevel + '</b>' +
        ' <span style="opacity:0.85">(أدفأ نحو ' + dirTxt + ')</span>'
      );
      if (isNum(res.sideDelta) && res.sideDelta >= 0.2) {
        lines.push('↔️ فرق محلي (~6.6 كم): <b>' + res.sideDelta.toFixed(2) + ' °م</b>');
      }
    }

    ui.read.innerHTML = lines.join('<br>');
  }

  /* ===== تحميل البيانات ===== */
  function loadForecast() {
    if (loading) return;
    loading = true;
    if (ui && ui.read) ui.read.textContent = 'جاري تحميل بيانات الحرارة...';

    var sep = DATA_URL.indexOf('?') === -1 ? '?' : '&';
    var url = DATA_URL + sep + 't=' + Date.now();

    fetch(url, { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) {
        var layer = d && d.layers && d.layers.tem;
        if (!layer) {
          if (ui && ui.read) ui.read.textContent = 'لا توجد طبقة حرارة (tem) في الملف الحالي.';
          loading = false;
          return;
        }

        var norm = normalizeGrid(layer);
        if (!norm || !norm.sst || norm.W < 2 || norm.H < 2) {
          if (ui && ui.read) ui.read.textContent = 'بيانات الحرارة غير مكتملة.';
          loading = false;
          return;
        }

        gridModel = norm;

        if (Array.isArray(layer.times) && layer.times.length > 0) {
          baseMs = Date.parse(layer.times[0]);
          if (isNaN(baseMs)) baseMs = Date.now();
          stepMs = layer.times.length > 1
            ? Math.max(1, Date.parse(layer.times[1]) - baseMs)
            : 10800000;
        } else {
          baseMs = Date.now();
          stepMs = 10800000;
        }

        var nowIdx = (Date.now() - baseMs) / stepMs;
        state.f = clamp(isNaN(nowIdx) ? 0 : nowIdx, 0, Math.max(0, gridModel.T - 1));

        if (ui && ui.slider) {
          ui.slider.max = Math.max(0, gridModel.T - 1);
          ui.slider.value = state.f;
        }

        updateTimeLabel();
        if (ui && ui.read && !state.lastClick) {
          ui.read.textContent = 'اضغط على البحر لقراءة الحرارة والتدرّج والفواصل.';
        }

        loading = false;
        dirty.geo = true;
        dirty.field = true;
        dirty.range = true;
        dirty.overlays = true;
        scheduleRender();

        if (state.lastClick) {
          refreshReadout(state.lastClick.lat, state.lastClick.lng);
        }
      })
      .catch(function () {
        if (ui && ui.read) ui.read.textContent = 'تعذّر تحميل بيانات الحرارة.';
        loading = false;
      });
  }

  function turnOn() {
    isOn = true;
    if (ui && ui.panel) ui.panel.style.display = 'block';
    if (window.LAND && typeof LAND.load === 'function') {
      LAND.load(function () {
        if (isOn) scheduleRender();
      });
    }
    if (gridModel) {
      dirty.geo = true;
      dirty.field = true;
      dirty.range = true;
      dirty.overlays = true;
      scheduleRender();
    } else {
      loadForecast();
    }
  }

  function turnOff() {
    isOn = false;
    stopPlayback();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (ui && ui.panel) ui.panel.style.display = 'none';
    clearCanvas();
  }

  function bindControls() {
    if (L.DomEvent && ui && ui.panel) {
      L.DomEvent.disableClickPropagation(ui.panel);
      L.DomEvent.disableScrollPropagation(ui.panel);
    }

    if (ui.play) {
      ui.play.onclick = function () {
        togglePlayback();
      };
    }

    if (ui.reload) {
      ui.reload.onclick = function () {
        loadForecast();
      };
    }

    if (ui.slider) {
      ui.slider.oninput = function () {
        stopPlayback();
        state.f = parseFloat(ui.slider.value) || 0;
        updateTimeLabel();
        dirty.field = true;
        dirty.overlays = true;
        if (autoRange) dirty.range = true;
        scheduleRender();
        if (state.lastClick) refreshReadout(state.lastClick.lat, state.lastClick.lng);
      };
    }

    if (ui.bColor) {
      ui.bColor.onclick = function () {
        showColor = !showColor;
        ui.bColor.className = showColor ? 'on' : '';
        scheduleRender();
      };
    }

    if (ui.bIso) {
      ui.bIso.onclick = function () {
        showIso = !showIso;
        ui.bIso.className = showIso ? 'on' : '';
        dirty.overlays = true;
        scheduleRender();
      };
    }

    if (ui.bFront) {
      ui.bFront.onclick = function () {
        showFronts = !showFronts;
        ui.bFront.className = showFronts ? 'on' : '';
        dirty.overlays = true;
        scheduleRender();
      };
    }

    if (ui.bAuto) {
      ui.bAuto.onclick = function () {
        if (autoRange) {
          // الانتقال إلى مقياس ثابت/مثبت على المدى الحالي
          autoRange = false;
          lockedRange = { lo: lo, hi: hi };
          ui.bAuto.className = '';
          ui.bAuto.textContent = '🔒 مقياس مثبت';
        } else {
          autoRange = true;
          lockedRange = null;
          ui.bAuto.className = 'on';
          ui.bAuto.textContent = '🎯 مقياس تلقائي';
        }
        dirty.range = true;
        dirty.overlays = true;
        scheduleRender();
      };
    }
  }

  function init(m) {
    map = m;
    cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:450';
    map.getContainer().appendChild(cv);
    ctx = cv.getContext('2d');

    ui = buildUI();
    updateLegend();
    bindControls();

    map.on('moveend zoomend resize', function () {
      if (!isOn) return;
      dirty.geo = true;
      dirty.field = true;
      dirty.overlays = true;
      if (autoRange) dirty.range = true;
      scheduleRender();
    });

    map.on('click', function (e) {
      if (!isOn || !gridModel) return;

      if (window.LAND && typeof LAND.isLand === 'function') {
        try {
          if (LAND.isLand(e.containerPoint.x, e.containerPoint.y)) {
            state.lastClick = null;
            if (ui && ui.read) ui.read.textContent = 'يابسة — لا توجد بيانات حرارة هنا.';
            return;
          }
        } catch (err) {}
      }

      state.lastClick = { lat: e.latlng.lat, lng: e.latlng.lng };
      refreshReadout(e.latlng.lat, e.latlng.lng);
    });
  }

  window.TEMP = {
    toggle: function () { if (isOn) turnOff(); else turnOn(); },
    on: function () { if (!isOn) turnOn(); },
    off: function () { if (isOn) turnOff(); },
    isOn: function () { return isOn; },
    reload: loadForecast
  };

  var started = false;
  L.Map.addInitHook(function () {
    if (started) return;
    started = true;
    var m = this;
    m.whenReady(function () { init(m); });
  });
})();
