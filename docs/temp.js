/* temp.js - حرارة سطح البحر: ألوان بارزة + خطوط حرارة رفيعة + فواصل حرارية
   يقرأ طبقة tem من forecast_latest.json ويستعمل دوال forecast.js (FC)
   شريط الزمن بأسلوب Windy: زر تشغيل + أيام + مؤشر ذهبي قابل للسحب + شريط ألوان */
(function () {
  'use strict';
  if (!(window.L && L.Map && L.Map.addInitHook)) return;

  var DATA_URL = 'forecast_latest.json';
  var S = 3;
  var COLOR_A = 225;
  var FIX_LO = 15, FIX_HI = 23;
  var LBL = 120;
  var ISO_MINOR_W = 0.5, ISO_MAJOR_W = 0.9;
  var FRONT_W = [0.9, 1.3, 1.8];
  var FRONT_A = [0.55, 0.8, 1];
  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var LEG_OFF = 14; // بداية التدرج داخل شريط الألوان (%) لترك مكان للوحدة

  var PSTOPS = [[0, '#4c1d95'], [0.12, '#1d4ed8'], [0.25, '#0ea5e9'], [0.38, '#06d6a0'],
    [0.5, '#4ade80'], [0.62, '#facc15'], [0.75, '#f97316'], [0.88, '#ef4444'], [1, '#7f1d1d']];

  var map = null, ui = null, cv = null, ctx = null, g = null;
  var sc = document.createElement('canvas'), scx = sc.getContext('2d');
  var base = 0, step = 10800000;
  var on = false, fronts = true, iso = true, auto = true, loading = false, raf = 0;
  var st = { f: 0 };
  var vw = 0, vh = 0, gw = 0, gh = 0;
  var F = null, cx0, cfx, wx, ry0, rfy, wy, latRow;
  var geoDirty = true, fieldDirty = true, rangeDirty = true;
  var lo = FIX_LO, hi = FIX_HI;
  var refLL = null, refZoom = 0;
  var playing = false, dragging = false, wasPlaying = false, dragTimer = 0, lastPlay = 0;
  var DAY_MS = 86400000, TZ = 3600000; // توقيت الجزائر UTC+1
  var lastLabel = '';

  function hex2rgb(h) {
    return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)];
  }
  var LUT = (function () {
    var out = [];
    for (var i = 0; i < 256; i++) {
      var t = i / 255, k = 1;
      while (k < PSTOPS.length - 1 && t > PSTOPS[k][0]) k++;
      var a = PSTOPS[k - 1], b = PSTOPS[k];
      var u = (t - a[0]) / (b[0] - a[0]);
      if (u < 0) u = 0;
      if (u > 1) u = 1;
      var ca = hex2rgb(a[1]), cb = hex2rgb(b[1]);
      out.push([Math.round(ca[0] + (cb[0] - ca[0]) * u), Math.round(ca[1] + (cb[1] - ca[1]) * u), Math.round(ca[2] + (cb[2] - ca[2]) * u)]);
    }
    return out;
  })();

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function gradientCss() {
    var parts = [PSTOPS[0][1] + ' 0%'];
    for (var i = 0; i < PSTOPS.length; i++) {
      parts.push(PSTOPS[i][1] + ' ' + (LEG_OFF + PSTOPS[i][0] * (100 - LEG_OFF)).toFixed(1) + '%');
    }
    return 'linear-gradient(to right,' + parts.join(',') + ')';
  }

  // أيقونات خطية صغيرة للأزرار (بدل الإيموجي)
  function ic(inner) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:15px;height:15px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round">' + inner + '</svg>';
  }
  var IC_AUTO = ic('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>');
  var IC_ISO = ic('<ellipse cx="12" cy="12" rx="9" ry="6"/><ellipse cx="12" cy="12" rx="4.5" ry="2.8"/>');
  var IC_FRONT = ic('<path d="M2 8c2.5-2.5 4.5 2.5 7 0s4.5 2.5 7 0 4.5 2.5 6 0"/><path d="M2 16c2.5-2.5 4.5 2.5 7 0s4.5 2.5 7 0 4.5 2.5 6 0"/>');
  var IC_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:currentColor;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round"><path d="M7 5v14l12-7z"/></svg>';
  var IC_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:currentColor;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
  var BSTYLE = 'flex:1;padding:6px 2px;font-size:12px;display:flex;align-items:center;justify-content:center;gap:5px';

  function buildUI() {
    var css = document.createElement('style');
    css.textContent =
      '#tRead{font-size:12px;line-height:1.5;margin-bottom:2px}' +
      '#ttl{position:relative;display:flex;direction:ltr;height:56px;margin-top:44px}' +
      '#tpanel #tPlay{flex:0 0 56px;width:56px;height:56px;padding:0;border:0;border-radius:12px 0 0 0;background:#4d4d4d;color:#fff3e2;display:flex;align-items:center;justify-content:center}' +
      '#tpanel #tPlay:active{background:#5d5d5d}' +
      '#tPlay svg{width:24px!important;height:24px!important}' +
      '#ttrack{position:relative;flex:1;min-width:0;touch-action:none;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}' +
      '#ttrack::before{content:"";position:absolute;left:-6px;right:-6px;top:-46px;bottom:0}' +
      '#tdays{position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;border-radius:0 12px 0 0;background:#4a4a4a}' +
      '.tday{position:absolute;top:0;bottom:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:14px;white-space:nowrap;direction:rtl;overflow:hidden}' +
      '.tday.alt{background:#3a3a3a}' +
      '#thd{position:absolute;top:0;bottom:0;left:0;width:0;pointer-events:none}' +
      '#tline{position:absolute;top:0;bottom:0;left:-1.5px;width:3px;background:rgba(214,158,10,.92)}' +
      '#tknob{position:absolute;left:-14px;top:50%;margin-top:-14px;width:28px;height:28px;box-sizing:border-box;border-radius:50%;background:#d4980a;border:3px solid #fff3e2;box-shadow:0 2px 6px rgba(0,0,0,.45)}' +
      '#tbub{position:absolute;bottom:100%;left:0;transform:translateX(-50%);margin-bottom:8px;background:#d4980a;color:#fff;font-size:17px;line-height:1;font-weight:500;padding:6px 14px;border-radius:10px;white-space:nowrap;direction:ltr;box-shadow:0 2px 6px rgba(0,0,0,.35)}' +
      '#tbub::after{content:"";position:absolute;left:50%;top:100%;margin-left:-8px;border-style:solid;border-width:8px 8px 0 8px;border-color:#d4980a transparent transparent transparent}' +
      '#tleg .tl{position:relative;height:28px;direction:ltr;border-radius:0 0 12px 12px;overflow:hidden}' +
      '#tleg .tl span{position:absolute;top:0;line-height:28px;font-size:12.5px;font-weight:600;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.75);white-space:nowrap}' +
      '#tleg .tl span.u{left:8px;font-size:12px;font-weight:500}' +
      'body.tp-open .leaflet-bottom{bottom:calc(292px + env(safe-area-inset-bottom,0px))}';
    document.head.appendChild(css);

    var p = document.createElement('div');
    p.id = 'tpanel';
    p.className = 'box';
    p.style.cssText = 'display:none;left:50%;transform:translateX(-50%);bottom:88px;width:min(94vw,400px);box-sizing:border-box;z-index:1001;font-size:12px;padding:6px 8px';
    p.innerHTML =
      '<div style="display:flex;gap:4px;margin-bottom:3px">' +
      '<button id="tAuto" class="on" style="' + BSTYLE + '">' + IC_AUTO + '<span>تباين تلقائي</span></button>' +
      '<button id="tIso" class="on" style="' + BSTYLE + '">' + IC_ISO + '<span>خطوط الحرارة</span></button>' +
      '<button id="tFront" class="on" style="' + BSTYLE + '">' + IC_FRONT + '<span>الفواصل</span></button></div>' +
      '<div id="tRead">جاري تحميل بيانات الحرارة...</div>' +
      '<div id="ttl"><button id="tPlay" aria-label="تشغيل / إيقاف">' + IC_PLAY + '</button>' +
      '<div id="ttrack"><div id="tdays"></div><div id="thd"><div id="tbub">--:--</div><div id="tline"></div><div id="tknob"></div></div></div></div>' +
      '<div id="tleg"></div>';
    document.body.appendChild(p);
    return {
      panel: p,
      leg: document.getElementById('tleg'),
      play: document.getElementById('tPlay'),
      track: document.getElementById('ttrack'),
      days: document.getElementById('tdays'),
      hd: document.getElementById('thd'),
      bub: document.getElementById('tbub'),
      bAuto: document.getElementById('tAuto'),
      bIso: document.getElementById('tIso'),
      bFront: document.getElementById('tFront'),
      read: document.getElementById('tRead')
    };
  }
  function updateLegend() {
    var h = '<div class="tl" style="background:' + gradientCss() + '"><span class="u">°C</span>';
    for (var i = 0; i < 5; i++) {
      var v = lo + (hi - lo) * i / 4;
      var x = LEG_OFF + i / 4 * (100 - LEG_OFF);
      var last = (i === 4);
      h += '<span style="left:' + x.toFixed(1) + '%;transform:translateX(' + (last ? '-100%' : '-50%') + ');' + (last ? 'margin-left:-6px' : '') + '">' + (Math.round(v * 10) / 10) + '</span>';
    }
    ui.leg.innerHTML = h + '</div>';
  }

  // ===== شريط الزمن بأسلوب Windy =====
  function hourLabel(ms) {
    var h = Math.round(ms / 3600000) * 3600000;
    var dt = new Date(h + TZ);
    var hh = dt.getUTCHours();
    return (hh < 10 ? '0' : '') + hh + ':00';
  }
  function updateTime() {
    if (!g) return;
    var nF = g.T - 1;
    var fr = nF > 0 ? st.f / nF : 0;
    fr = clamp(fr, 0, 1);
    ui.hd.style.left = (fr * 100).toFixed(2) + '%';
    var s = hourLabel(base + st.f * step);
    if (s !== lastLabel) { ui.bub.textContent = s; lastLabel = s; }
  }
  function renderDays() {
    if (!g) return;
    var w = ui.track.clientWidth;
    if (!w) return;
    var endMs = base + (g.T - 1) * step;
    var total = endMs - base;
    if (!(total > 0)) return;
    ui.days.innerHTML = '';
    var k0 = Math.floor((base + TZ) / DAY_MS), k1 = Math.floor((endMs + TZ) / DAY_MS);
    for (var k = k0; k <= k1; k++) {
      var s = Math.max(k * DAY_MS - TZ, base);
      var e = Math.min((k + 1) * DAY_MS - TZ, endMs);
      if (e <= s) continue;
      var el = document.createElement('div');
      el.className = 'tday' + (((k - k0) % 2) ? ' alt' : '');
      el.style.left = ((s - base) / total * 100).toFixed(2) + '%';
      el.style.width = ((e - s) / total * 100).toFixed(2) + '%';
      var px = (e - s) / total * w;
      var dd = new Date(k * DAY_MS);
      if (px >= 84) el.textContent = DAYS_AR[dd.getUTCDay()] + ' ' + dd.getUTCDate();
      else if (px >= 28) el.textContent = String(dd.getUTCDate());
      ui.days.appendChild(el);
    }
  }
  function syncPlay() {
    ui.play.innerHTML = playing ? IC_PAUSE : IC_PLAY;
  }
  // أثناء السحب: المؤشر فوري، وإعادة رسم الخريطة مخففة
  function schedDrag() {
    if (dragTimer) return;
    dragTimer = setTimeout(function () { dragTimer = 0; sched(); }, 110);
  }
  function setFromX(cx) {
    if (!g) return;
    var r = ui.track.getBoundingClientRect();
    if (!r.width) return;
    var fr = clamp((cx - r.left) / r.width, 0, 1);
    st.f = fr * (g.T - 1);
    updateTime();
    fieldDirty = true;
    schedDrag();
  }
  function endDrag() {
    if (!dragging) return;
    dragging = false;
    playing = wasPlaying;
    syncPlay();
    fieldDirty = true;
    sched();
  }
  function playTick(now) {
    if (on && playing && !dragging && g) {
      if (now - lastPlay > 350) {
        lastPlay = now;
        st.f += 0.12;
        if (st.f > g.T - 1) st.f = 0;
        updateTime();
        fieldDirty = true;
        sched();
      }
    }
    requestAnimationFrame(playTick);
  }

  function cubicW(t, out, o) {
    var t2 = t * t, t3 = t2 * t;
    out[o] = -0.5 * t3 + t2 - 0.5 * t;
    out[o + 1] = 1.5 * t3 - 2.5 * t2 + 1;
    out[o + 2] = -1.5 * t3 + 2 * t2 + 0.5 * t;
    out[o + 3] = 0.5 * t3 - 0.5 * t2;
  }
  function buildGeo() {
    gw = Math.ceil(vw / S) + 2;
    gh = Math.ceil(vh / S) + 2;
    F = new Float32Array(gw * gh);
    cx0 = new Int16Array(gw); cfx = new Float32Array(gw); wx = new Float32Array(gw * 4);
    ry0 = new Int16Array(gh); rfy = new Float32Array(gh); wy = new Float32Array(gh * 4);
    latRow = new Float32Array(gh);
    var i, j, ll, p;
    for (i = 0; i < gw; i++) {
      ll = map.containerPointToLatLng([i * S, vh / 2]);
      p = (ll.lng - g.lon0) / g.dlon;
      if (!(p >= 0 && p <= g.W - 1)) { cx0[i] = -1; continue; }
      var x0 = Math.min(Math.floor(p), g.W - 2);
      cx0[i] = x0; cfx[i] = p - x0; cubicW(p - x0, wx, i * 4);
    }
    for (j = 0; j < gh; j++) {
      ll = map.containerPointToLatLng([vw / 2, j * S]);
      latRow[j] = ll.lat;
      p = (ll.lat - g.lat0) / g.dlat;
      if (!(p >= 0 && p <= g.H - 1)) { ry0[j] = -1; continue; }
      var y0 = Math.min(Math.floor(p), g.H - 2);
      ry0[j] = y0; rfy[j] = p - y0; cubicW(p - y0, wy, j * 4);
    }
    sc.width = gw; sc.height = gh;
  }
  function at(arr, t, j, i) {
    var y0 = ry0[j], x0 = cx0[i];
    if (y0 < 0 || x0 < 0) return NaN;
    var gW = g.W, gH = g.H, tb = t * gH * gW, s = 0, bad = false;
    for (var m = 0; m < 4 && !bad; m++) {
      var yy = y0 - 1 + m;
      yy = yy < 0 ? 0 : (yy > gH - 1 ? gH - 1 : yy);
      var row = tb + yy * gW, rs = 0;
      for (var n = 0; n < 4; n++) {
        var xx = x0 - 1 + n;
        xx = xx < 0 ? 0 : (xx > gW - 1 ? gW - 1 : xx);
        var v = arr[row + xx];
        if (v !== v) { bad = true; break; }
        rs += v * wx[i * 4 + n];
      }
      s += rs * wy[j * 4 + m];
    }
    if (!bad) return s;
    var fx = cfx[i], fy = rfy[j], b0 = tb + y0 * gW + x0;
    var a = arr[b0], b = arr[b0 + 1], c = arr[b0 + gW], d = arr[b0 + gW + 1];
    var w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy, ss = 0, ws = 0;
    if (a === a) { ss += a * w0; ws += w0; }
    if (b === b) { ss += b * w1; ws += w1; }
    if (c === c) { ss += c * w2; ws += w2; }
    if (d === d) { ss += d * w3; ws += w3; }
    return ws < 0.4 ? NaN : ss / ws;
  }
  function computeField() {
    var T = g.T, ff = clamp(st.f, 0, T - 1);
    var t0 = Math.min(Math.floor(ff), T - 2);
    if (t0 < 0) t0 = 0;
    var t1 = Math.min(t0 + 1, T - 1), w = ff - t0;
    for (var j = 0; j < gh; j++) {
      for (var i = 0; i < gw; i++) {
        var a = at(g.sst, t0, j, i);
        if (w > 0 && t1 !== t0) {
          var b = at(g.sst, t1, j, i);
          if (a !== a) a = b;
          else if (b === b) a = a * (1 - w) + b * w;
        }
        F[j * gw + i] = a;
      }
    }
  }
  function computeRange() {
    if (!auto) { lo = FIX_LO; hi = FIX_HI; return; }
    var vals = [];
    for (var i = 0; i < F.length; i++) { var v = F[i]; if (v === v) vals.push(v); }
    if (vals.length < 50) { lo = FIX_LO; hi = FIX_HI; return; }
    vals.sort(function (a, b) { return a - b; });
    var l = vals[Math.floor(vals.length * 0.02)];
    var h = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.98))];
    if (h - l < 2) { var m = (h + l) / 2; l = m - 1; h = m + 1; }
    lo = Math.floor(l * 2) / 2;
    hi = Math.ceil(h * 2) / 2;
    if (hi - lo < 2) hi = lo + 2;
  }

  function paintColor() {
    var img = scx.createImageData(gw, gh), d = img.data, span = hi - lo;
    for (var i = 0, n = gw * gh; i < n; i++) {
      var v = F[i], p = i * 4;
      if (v !== v) { d[p + 3] = 0; continue; }
      var c = LUT[Math.round(clamp((v - lo) / span, 0, 1) * 255)];
      d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = COLOR_A;
    }
    scx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sc, -S / 2, -S / 2, gw * S, gh * S);
  }

  function drawFronts() {
    var N = gw * gh, gx = new Float32Array(N), gy = new Float32Array(N), gm = new Float32Array(N);
    var zoom = map.getZoom(), i, j, idx;
    for (idx = 0; idx < N; idx++) gm[idx] = NaN;
    for (j = 2; j < gh - 2; j++) {
      var kmpx = 0.15654303392 * Math.cos(latRow[j] * Math.PI / 180) / Math.pow(2, zoom);
      for (i = 2; i < gw - 2; i++) {
        idx = j * gw + i;
        var a = F[idx - 2], b = F[idx + 2], c = F[idx - 2 * gw], e = F[idx + 2 * gw];
        if (a !== a || b !== b || c !== c || e !== e) continue;
        var dx = (b - a) / (4 * S), dy = (e - c) / (4 * S);
        gx[idx] = dx; gy[idx] = dy;
        gm[idx] = Math.sqrt(dx * dx + dy * dy) / kmpx;
      }
    }
    var gs = new Float32Array(N), vals = [];
    for (j = 3; j < gh - 3; j++) {
      for (i = 3; i < gw - 3; i++) {
        idx = j * gw + i;
        if (gm[idx] !== gm[idx]) continue;
        var sum = 0, cnt = 0;
        for (var dj = -1; dj <= 1; dj++) {
          for (var di = -1; di <= 1; di++) {
            var q0 = gm[idx + dj * gw + di];
            if (q0 === q0) { sum += q0; cnt++; }
          }
        }
        gs[idx] = sum / cnt;
        vals.push(gs[idx]);
      }
    }
    if (vals.length < 50) return;
    vals.sort(function (x, y) { return x - y; });
    var g0 = Math.max(0.08, vals[Math.floor(vals.length * 0.88)]);
    var g1 = Math.max(g0 + 0.1, vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.995))]);
    var ridge = new Uint8Array(N);
    for (j = 3; j < gh - 3; j++) {
      for (i = 3; i < gw - 3; i++) {
        idx = j * gw + i;
        var q = gs[idx];
        if (!(q > g0)) continue;
        var ux = gx[idx], uy = gy[idx], m = Math.sqrt(ux * ux + uy * uy);
        if (m < 1e-9) continue;
        ux /= m; uy /= m;
        var rx = Math.round(ux), ry = Math.round(uy);
        var n1 = gs[idx + ry * gw + rx], n2 = gs[idx - ry * gw - rx];
        if ((n1 !== n1 || q >= n1) && (n2 !== n2 || q > n2)) ridge[idx] = 1;
      }
    }
    var paths = [new Path2D(), new Path2D(), new Path2D()], h = S * 1.1;
    for (j = 3; j < gh - 3; j++) {
      for (i = 3; i < gw - 3; i++) {
        idx = j * gw + i;
        if (!ridge[idx]) continue;
        var nb = ridge[idx - 1] + ridge[idx + 1] + ridge[idx - gw] + ridge[idx + gw] +
          ridge[idx - gw - 1] + ridge[idx - gw + 1] + ridge[idx + gw - 1] + ridge[idx + gw + 1];
        if (nb < 2) continue;
        var ax = gx[idx], ay = gy[idx], mm = Math.sqrt(ax * ax + ay * ay);
        var tx = -ay / mm, ty = ax / mm;
        var s = clamp((gs[idx] - g0) / (g1 - g0), 0, 1);
        var bk = s < 0.34 ? 0 : (s < 0.67 ? 1 : 2);
        var px = i * S, py = j * S;
        paths[bk].moveTo(px - tx * h, py - ty * h);
        paths[bk].lineTo(px + tx * h, py + ty * h);
      }
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var k = 0; k < 3; k++) {
      ctx.lineWidth = FRONT_W[k] + 1.6;
      ctx.strokeStyle = 'rgba(0,0,0,' + (0.28 * FRONT_A[k]) + ')';
      ctx.stroke(paths[k]);
    }
    for (var k2 = 0; k2 < 3; k2++) {
      ctx.lineWidth = FRONT_W[k2];
      ctx.strokeStyle = 'rgba(255,255,255,' + FRONT_A[k2] + ')';
      ctx.stroke(paths[k2]);
    }
  }

  function drawIso() {
    var span = hi - lo;
    var minor = span <= 3 ? 0.25 : (span <= 6 ? 0.5 : 1);
    var every = minor === 0.25 ? 4 : 2;
    var P1 = new Path2D(), P2 = new Path2D(), labels = [], taken = {};
    for (var j = 0; j < gh - 1; j++) {
      for (var i = 0; i < gw - 1; i++) {
        var a = F[j * gw + i], b = F[j * gw + i + 1], c = F[(j + 1) * gw + i + 1], d = F[(j + 1) * gw + i];
        if (a !== a || b !== b || c !== c || d !== d) continue;
        var mn = Math.min(a, b, c, d), mx = Math.max(a, b, c, d);
        var k0 = Math.ceil(mn / minor), k1 = Math.floor(mx / minor);
        for (var k = k0; k <= k1; k++) {
          var Lv = k * minor, pts = [];
          if ((a < Lv) !== (b < Lv)) pts.push(i * S + (Lv - a) / (b - a) * S, j * S);
          if ((b < Lv) !== (c < Lv)) pts.push((i + 1) * S, j * S + (Lv - b) / (c - b) * S);
          if ((d < Lv) !== (c < Lv)) pts.push(i * S + (Lv - d) / (c - d) * S, (j + 1) * S);
          if ((a < Lv) !== (d < Lv)) pts.push(i * S, j * S + (Lv - a) / (d - a) * S);
          if (pts.length < 4) continue;
          var major = (k % every === 0);
          var P = major ? P2 : P1;
          P.moveTo(pts[0], pts[1]); P.lineTo(pts[2], pts[3]);
          if (pts.length === 8) { P.moveTo(pts[4], pts[5]); P.lineTo(pts[6], pts[7]); }
          if (major && labels.length < 90) {
            var mx2 = (pts[0] + pts[2]) / 2, my2 = (pts[1] + pts[3]) / 2;
            if (mx2 > 18 && mx2 < vw - 18 && my2 > 18 && my2 < vh - 18) {
              var key = k + ':' + Math.floor(mx2 / LBL) + ':' + Math.floor(my2 / LBL);
              if (!taken[key]) {
                taken[key] = 1;
                var gx2 = (b + c - a - d) / 2, gy2 = (d + c - a - b) / 2;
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
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = ISO_MINOR_W;
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.stroke(P1);
    ctx.lineWidth = ISO_MAJOR_W;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.stroke(P2);
    ctx.font = '600 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.5;
    for (var q = 0; q < labels.length; q++) {
      var lb = labels[q];
      ctx.save();
      ctx.translate(lb.x, lb.y);
      ctx.rotate(lb.a);
      var tx2 = (Math.round(lb.t * 10) / 10) + '°';
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(tx2, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillText(tx2, 0, 0);
      ctx.restore();
    }
  }

  // ===== تتبّع الخريطة أثناء التحريك والتكبير =====
  function setTf(x, y, s) {
    cv.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
  }
  // أثناء السحب أو قرص الأصابع: تتبّع فوري بلا حركة ناعمة
  function follow() {
    if (!on || !refLL || !cv) return;
    try {
      var p = map.latLngToContainerPoint(refLL);
      var s = map.getZoomScale(map.getZoom(), refZoom);
      cv.style.transition = 'none';
      setTf(p.x, p.y, s);
    } catch (e) {}
  }
  // أثناء حركة الزوم: نفس الحركة الناعمة التي تستعملها الخريطة
  function followAnim(e) {
    if (!on || !refLL || !cv) return;
    try {
      var s = map.getZoomScale(e.zoom, refZoom);
      var o = map._latLngToNewLayerPoint(refLL, e.zoom, e.center).add(map._getMapPanePos());
      cv.style.transition = 'transform 0.25s cubic-bezier(0,0,0.25,1)';
      setTf(o.x, o.y, s);
    } catch (er) {}
  }

  function render() {
    raf = 0;
    if (!on || !g) return;
    var c = map.getContainer(), W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * DPR) || cv.height !== Math.round(H * DPR)) {
      cv.width = Math.round(W * DPR);
      cv.height = Math.round(H * DPR);
      cv.style.width = W + 'px';
      cv.style.height = H + 'px';
      geoDirty = true;
    }
    if (geoDirty || !F || vw !== W || vh !== H) {
      vw = W; vh = H;
      buildGeo();
      geoDirty = false; fieldDirty = true; rangeDirty = true;
    }
    if (fieldDirty) { computeField(); fieldDirty = false; }
    if (rangeDirty) { computeRange(); rangeDirty = false; updateLegend(); }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    paintColor();
    if (fronts) drawFronts();
    if (iso) drawIso();
    if (window.LAND && LAND.ready()) LAND.clip(ctx, map, W, H);
    refLL = map.containerPointToLatLng([0, 0]);
    refZoom = map.getZoom();
    cv.style.transition = 'none';
    cv.style.transform = 'none';
  }
  function sched() {
    if (raf) return;
    raf = requestAnimationFrame(render);
  }
  function clearCv() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    cv.style.transition = 'none';
    cv.style.transform = 'none';
    refLL = null;
  }
  function load() {
    if (loading) return;
    loading = true;
    ui.read.textContent = 'جاري تحميل بيانات الحرارة...';
    fetch(DATA_URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) {
        var layer = d.layers && d.layers.tem;
        if (!layer || !layer.sst) {
          ui.read.textContent = 'لا توجد بيانات حرارة في آخر تحديث.';
          loading = false;
          return;
        }
        g = FC.makeGrid(layer);
        g.sst = FC.flat(layer.sst, g);
        base = Date.parse(layer.times[0]);
        step = layer.times.length > 1 ? (Date.parse(layer.times[1]) - base) : 10800000;
        var f = (Date.now() - base) / step;
        st.f = clamp(isNaN(f) ? 0 : f, 0, g.T - 1);
        renderDays();
        updateTime();
        ui.read.textContent = 'اضغط على الخريطة لقراءة الحرارة.';
        loading = false;
        geoDirty = true;
        sched();
      })
      .catch(function () {
        ui.read.textContent = 'تعذّر تحميل بيانات الحرارة.';
        loading = false;
      });
  }
  function turnOn() {
    on = true;
    ui.panel.style.display = 'block';
    document.body.classList.add('tp-open');
    if (window.LAND) LAND.load(function () { if (on) sched(); });
    if (g) { renderDays(); updateTime(); geoDirty = true; sched(); } else { load(); }
  }
  function turnOff() {
    on = false;
    playing = false;
    syncPlay();
    ui.panel.style.display = 'none';
    document.body.classList.remove('tp-open');
    clearCv();
  }

  function init(m) {
    map = m;
    cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:450;transform-origin:0 0';
    map.getContainer().appendChild(cv);
    ctx = cv.getContext('2d');
    ui = buildUI();
    updateLegend();
    if (L.DomEvent) {
      L.DomEvent.disableClickPropagation(ui.panel);
      L.DomEvent.disableScrollPropagation(ui.panel);
    }

    ui.play.onclick = function () {
      playing = !playing;
      syncPlay();
    };
    ui.track.addEventListener('pointerdown', function (e) {
      if (!g) return;
      dragging = true;
      wasPlaying = playing;
      playing = false;
      syncPlay();
      try { ui.track.setPointerCapture(e.pointerId); } catch (err) {}
      setFromX(e.clientX);
      e.preventDefault();
    });
    ui.track.addEventListener('pointermove', function (e) {
      if (dragging) { setFromX(e.clientX); e.preventDefault(); }
    });
    ui.track.addEventListener('pointerup', endDrag);
    ui.track.addEventListener('pointercancel', endDrag);
    window.addEventListener('resize', function () { if (on) renderDays(); });
    requestAnimationFrame(playTick);

    ui.bAuto.onclick = function () {
      auto = !auto;
      ui.bAuto.className = auto ? 'on' : '';
      rangeDirty = true;
      sched();
    };
    ui.bIso.onclick = function () {
      iso = !iso;
      ui.bIso.className = iso ? 'on' : '';
      sched();
    };
    ui.bFront.onclick = function () {
      fronts = !fronts;
      ui.bFront.className = fronts ? 'on' : '';
      sched();
    };
    map.on('move zoom', follow);
    map.on('zoomanim', followAnim);
    map.on('moveend zoomend', function () { if (on) { geoDirty = true; sched(); } });
    map.on('resize', function () { if (on) { geoDirty = true; sched(); } });
    map.on('click', function (e) {
      if (!on || !g) return;
      if (window.LAND && LAND.isLand(e.containerPoint.x, e.containerPoint.y)) {
        ui.read.textContent = 'يابسة — لا توجد بيانات حرارة هنا';
        return;
      }
      var la = e.latlng.lat, lo2 = e.latlng.lng;
      var v = FC.sample(g, g.sst, st.f, la, lo2);
      if (v !== v) { ui.read.textContent = 'لا توجد بيانات هنا'; return; }
      var html = 'حرارة سطح البحر: <b>' + v.toFixed(1) + ' °م</b>';
      var dl = 0.05;
      var a = FC.sample(g, g.sst, st.f, la + dl, lo2), b = FC.sample(g, g.sst, st.f, la - dl, lo2);
      var c = FC.sample(g, g.sst, st.f, la, lo2 + dl), d = FC.sample(g, g.sst, st.f, la, lo2 - dl);
      if (a === a && b === b && c === c && d === d) {
        var k = Math.cos(la * Math.PI / 180);
        var gx = (c - d) / (2 * dl * k * 111), gy = (a - b) / (2 * dl * 111);
        var gm = Math.sqrt(gx * gx + gy * gy);
        if (gm > 0.08) html += '<br>فاصل حراري: <b>' + gm.toFixed(2) + ' °م/كم</b>';
      }
      ui.read.innerHTML = html;
    });
  }

  window.TEMP = {
    toggle: function () { if (on) { turnOff(); } else { turnOn(); } },
    off: function () { if (on) turnOff(); },
    isOn: function () { return on; }
  };

  var started = false;
  L.Map.addInitHook(function () {
    if (started) return;
    started = true;
    var m = this;
    m.whenReady(function () { init(m); });
  });
})();
