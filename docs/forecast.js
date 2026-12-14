/* forecast.js
   تيارات وأمواج متحركة بأسلوب Windy (توقعات 72 ساعة).
   التيارات والأمواج: مقياس Windy + شفافية تتبع الزوم + أسماء فوق الألوان.
   شريط الزمن بأسلوب Windy: زر تشغيل + أيام + خط ذهبي مع فقاعة ساعة + شريط ألوان بعرض الشاشة.
   الصورة تبقى ظاهرة وتتبع الخريطة أثناء التقريب والتحريك. */
(function () {
  'use strict';

  var DATA_URL = 'forecast_latest.json';
  var KN = 1.943844;
  var CELL = 10;        // حجم خلية شبكة السرعات (بكسل)
  var TL = 60;          // طول سجل الأثر (إطارات)
  var STRIDE = 3;       // كل كم إطار نضع رأس خط في الأثر
  var DASH = 7;         // طول شرطة الموج (بكسل) ثابت مهما كانت سرعة الرسم
  var OV_ALPHA = 235;   // قوة تلوين الخلفية (0 = بدون، 255 = كامل)
  var ALPHAS = [0.95, 0.65, 0.38, 0.16];
  var LINE_RGB = '255,255,235';
  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var COMPASS = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  var DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  // أيقونات خطية (بدل الإيموجي)
  function svgIc(inner, fill) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px;flex:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:' + (fill ? 'currentColor' : 'none') + '">' + inner + '</svg>';
  }
  var IC_PAUSE = svgIc('<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>', true);
  var IC_PLAY = svgIc('<path d="M7 5v14l12-7z"/>', true);
  var IC_DOWN = svgIc('<path d="M6 9l6 6 6-6"/>', false);
  var IC_UP = svgIc('<path d="M6 15l6-6 6 6"/>', false);

  // ===== قناع البحر (يعتمد على land.js) =====
  var seaMask = null, seaArr = null, seaW = 0, seaH = 0;
  var maskOK = false, drawAnyway = false;
  var VIEW = null, viewVer = 0;
  var HELD = null;   // المشهد الذي رُسمت به الصورة الظاهرة حالياً
  var MOVING = false; // الخريطة تتحرك الآن: نوقف الرسم ونُبقي الصورة

  function isSea(x, y) {
    if (!maskOK || !seaArr) return true;
    var xi = x | 0, yi = y | 0;
    if (xi < 0 || yi < 0 || xi >= seaW || yi >= seaH) return false;
    return seaArr[yi * seaW + xi] === 1;
  }
  function canDraw() {
    if (MOVING) return false;
    if (maskOK) return true;
    return drawAnyway && !(window.LAND && LAND.ready());
  }

  // ===== الألوان (أسلوب Windy) =====
  // التيارات (km/h): محور الموضع 0..5 يطابق تسميات Windy بالتباعد المتساوي
  var CUR_KM = [0, 0.7, 1.4, 2.9, 3.6, 5.8];
  var CUR_STOPS = [[0, '#46379a'], [1, '#2f6fd8'], [1.5, '#2fa6b0'], [2, '#3db35a'], [2.15, '#c9d84a'], [2.33, '#f0a03a'], [2.6, '#e0402a'], [3.2, '#b01e2e'], [5, '#6e0a1a']];
  // الأمواج (m): أزرق فاتح 0.1-0.5، أزرق داكن 0.5-1.5، والباقي أحمر
  var WAV_M = [0, 0.1, 0.5, 1, 1.5, 2, 6, 9];
  var WAV_STOPS = [[0, '#8fd8f0'], [1, '#8fd8f0'], [2, '#5ab8e6'], [3, '#2f5fc8'], [4, '#1f3a9c'], [5, '#e0402a'], [6, '#c0202e'], [7, '#8a0f1f']];
  // تحويل قيمة إلى موضع على مقياس Windy (تباعد متساوٍ بين التسميات)
  function scalePos(a, v) {
    if (!(v > 0)) return 0;
    for (var i = 1; i < a.length; i++) {
      if (v <= a[i]) return (i - 1) + (v - a[i - 1]) / (a[i] - a[i - 1]);
    }
    return a.length - 1;
  }

  function hex2rgb(h) {
    return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)];
  }
  function makePal(stops) {
    var max = stops[stops.length - 1][0], lut = [], rgb = [];
    for (var i = 0; i < 256; i++) {
      var v = i / 255 * max, k = 1;
      while (k < stops.length - 1 && v > stops[k][0]) k++;
      var a = stops[k - 1], b = stops[k];
      var t = (v - a[0]) / (b[0] - a[0]);
      if (t < 0) t = 0;
      if (t > 1) t = 1;
      var ca = hex2rgb(a[1]), cb = hex2rgb(b[1]);
      var r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
      var g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
      var bl2 = Math.round(ca[2] + (cb[2] - ca[2]) * t);
      lut.push('rgb(' + r + ',' + g + ',' + bl2 + ')');
      rgb.push([r, g, bl2]);
    }
    return { lut: lut, rgb: rgb, max: max, stops: stops };
  }
  function colorOf(pal, v) {
    var i = Math.round(v / pal.max * 255);
    if (i < 0) i = 0;
    if (i > 255) i = 255;
    return pal.lut[i];
  }
  var CUR_PAL = makePal(CUR_STOPS);
  var WAV_PAL = makePal(WAV_STOPS);

  // ===== الشبكات =====
  function makeGrid(layer) {
    var lats = layer.lats, lons = layer.lons;
    var H = lats.length, W = lons.length;
    return {
      H: H, W: W, T: layer.times.length, times: layer.times,
      lat0: lats[0], lon0: lons[0],
      dlat: (lats[H - 1] - lats[0]) / (H - 1),
      dlon: (lons[W - 1] - lons[0]) / (W - 1)
    };
  }
  function flat(arr, g) {
    var out = new Float32Array(g.T * g.H * g.W), n = 0;
    for (var t = 0; t < g.T; t++) {
      for (var y = 0; y < g.H; y++) {
        var row = arr[t][y];
        for (var x = 0; x < g.W; x++) {
          var v = row[x];
          out[n++] = (v === null || v === undefined) ? NaN : v;
        }
      }
    }
    return out;
  }
  function buildCur(layer) {
    var g = makeGrid(layer);
    g.u = flat(layer.u, g);
    g.v = flat(layer.v, g);
    return g;
  }
  function buildWav(layer) {
    var g = makeGrid(layer);
    g.hs = flat(layer.hs, g);
    var dr = flat(layer.dir, g);
    g.wu = new Float32Array(dr.length);
    g.wv = new Float32Array(dr.length);
    for (var i = 0; i < dr.length; i++) {
      var d = dr[i] * Math.PI / 180;
      g.wu[i] = -Math.sin(d);
      g.wv[i] = -Math.cos(d);
    }
    return g;
  }
  function bl(g, arr, t, y0, x0, fx, fy) {
    var base = (t * g.H + y0) * g.W + x0;
    var a = arr[base], b = arr[base + 1], c = arr[base + g.W], d = arr[base + g.W + 1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }
  function sample(g, arr, f, lat, lon) {
    var y = (lat - g.lat0) / g.dlat, x = (lon - g.lon0) / g.dlon;
    if (!(y >= 0 && x >= 0 && y <= g.H - 1 && x <= g.W - 1)) return NaN;
    var y0 = Math.min(Math.floor(y), g.H - 2), x0 = Math.min(Math.floor(x), g.W - 2);
    var fy = y - y0, fx = x - x0;
    if (f < 0) f = 0;
    if (f > g.T - 1) f = g.T - 1;
    var t0 = Math.min(Math.floor(f), g.T - 2);
    if (t0 < 0) t0 = 0;
    var t1 = Math.min(t0 + 1, g.T - 1), w = f - t0;
    var v0 = bl(g, arr, t0, y0, x0, fx, fy);
    if (w <= 0 || t1 === t0) return v0;
    return v0 * (1 - w) + bl(g, arr, t1, y0, x0, fx, fy) * w;
  }

  // تنعيم خفيف للشبكة (يتجاهل الخلايا الفارغة)
  function smoothArr(g, src) {
    var H = g.H, W = g.W, T = g.T, out = new Float32Array(src.length);
    for (var t = 0; t < T; t++) {
      var tb = t * H * W;
      for (var y = 0; y < H; y++) {
        for (var x = 0; x < W; x++) {
          var i = tb + y * W + x, c = src[i];
          if (c !== c) { out[i] = NaN; continue; }
          var sum = c * 4, wt = 4, a;
          if (x > 0) { a = src[i - 1]; if (a === a) { sum += a * 2; wt += 2; } }
          if (x < W - 1) { a = src[i + 1]; if (a === a) { sum += a * 2; wt += 2; } }
          if (y > 0) { a = src[i - W]; if (a === a) { sum += a * 2; wt += 2; } }
          if (y < H - 1) { a = src[i + W]; if (a === a) { sum += a * 2; wt += 2; } }
          out[i] = sum / wt;
        }
      }
    }
    return out;
  }

  // استيفاء مكاني يتجاهل الخلايا الفارغة، ثم استيفاء زمني
  function spat(g, arr, t, y0, fy, x0, fx) {
    var W = g.W, base = (t * g.H + y0) * W + x0;
    var a = arr[base], b = arr[base + 1], c = arr[base + W], d = arr[base + W + 1];
    var w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
    var s = 0, ws = 0;
    if (a === a) { s += a * w0; ws += w0; }
    if (b === b) { s += b * w1; ws += w1; }
    if (c === c) { s += c * w2; ws += w2; }
    if (d === d) { s += d * w3; ws += w3; }
    return ws < 0.4 ? NaN : s / ws;
  }
  function tm(g, arr, t0, t1, w, y0, fy, x0, fx) {
    var a = spat(g, arr, t0, y0, fy, x0, fx);
    if (w <= 0 || t1 === t0) return a;
    var b = spat(g, arr, t1, y0, fy, x0, fx);
    if (a !== a) return b;
    if (b !== b) return a;
    return a * (1 - w) + b * w;
  }

  // ===== هندسة المشهد (بكسل <-> إحداثيات) =====
  function mercY(lat) {
    var s = Math.sin(lat * Math.PI / 180);
    s = Math.max(-0.9999, Math.min(0.9999, s));
    return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  }
  function makeView(map, W, H) {
    var z = map.getZoom(), s = 256 * Math.pow(2, z);
    var tl = map.containerPointToLatLng([0, 0]);
    var zf = Math.pow(2, (z - 7) * 0.4);
    if (zf < 0.7) zf = 0.7;
    if (zf > 2) zf = 2;
    return {
      W: W, H: H, s: s, zf: zf,
      ox: (tl.lng + 180) / 360 * s, oy: mercY(tl.lat) * s,
      gw: Math.ceil(W / CELL) + 2, gh: Math.ceil(H / CELL) + 2,
      ver: ++viewVer
    };
  }
  function pxLon(v, x) { return (v.ox + x) / v.s * 360 - 180; }
  function pxLat(v, y) {
    var n = Math.PI - 2 * Math.PI * (v.oy + y) / v.s;
    return Math.atan(Math.sinh(n)) * 180 / Math.PI;
  }

  function mkCanvas(container, z) {
    var c = document.createElement('canvas');
    c.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;z-index:' + z;
    container.appendChild(c);
    return c;
  }

  // ===== الجسيمات المتحركة =====
  function Flow(map, kind, g, off, pal, dens, lineW, z) {
    this.map = map;
    this.kind = kind;
    this.g = g;
    this.off = off;
    this.pal = pal;
    this.dens = dens;
    this.lw = lineW;
    this.on = false;
    this.n = 0;
    this.o = { vx: 0, vy: 0 };
    this.geoVer = -1;
    this.lastF = -99;
    this.ovF = -99;
    this.ovDirty = true;
    this.stagger = true;
    this.xf = false;
    var c = map.getContainer();
    this.ov = mkCanvas(c, z - 2);
    this.ox = this.ov.getContext('2d');
    this.cv = mkCanvas(c, z);
    this.ctx = this.cv.getContext('2d');
    this.small = document.createElement('canvas');
    this.sx = this.small.getContext('2d');
    this.resize();
  }
  // درجة تلاشي الألوان مع الزوم: 0 = بعيد، 1 = قريب جداً
  Flow.prototype.zoomFade = function () {
    var f = (this.map.getZoom() - 8) / 4;
    return f < 0 ? 0 : (f > 1 ? 1 : f);
  };
  // تحريك/تكبير الصورة الحالية لتتبع الخريطة أثناء اللمس (بدون إعادة رسم)
  Flow.prototype.xform = function (tx, ty, sc, anim) {
    var t = 'translate(' + tx + 'px,' + ty + 'px) scale(' + sc + ')';
    var tr = anim ? 'transform 0.25s cubic-bezier(0,0,0.25,1)' : 'none';
    this.cv.style.transition = tr;
    this.ov.style.transition = tr;
    this.cv.style.transform = t;
    this.ov.style.transform = t;
    this.xf = true;
  };
  Flow.prototype.xclear = function () {
    this.cv.style.transition = 'none';
    this.ov.style.transition = 'none';
    this.cv.style.transform = '';
    this.ov.style.transform = '';
    this.xf = false;
  };
  Flow.prototype.resize = function () {
    var c = this.map.getContainer(), W = c.clientWidth, H = c.clientHeight;
    this.xclear();
    this.cv.width = Math.round(W * DPR);
    this.cv.height = Math.round(H * DPR);
    this.cv.style.width = W + 'px';
    this.cv.style.height = H + 'px';
    this.ov.width = W;
    this.ov.height = H;
    this.ov.style.width = W + 'px';
    this.ov.style.height = H + 'px';
    this.geoVer = -1;
  };
  Flow.prototype.clear = function () {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    this.ox.setTransform(1, 0, 0, 1, 0, 0);
    this.ox.clearRect(0, 0, this.ov.width, this.ov.height);
  };
  Flow.prototype.reset = function () {
    this.xclear();
    this.clear();
    this.geoVer = -1;
    this.ovDirty = true;
  };
  Flow.prototype.alloc = function () {
    var zf = this.zoomFade();
    var n = Math.round(Math.max(300, Math.min(2000, VIEW.W * VIEW.H / this.dens * (1 - 0.5 * zf))));
    this.n = n;
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.age = new Float32Array(n);
    this.max = new Float32Array(n);
    this.cnt = new Uint8Array(n);
    this.hd = new Uint8Array(n);
    this.tx = new Float32Array(n * TL);
    this.ty = new Float32Array(n * TL);
    for (var i = 0; i < n; i++) { this.max[i] = 1; this.age[i] = 1; }
    this.stagger = true;
  };
  Flow.prototype.buildGeo = function () {
    var v = VIEW, g = this.g, gw = v.gw, gh = v.gh, i, j;
    this.cx0 = new Int16Array(gw);
    this.cfx = new Float32Array(gw);
    this.ry0 = new Int16Array(gh);
    this.rfy = new Float32Array(gh);
    for (i = 0; i < gw; i++) {
      var x = (pxLon(v, i * CELL) - g.lon0) / g.dlon;
      if (!(x >= 0 && x <= g.W - 1)) { this.cx0[i] = -1; }
      else { var x0 = Math.min(Math.floor(x), g.W - 2); this.cx0[i] = x0; this.cfx[i] = x - x0; }
    }
    for (j = 0; j < gh; j++) {
      var y = (pxLat(v, j * CELL) - g.lat0) / g.dlat;
      if (!(y >= 0 && y <= g.H - 1)) { this.ry0[j] = -1; }
      else { var y0 = Math.min(Math.floor(y), g.H - 2); this.ry0[j] = y0; this.rfy[j] = y - y0; }
    }
    this.vx = new Float32Array(gw * gh);
    this.vy = new Float32Array(gw * gh);
    this.small.width = gw;
    this.small.height = gh;
    this.img = this.sx.createImageData(gw, gh);
    this.geoVer = v.ver;
    this.ov.style.opacity = (1 - 0.72 * this.zoomFade()).toFixed(2);
    this.alloc();
  };
  Flow.prototype.buildRaster = function (f) {
    var v = VIEW, g = this.g, gw = v.gw, gh = v.gh, T = g.T;
    var ff = f - this.off;
    if (ff < 0) ff = 0;
    if (ff > T - 1) ff = T - 1;
    var t0 = Math.min(Math.floor(ff), T - 2);
    if (t0 < 0) t0 = 0;
    var t1 = Math.min(t0 + 1, T - 1), w = ff - t0;
    var isCur = (this.kind === 'cur'), zf = v.zf, pal = this.pal;
    var dt = this.img.data, vxA = this.vx, vyA = this.vy;
    for (var j = 0; j < gh; j++) {
      var y0 = this.ry0[j], fy = this.rfy[j];
      for (var i = 0; i < gw; i++) {
        var idx = j * gw + i, p = idx * 4, x0 = this.cx0[i];
        var ok = false;
        if (y0 >= 0 && x0 >= 0) {
          var fx = this.cfx[i];
          if (isCur) {
            var u = tm(g, g.u, t0, t1, w, y0, fy, x0, fx);
            var vv = tm(g, g.v, t0, t1, w, y0, fy, x0, fx);
            if (u === u && vv === vv) {
              var s = Math.sqrt(u * u + vv * vv);
              if (s > 0.004) {
                var px = 0.15 + 0.35 * s;
                if (px > 0.5) px = 0.5;
                px *= zf;
                vxA[idx] = u / s * px;
                vyA[idx] = -vv / s * px;
                this.setColor(dt, p, pal, scalePos(CUR_KM, s * 3.6));
                ok = true;
              }
            }
          } else {
            var h = tm(g, g.hs, t0, t1, w, y0, fy, x0, fx);
            var wu = tm(g, g.wu, t0, t1, w, y0, fy, x0, fx);
            var wv = tm(g, g.wv, t0, t1, w, y0, fy, x0, fx);
            if (h === h && wu === wu && wv === wv) {
              var m = Math.sqrt(wu * wu + wv * wv);
              if (m > 1e-4) {
                var pw = 0.2 + 0.1 * h;
                if (pw > 0.5) pw = 0.5;
                pw *= zf;
                vxA[idx] = wu / m * pw;
                vyA[idx] = -wv / m * pw;
                this.setColor(dt, p, pal, scalePos(WAV_M, h));
                ok = true;
              }
            }
          }
        }
        if (!ok) {
          vxA[idx] = NaN;
          vyA[idx] = NaN;
          dt[p + 3] = 0;
        }
      }
    }
  };
  Flow.prototype.setColor = function (dt, p, pal, val) {
    var ci = Math.round(val / pal.max * 255);
    if (ci < 0) ci = 0;
    if (ci > 255) ci = 255;
    var c = pal.rgb[ci];
    dt[p] = c[0];
    dt[p + 1] = c[1];
    dt[p + 2] = c[2];
    dt[p + 3] = OV_ALPHA;
  };
  Flow.prototype.drawOverlay = function () {
    var v = VIEW, o = this.ox;
    this.sx.putImageData(this.img, 0, 0);
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.clearRect(0, 0, this.ov.width, this.ov.height);
    o.imageSmoothingEnabled = true;
    o.drawImage(this.small, -CELL / 2, -CELL / 2, v.gw * CELL, v.gh * CELL);
    if (maskOK && seaMask) {
      o.globalCompositeOperation = 'destination-in';
      o.drawImage(seaMask, 0, 0, v.W, v.H);
      o.globalCompositeOperation = 'source-over';
    }
    this.ovDirty = false;
  };
  // سرعة الجسيم عند نقطة (بكسل/إطار)
  Flow.prototype.vel = function (x, y, o) {
    var v = VIEW, gw = v.gw, gh = v.gh;
    var gx = x / CELL, gy = y / CELL;
    var i0 = gx | 0, j0 = gy | 0;
    if (i0 >= gw - 1) i0 = gw - 2;
    if (j0 >= gh - 1) j0 = gh - 2;
    var fx = gx - i0, fy = gy - j0, b = j0 * gw + i0;
    var vx = this.vx, vy = this.vy;
    var w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
    var sx = 0, sy = 0, ws = 0, a;
    a = vx[b]; if (a === a) { sx += a * w0; sy += vy[b] * w0; ws += w0; }
    a = vx[b + 1]; if (a === a) { sx += a * w1; sy += vy[b + 1] * w1; ws += w1; }
    a = vx[b + gw]; if (a === a) { sx += a * w2; sy += vy[b + gw] * w2; ws += w2; }
    a = vx[b + gw + 1]; if (a === a) { sx += a * w3; sy += vy[b + gw + 1] * w3; ws += w3; }
    if (ws < 0.5) return false;
    o.vx = sx / ws;
    o.vy = sy / ws;
    return true;
  };
  Flow.prototype.spawn = function (i) {
    var v = VIEW, o = this.o;
    for (var t = 0; t < 12; t++) {
      var x = Math.random() * v.W, y = Math.random() * v.H;
      if (!isSea(x, y)) continue;
      if (!this.vel(x, y, o)) continue;
      var mx = this.kind === 'wav' ? 70 + Math.random() * 60 : 150 + Math.random() * 120;
      this.px[i] = x;
      this.py[i] = y;
      this.max[i] = mx;
      this.age[i] = this.stagger ? Math.random() * mx * 0.85 : 0;
      this.hd[i] = 0;
      this.tx[i * TL] = x;
      this.ty[i * TL] = y;
      this.cnt[i] = 1;
      return;
    }
  };
  Flow.prototype.kill = function (i) {
    this.age[i] = this.max[i];
    this.cnt[i] = 0;
  };
  Flow.prototype.step = function (k) {
    var v = VIEW, W = v.W, H = v.H, o = this.o;
    for (var i = 0; i < this.n; i++) {
      if (this.age[i] >= this.max[i]) {
        this.spawn(i);
        if (this.age[i] >= this.max[i]) continue;
      }
      var x = this.px[i], y = this.py[i];
      if (!this.vel(x, y, o)) { this.kill(i); continue; }
      var nx = x + o.vx * k, ny = y + o.vy * k;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || !isSea(nx, ny)) { this.kill(i); continue; }
      this.px[i] = nx;
      this.py[i] = ny;
      var h = (this.hd[i] + 1) % TL;
      this.hd[i] = h;
      this.tx[i * TL + h] = nx;
      this.ty[i * TL + h] = ny;
      if (this.cnt[i] < TL) this.cnt[i]++;
      this.age[i] += k;
    }
    this.stagger = false;
  };
  Flow.prototype.draw = function () {
    var ctx = this.ctx, v = VIEW;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, v.W, v.H);
    var paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    var isWav = (this.kind === 'wav');
    for (var i = 0; i < this.n; i++) {
      var c = this.cnt[i];
      if (c < 2) continue;
      var m = c, rem = this.max[i] - this.age[i];
      if (rem < m) m = Math.floor(rem);
      if (m < 2) continue;
      var base = i * TL, hd = this.hd[i];
      var ax = this.tx[base + hd], ay = this.ty[base + hd];
      var b = 0, seg = 0, acc = 0;
      while (b < m - 1) {
        var nb = b + STRIDE;
        if (nb > m - 1) nb = m - 1;
        var idx = (hd - nb + TL * 2) % TL;
        var bx = this.tx[base + idx], by = this.ty[base + idx];
        var bk = (seg / 5) | 0;
        if (bk > 3) bk = 3;
        paths[bk].moveTo(ax, ay);
        paths[bk].lineTo(bx, by);
        if (isWav) {
          // أمواج: شرطة قصيرة بطول ثابت بالبكسل
          var ddx = bx - ax, ddy = by - ay;
          acc += Math.sqrt(ddx * ddx + ddy * ddy);
          if (acc >= DASH) break;
        }
        ax = bx;
        ay = by;
        b = nb;
        seg++;
      }
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = this.lw;
    for (var q = 0; q < 4; q++) {
      ctx.strokeStyle = 'rgba(' + LINE_RGB + ',' + ALPHAS[q] + ')';
      ctx.stroke(paths[q]);
    }
  };
  Flow.prototype.frame = function (f, k) {
    if (!VIEW || !canDraw()) return;
    if (this.geoVer !== VIEW.ver) {
      this.buildGeo();
      this.lastF = -99;
      this.ovDirty = true;
    }
    if (this.lastF < -90 || Math.abs(f - this.lastF) > 0.05) {
      this.buildRaster(f);
      this.lastF = f;
    }
    if (this.ovDirty || Math.abs(f - this.ovF) > 0.12) {
      this.drawOverlay();
      this.ovF = f;
    }
    this.step(k);
    this.draw();
    // الصورة الجديدة رُسمت بالمشهد الحالي: نُلغي أي تكبير/تحريك مؤقت
    HELD = VIEW;
    if (this.xf) this.xclear();
  };

  // ===== الواجهة =====
  function compass(deg) {
    return COMPASS[Math.round(deg / 45) % 8];
  }
  // شريط ألوان بأسلوب Windy: الأرقام فوق الألوان والوحدة في أول الشريط
  function gradient(stops, off) {
    var max = stops[stops.length - 1][0];
    var parts = [stops[0][1] + ' 0%'];
    for (var i = 0; i < stops.length; i++) {
      parts.push(stops[i][1] + ' ' + (off + stops[i][0] / max * (100 - off)).toFixed(1) + '%');
    }
    return 'linear-gradient(to right,' + parts.join(',') + ')';
  }
  function legendHtml(stops, vals, from, off, unit) {
    var n = vals.length - 1;
    var h = '<div class="fl" style="background:' + gradient(stops, off) + '"><span class="u">' + unit + '</span>';
    for (var i = from; i <= n; i++) {
      var x = off + i / n * (100 - off);
      var last = (i === n);
      h += '<span style="left:' + x.toFixed(1) + '%;transform:translateX(' + (last ? '-100%' : '-50%') + ');' + (last ? 'margin-left:-6px' : '') + '">' + vals[i] + '</span>';
    }
    return h + '</div>';
  }
  function legendCur() { return legendHtml(CUR_STOPS, CUR_KM, 0, 17, 'km/h'); }
  function legendWav() { return legendHtml(WAV_STOPS, WAV_M, 1, 13, 'm'); }

  function buildUI() {
    var st = document.createElement('style');
    st.textContent =
      /* اللوحة بعرض الشاشة كلها في الأسفل (أسلوب Windy) */
      'body #fpanel.box{left:0;right:0;bottom:0;transform:none;width:auto;max-width:none;margin:0;padding:0;border:0;border-radius:0;background:none;box-shadow:none;z-index:1001;font-size:12px;pointer-events:none}' +
      '#fpanel .frow{display:none}' +
      '#fbody{position:relative;background:none;border:0;padding:0;box-shadow:none}' +
      '#fpanel #ftl,#fpanel #fleg,#fpanel #fread{pointer-events:auto}' +
      /* بطاقة قراءة القيمة (تظهر بعد الضغط على الخريطة) */
      '#fread{position:absolute;left:10px;bottom:100%;margin-bottom:46px;max-width:calc(100% - 96px);box-sizing:border-box;background:rgba(11,24,41,.92);color:#e6f1fb;border:1px solid rgba(255,255,255,.10);border-radius:12px;padding:6px 10px;font-size:12px;line-height:1.5;box-shadow:0 4px 14px rgba(0,0,0,.28)}' +
      '#fread:empty{display:none}' +
      /* شريط الزمن */
      '#ftl{position:relative;display:flex;direction:ltr;height:46px;margin:0;box-shadow:0 -2px 8px rgba(0,0,0,.35)}' +
      '#fpanel #fPlay{flex:0 0 56px;width:56px;height:46px;padding:0;border:0;border-radius:0;background:#4a4a4a;color:#fff3e2;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 1px 2px rgba(0,0,0,.55))}' +
      '#fpanel #fPlay:active{background:#4a4a4a;opacity:.8}' +
      '#fPlay svg{width:28px!important;height:28px!important}' +
      '#ftrack{position:relative;flex:1;min-width:0;touch-action:none;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}' +
      '#ftrack::before{content:"";position:absolute;left:-6px;right:-6px;top:-40px;bottom:0}' +
      '#fdays{position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;background:#4a4a4a}' +
      '.fday{position:absolute;top:0;bottom:0;display:flex;align-items:center;justify-content:flex-start;padding-left:8px;box-sizing:border-box;color:#fff;font-size:16px;white-space:nowrap;direction:ltr;overflow:hidden}' +
      '.fday.alt{background:#3d3d3d}' +
      /* المؤشر: خط ذهبي رفيع + فقاعة الساعة (بدون دائرة) */
      '#fhd{position:absolute;top:0;bottom:0;left:0;width:0;pointer-events:none}' +
      '#fline{position:absolute;top:0;bottom:0;left:-1.25px;width:2.5px;background:rgba(212,152,10,.95)}' +
      '#fknob{display:none}' +
      '#fbub{position:absolute;bottom:100%;left:0;transform:translateX(calc(-50% + var(--sh,0px)));margin:0;box-sizing:border-box;min-width:78px;height:34px;line-height:34px;padding:0 14px;text-align:center;background:#d4980a;color:#fff;font-size:19px;font-weight:400;border-radius:18px 18px 0 0;white-space:nowrap;direction:ltr;box-shadow:none}' +
      '#fbub::after{content:"";position:absolute;left:calc(50% - var(--sh,0px));top:100%;margin-left:-9px;border-style:solid;border-width:10px 9px 0 9px;border-color:#d4980a transparent transparent transparent}' +
      /* شريط الألوان بعرض الشاشة */
      '#fleg .fl{position:relative;height:calc(32px + env(safe-area-inset-bottom,0px));direction:ltr;border-radius:0;overflow:hidden}' +
      '#fleg .fl span{position:absolute;top:0;line-height:32px;font-size:13.5px;font-weight:500;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.75);white-space:nowrap}' +
      '#fleg .fl span.u{left:10px;font-size:13px;font-weight:400}' +
      /* رفع حقوق الخريطة فوق اللوحة */
      'body.fp-open .leaflet-bottom{bottom:calc(84px + env(safe-area-inset-bottom,0px))}';
    document.head.appendChild(st);
    var p = document.createElement('div');
    p.id = 'fpanel';
    p.className = 'box';
    p.innerHTML =
      '<div class="frow"><button id="fbCur" disabled>التيارات</button><button id="fbWav" disabled>الأمواج</button>' +
      '<button id="fbHide" style="flex:0 0 36px;display:none"></button></div>' +
      '<div id="fbody" style="display:none">' +
      '<div id="fread"></div>' +
      '<div id="ftl"><button id="fPlay" aria-label="تشغيل / إيقاف">' + IC_PAUSE + '</button>' +
      '<div id="ftrack"><div id="fdays"></div><div id="fhd"><div id="fbub">--:--</div><div id="fline"></div><div id="fknob"></div></div></div></div>' +
      '<div id="fleg"></div></div>';
    document.body.appendChild(p);
    return {
      panel: p,
      bCur: document.getElementById('fbCur'),
      bWav: document.getElementById('fbWav'),
      bHide: document.getElementById('fbHide'),
      body: document.getElementById('fbody'),
      leg: document.getElementById('fleg'),
      play: document.getElementById('fPlay'),
      track: document.getElementById('ftrack'),
      days: document.getElementById('fdays'),
      hd: document.getElementById('fhd'),
      bub: document.getElementById('fbub'),
      read: document.getElementById('fread')
    };
  }

  function start(map, ui, d) {
    var layers = d.layers || {};
    var cur = layers.cur ? buildCur(layers.cur) : null;
    var wav = layers.wav ? buildWav(layers.wav) : null;
    var ref = cur || wav;
    if (!ref) { ui.bub.textContent = 'لا توجد بيانات'; return; }

    // تنعيم الحقول لتكون الدوامات متناسقة
    if (cur) {
      cur.u = smoothArr(cur, cur.u);
      cur.v = smoothArr(cur, cur.v);
      cur.u = smoothArr(cur, cur.u);
      cur.v = smoothArr(cur, cur.v);
    }
    if (wav) {
      wav.hs = smoothArr(wav, wav.hs);
      wav.wu = smoothArr(wav, wav.wu);
      wav.wv = smoothArr(wav, wav.wv);
    }

    var base = Date.parse(ref.times[0]);
    var step = ref.T > 1 ? (Date.parse(ref.times[1]) - base) : 10800000;
    function off(g) { return (Date.parse(g.times[0]) - base) / step; }
    var curOff = cur ? off(cur) : 0, wavOff = wav ? off(wav) : 0;
    var nF = ref.T - 1;
    var endMs = base + nF * step;

    var st = { f: (Date.now() - base) / step, playing: true };
    if (!(st.f >= 0)) st.f = 0;
    if (st.f > nF) st.f = 0;

    var curFlow = cur ? new Flow(map, 'cur', cur, curOff, CUR_PAL, 260, 1.2, 452) : null;
    var wavFlow = wav ? new Flow(map, 'wav', wav, wavOff, WAV_PAL, 480, 2.0, 452) : null;

    var LEG = {
      cur: legendCur(),
      wav: legendWav()
    };
    var HINT = '';
    if (cur) ui.bCur.disabled = false;
    if (wav) ui.bWav.disabled = false;
    st.layer = null;
    st.min = false;

    // ===== شريط الزمن بأسلوب Windy =====
    var DAY_MS = 86400000, TZ = 3600000; // توقيت الجزائر UTC+1
    var lastLabel = '';
    var dragging = false, wasPlaying = false;
    function hourLabel(ms) {
      var h = Math.round(ms / 3600000) * 3600000;
      var dt = new Date(h + TZ);
      var hh = dt.getUTCHours();
      return (hh < 10 ? '0' : '') + hh + ':00';
    }
    // إبقاء فقاعة الساعة داخل الشاشة مع بقاء سهمها على الخط الذهبي
    function placeBub() {
      var r = ui.track.getBoundingClientRect();
      if (!r.width) return;
      var fr = nF > 0 ? st.f / nF : 0;
      if (fr < 0) fr = 0;
      if (fr > 1) fr = 1;
      var sx = r.left + fr * r.width;
      var hw = (ui.bub.offsetWidth || 80) / 2, m = 6, sh = 0;
      if (sx - hw < m) sh = m - (sx - hw);
      else if (sx + hw > window.innerWidth - m) sh = (window.innerWidth - m) - (sx + hw);
      ui.bub.style.setProperty('--sh', sh.toFixed(1) + 'px');
    }
    function updateTime() {
      var fr = nF > 0 ? st.f / nF : 0;
      if (fr < 0) fr = 0;
      if (fr > 1) fr = 1;
      ui.hd.style.left = (fr * 100).toFixed(2) + '%';
      var s = hourLabel(base + st.f * step);
      if (s !== lastLabel) { ui.bub.textContent = s; lastLabel = s; placeBub(); }
    }
    function renderDays() {
      var w = ui.track.clientWidth;
      if (!w) return;
      var total = endMs - base;
      if (!(total > 0)) return;
      ui.days.innerHTML = '';
      var k0 = Math.floor((base + TZ) / DAY_MS), k1 = Math.floor((endMs + TZ) / DAY_MS);
      for (var k = k0; k <= k1; k++) {
        var s = Math.max(k * DAY_MS - TZ, base);
        var e = Math.min((k + 1) * DAY_MS - TZ, endMs);
        if (e <= s) continue;
        var el = document.createElement('div');
        el.className = 'fday' + (((k - k0) % 2) ? ' alt' : '');
        el.style.left = ((s - base) / total * 100).toFixed(2) + '%';
        el.style.width = ((e - s) / total * 100).toFixed(2) + '%';
        var px = (e - s) / total * w;
        var dd = new Date(k * DAY_MS);
        if (px >= 100) el.textContent = DAYS_AR[dd.getUTCDay()] + ' ' + dd.getUTCDate();
        else if (px >= 34) el.textContent = String(dd.getUTCDate());
        ui.days.appendChild(el);
      }
    }
    function syncPlay() {
      ui.play.innerHTML = st.playing ? IC_PAUSE : IC_PLAY;
    }
    updateTime();

    // ===== أسماء المدن والحدود فوق الألوان =====
    var LM = null, LD = null;
    function syncL() {
      if (!LM || !LD) return;
      LM.invalidateSize(false);
      LM.setView(map.getCenter(), map.getZoom(), { animate: false, reset: true });
    }
    function labelsOn() {
      try {
        if (!LM) {
          LD = document.createElement('div');
          LD.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:453;background:transparent';
          map.getContainer().appendChild(LD);
          LM = L.map(LD, { zoomControl: false, attributionControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false, inertia: false, zoomSnap: map.options.zoomSnap, zoomDelta: map.options.zoomDelta });
          LD.style.background = 'transparent';
          L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 }).addTo(LM);
        }
        LD.style.display = 'block';
        LD.style.visibility = 'visible';
        syncL();
      } catch (e) {}
    }
    function labelsOff() { if (LD) LD.style.display = 'none'; }

    function refresh() {
      var show = !!(st.layer && !st.min);
      ui.body.style.display = show ? 'block' : 'none';
      ui.bHide.style.display = st.layer ? '' : 'none';
      ui.bHide.innerHTML = st.min ? IC_UP : IC_DOWN;
      document.body.classList.toggle('fp-open', show);
      if (show) { renderDays(); updateTime(); placeBub(); }
    }
    function setLayer(w) {
      var items = [['cur', curFlow, ui.bCur], ['wav', wavFlow, ui.bWav]];
      for (var i = 0; i < items.length; i++) {
        var flow = items[i][1], on = (items[i][0] === w);
        if (!flow) continue;
        if (on && !flow.on) { flow.on = true; flow.reset(); }
        if (!on && flow.on) { flow.on = false; flow.clear(); }
        items[i][2].className = on ? 'on' : '';
      }
      st.layer = w;
      ui.leg.innerHTML = w ? LEG[w] : '';
      ui.read.innerHTML = w ? HINT : '';
      if (w) st.min = false;
      if (w) labelsOn(); else labelsOff();
      refresh();
    }
    ui.bCur.onclick = function () { setLayer(st.layer === 'cur' ? null : 'cur'); };
    ui.bWav.onclick = function () { setLayer(st.layer === 'wav' ? null : 'wav'); };
    ui.bHide.onclick = function () { st.min = !st.min; refresh(); };
    ui.play.onclick = function () {
      st.playing = !st.playing;
      syncPlay();
    };

    // سحب المؤشر على الشريط
    function setFromX(cx) {
      var r = ui.track.getBoundingClientRect();
      if (!r.width) return;
      var fr = (cx - r.left) / r.width;
      if (fr < 0) fr = 0;
      if (fr > 1) fr = 1;
      st.f = fr * nF;
      updateTime();
      placeBub();
    }
    ui.track.addEventListener('pointerdown', function (e) {
      dragging = true;
      wasPlaying = st.playing;
      st.playing = false;
      syncPlay();
      try { ui.track.setPointerCapture(e.pointerId); } catch (err) {}
      setFromX(e.clientX);
      e.preventDefault();
    });
    ui.track.addEventListener('pointermove', function (e) {
      if (dragging) { setFromX(e.clientX); e.preventDefault(); }
    });
    function endDrag() {
      if (!dragging) return;
      dragging = false;
      st.playing = wasPlaying;
      syncPlay();
    }
    ui.track.addEventListener('pointerup', endDrag);
    ui.track.addEventListener('pointercancel', endDrag);
    window.addEventListener('resize', function () { renderDays(); placeBub(); });
    refresh();

    if (window.L && L.DomEvent) {
      L.DomEvent.disableClickPropagation(ui.panel);
      L.DomEvent.disableScrollPropagation(ui.panel);
    }

    function refreshView() {
      var c = map.getContainer();
      var W = c.clientWidth, H = c.clientHeight;
      if (!W || !H) return;
      VIEW = makeView(map, W, H);
      MOVING = false;
    }

    // بناء قناع البحر للمشهد الحالي
    function buildMask() {
      if (!(window.LAND && LAND.ready())) return;
      var c = map.getContainer();
      var W = c.clientWidth, H = c.clientHeight;
      if (!W || !H) return;
      var m = document.createElement('canvas');
      m.width = W;
      m.height = H;
      var mc = m.getContext('2d');
      mc.fillStyle = '#000';
      mc.fillRect(0, 0, W, H);
      LAND.clip(mc, map, W, H); // يمسح اليابسة فيبقى البحر فقط
      var px = mc.getImageData(0, 0, W, H).data;
      var arr = new Uint8Array(W * H);
      for (var i = 0, n = W * H; i < n; i++) arr[i] = px[i * 4 + 3] > 127 ? 1 : 0;
      seaMask = m;
      seaArr = arr;
      seaW = W;
      seaH = H;
      VIEW = makeView(map, W, H);
      maskOK = true;
      MOVING = false;
    }
    function onViewChange() {
      if (window.LAND && LAND.ready()) buildMask();
      else if (drawAnyway) refreshView();
    }
    var maskTimer = 0;
    function scheduleMask() {
      clearTimeout(maskTimer);
      maskTimer = setTimeout(onViewChange, 40);
    }
    // محاولة تحميل الساحل مع إعادة المحاولة عند فشل الشبكة
    var tries = 0;
    function ensureLand() {
      if (!window.LAND) { drawAnyway = true; refreshView(); return; }
      if (LAND.ready()) { buildMask(); return; }
      LAND.load(function () { buildMask(); });
      tries++;
      if (tries >= 6) { drawAnyway = true; refreshView(); return; }
      setTimeout(ensureLand, 4000);
    }
    ensureLand();

    // أثناء اللمس: نوقف الرسم ونُبقي الصورة ظاهرة ونحرّكها/نكبّرها لتتبع الخريطة
    function freeze() {
      maskOK = false;
      MOVING = true;
    }
    function track(anim, zoom, center) {
      if (!HELD) return;
      var c = map.getContainer();
      var W = c.clientWidth, H = c.clientHeight;
      var z = (zoom !== undefined) ? zoom : map.getZoom();
      var ctr = center || map.getCenter();
      var s2 = 256 * Math.pow(2, z);
      var tlx = (ctr.lng + 180) / 360 * s2 - W / 2;
      var tly = mercY(ctr.lat) * s2 - H / 2;
      var sc = s2 / HELD.s;
      var tx = HELD.ox * sc - tlx;
      var ty = HELD.oy * sc - tly;
      if (curFlow) curFlow.xform(tx, ty, sc, anim);
      if (wavFlow) wavFlow.xform(tx, ty, sc, anim);
    }
    map.on('movestart zoomstart', freeze);
    map.on('move zoom', function () { freeze(); track(false); });
    map.on('zoomanim', function (e) { freeze(); track(true, e.zoom, e.center); });
    map.on('moveend zoomend', scheduleMask);
    // الأسماء والحدود: تختفي أثناء التحريك ثم تعود في مكانها الصحيح
    map.on('movestart zoomstart', function () {
      if (LD && LD.style.display !== 'none') LD.style.visibility = 'hidden';
    });
    map.on('moveend zoomend', function () {
      if (LD && LD.style.display !== 'none') { syncL(); LD.style.visibility = 'visible'; }
    });
    map.on('resize', function () {
      maskOK = false;
      MOVING = false;
      VIEW = null;
      HELD = null;
      if (curFlow) { curFlow.resize(); curFlow.clear(); }
      if (wavFlow) { wavFlow.resize(); wavFlow.clear(); }
      scheduleMask();
    });

    map.on('click', function (e) {
      var parts = [];
      if (cur && curFlow.on) {
        var ff = st.f - curOff;
        var u = sample(cur, cur.u, ff, e.latlng.lat, e.latlng.lng);
        var v = sample(cur, cur.v, ff, e.latlng.lat, e.latlng.lng);
        if (u !== u || v !== v) {
          parts.push('التيار: لا توجد بيانات هنا');
        } else {
          var sp = Math.sqrt(u * u + v * v);
          var to = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360;
          parts.push('التيار: <b>' + (sp * 3.6).toFixed(1) + ' km/h</b> (' + (sp * KN).toFixed(2) +
            ' عقدة) نحو ' + compass(to) + ' ' + Math.round(to) + '°');
        }
      }
      if (wav && wavFlow.on) {
        var fw = st.f - wavOff;
        var h = sample(wav, wav.hs, fw, e.latlng.lat, e.latlng.lng);
        var wu = sample(wav, wav.wu, fw, e.latlng.lat, e.latlng.lng);
        var wv = sample(wav, wav.wv, fw, e.latlng.lat, e.latlng.lng);
        if (h !== h || wu !== wu || wv !== wv) {
          parts.push('الموج: لا توجد بيانات هنا');
        } else {
          var from = (Math.atan2(wu, wv) * 180 / Math.PI + 180 + 360) % 360;
          parts.push('الموج: <b>' + h.toFixed(1) + ' م</b> قادم من ' + compass(from) + ' ' + Math.round(from) + '°');
        }
      }
      ui.read.innerHTML = parts.length ? parts.join('<br>') : '';
    });

    var last = performance.now();
    var lastHeavy = 0;
    function loop(now) {
      var k = Math.min((now - last) / 16.667, 3);
      last = now;
      if (st.playing) {
        st.f += 0.004 * k;
        if (st.f > nF) st.f = 0;
        updateTime();
      }
      // أثناء سحب المؤشر: المؤشر يتحرك فوراً، وإعادة رسم الخريطة تُخفَّف
      var heavy = true;
      if (dragging && (now - lastHeavy) < 110) heavy = false;
      if (heavy) {
        lastHeavy = now;
        if (curFlow && curFlow.on) curFlow.frame(st.f, k);
        if (wavFlow && wavFlow.on) wavFlow.frame(st.f, k);
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  function init(map) {
    var ui = buildUI();
    fetch(DATA_URL + '?v=' + Date.now())
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) { start(map, ui, d); })
      .catch(function () { ui.bub.textContent = 'تعذّر تحميل التوقعات'; });
  }

  var started = false;
  if (window.L && L.Map && L.Map.addInitHook) {
    L.Map.addInitHook(function () {
      if (started) return;
      started = true;
      var map = this;
      map.whenReady(function () { init(map); });
    });
  }

  window.FC = { makeGrid: makeGrid, flat: flat, sample: sample, buildWav: buildWav, makePal: makePal, colorOf: colorOf };
})();
