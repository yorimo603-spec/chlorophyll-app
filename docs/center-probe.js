/* center-probe.js (v4)
   مؤشر ثابت في وسط الخريطة يعرض قيمة الطبقة النشطة + عمق البحر.
   الطبقات: التيارات (km/h + اتجاه) / الأمواج (م) / الحرارة (°C) / الرياح (km/h + اتجاه)
   العمق: EMODnet ~100 م (أوروبا والمتوسط) وإن لم يتوفر فـ GEBCO 2020 ~450 م.
   كلاهما عبر خدمة Open Topo Data ويحتاج إنترنت. لو فشل الطلب يظهر سبب الخطأ. */
(function () {
  'use strict';

  var DATA_URL = 'forecast_latest.json';
  var WIND_URL = 'wind_latest.json';
  var URL_EMOD = 'https://api.opentopodata.org/v1/emod2018?locations=';
  var URL_GEBCO = 'https://api.opentopodata.org/v1/gebco2020?locations=';
  var CUR = null, WAV = null, TEM = null, WND = null;
  var curOff = 0, wavOff = 0, refT = 1;
  var ready = false, loading = false, wLoading = false;

  // ===== العمق =====
  var dcache = {};            // مفتاح الموقع -> نص العمق ('' = لا عمق)
  var wantKey = '', wantT = 0, lastCall = 0, inflight = false;
  var fails = 0, lastErr = '', depthOff = false;

  // شبكة المفاتيح ~200 م لتناسب دقة البيانات
  function dkey(lat, lng) {
    return (Math.round(lat * 500) / 500).toFixed(3) + ',' + (Math.round(lng * 500) / 500).toFixed(3);
  }
  // بعض الردود تحتوي NaN (غير صالح في JSON) فنستبدله بـ null
  function getJson(url) {
    return fetch(url)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(function (t) { return JSON.parse(t.replace(/NaN/g, 'null')); });
  }
  function elevOf(d) {
    var e = (d && d.results && d.results[0]) ? d.results[0].elevation : null;
    return (typeof e === 'number' && e === e) ? e : null;
  }
  function tryDs(url) { return getJson(url).then(elevOf); }

  function fetchDepth(k) {
    inflight = true;
    lastCall = Date.now();
    tryDs(URL_EMOD + k)
      .catch(function () { return null; })
      .then(function (e) {
        if (e !== null) return e;
        return tryDs(URL_GEBCO + k);
      })
      .then(function (e) {
        dcache[k] = (e !== null && e < 0) ? ('العمق ' + Math.round(-e) + ' م') : '';
        fails = 0;
        inflight = false;
      })
      .catch(function (err) {
        fails++;
        lastErr = String((err && err.message) || err).slice(0, 40);
        if (fails >= 3) depthOff = true;
        inflight = false;
      });
  }
  function depthFor(lat, lng) {
    if (depthOff) return 'العمق: تعذّر (' + lastErr + ')';
    var k = dkey(lat, lng), now = Date.now();
    if (k !== wantKey) { wantKey = k; wantT = now; }
    var c = dcache[k];
    if (c !== undefined) return c;
    // لا نطلب العمق إلا بعد توقف الخريطة، وبمعدل لا يتجاوز طلبًا كل 1.5 ثانية
    if (!inflight && now - wantT >= 600 && now - lastCall >= 1500) fetchDepth(k);
    return 'العمق …';
  }

  // ===== الواجهة =====
  var css = document.createElement('style');
  css.textContent =
    '#cprobe{position:fixed;left:50%;top:50%;width:0;height:0;z-index:1000;pointer-events:none;display:none}' +
    '#cprobe svg.cx{position:absolute;left:-18px;top:-18px;width:36px;height:36px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;filter:drop-shadow(0 0 2px rgba(0,0,0,.9))}' +
    '#cpbub{position:absolute;left:0;bottom:26px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:1px;white-space:nowrap;direction:ltr;background:rgba(11,24,41,.92);color:#e6f1fb;border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:5px 14px;box-shadow:0 3px 10px rgba(0,0,0,.4)}' +
    '#cpbub::after{content:"";position:absolute;left:50%;top:100%;margin-left:-6px;border-style:solid;border-width:6px 6px 0 6px;border-color:rgba(11,24,41,.92) transparent transparent transparent}' +
    '#cprow{display:flex;align-items:center;gap:6px;font-size:16px;font-weight:600}' +
    '#cparr{display:none;width:18px;height:18px;fill:#8ff3e4}' +
    '#cpdep{display:none;direction:rtl;font-size:13px;font-weight:500;color:#9fd8ff}' +
    /* رفع زر الطبقات فوق فقاعة الساعة عند ظهور شريط الزمن */
    'body.fp-open #lbtn{bottom:calc(124px + env(safe-area-inset-bottom,0px))!important}';
  document.head.appendChild(css);

  var root = document.createElement('div');
  root.id = 'cprobe';
  root.innerHTML =
    '<svg class="cx" viewBox="0 0 36 36" aria-hidden="true">' +
    '<circle cx="18" cy="18" r="4"/><path d="M18 3v8M18 25v8M3 18h8M25 18h8"/></svg>' +
    '<div id="cpbub"><div id="cprow"><svg id="cparr" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l6 9h-4v11h-4V11H6z"/></svg><span id="cptxt">--</span></div>' +
    '<div id="cpdep"></div></div>';
  document.body.appendChild(root);
  var elTxt = document.getElementById('cptxt');
  var elArr = document.getElementById('cparr');
  var elDep = document.getElementById('cpdep');

  // ===== أدوات =====
  function getMap() {
    try { return (typeof map !== 'undefined') ? map : null; } catch (e) { return null; }
  }
  function isOn(id) {
    var b = document.getElementById(id);
    return !!(b && b.className === 'on');
  }
  function active() {
    if (document.body.classList.contains('wp-open')) return 'wind';
    if (isOn('fbCur')) return 'cur';
    if (isOn('fbWav')) return 'wav';
    if (window.TEMP && TEMP.isOn && TEMP.isOn()) return 'tem';
    return null;
  }
  // موضع المؤشر الذهبي في شريط الزمن (0..1)
  function frac(id) {
    var el = document.getElementById(id);
    if (!el) return null;
    var v = parseFloat(el.style.left);
    return isNaN(v) ? null : v / 100;
  }

  // ===== الرياح =====
  function loadWind() {
    if (WND || wLoading) return;
    wLoading = true;
    fetch(WIND_URL + '?t=' + Date.now())
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (j) {
        WND = {
          nx: j.lons.length, ny: j.lats.length,
          lon0: j.lons[0], lat0: j.lats[0],
          dlon: j.lons[1] - j.lons[0], dlat: j.lats[1] - j.lats[0],
          pts: j.points,
          t: j.times.map(function (s) { return Date.parse(s + 'Z'); })
        };
        wLoading = false;
      })
      .catch(function () { wLoading = false; });
  }
  // متجه الرياح (km/h) نحو الاتجاه الذي تهبّ إليه
  function windVec(p, i) {
    var a = p.d[i] * Math.PI / 180, s = p.s[i] * 1.852;
    return [-s * Math.sin(a), -s * Math.cos(a)];
  }
  function windAt(lat, lng, fr) {
    var W = WND, n = W.t.length;
    if (n < 2) return null;
    var x = (lng - W.lon0) / W.dlon, y = (lat - W.lat0) / W.dlat;
    if (x < 0 || y < 0 || x > W.nx - 1 || y > W.ny - 1) return null;
    var x0 = Math.min(W.nx - 2, Math.floor(x)), y0 = Math.min(W.ny - 2, Math.floor(y));
    var fx = x - x0, fy = y - y0;
    var ms = W.t[0] + fr * (W.t[n - 1] - W.t[0]);
    var i = 0;
    while (i < n - 2 && W.t[i + 1] <= ms) i++;
    var ft = (ms - W.t[i]) / (W.t[i + 1] - W.t[i]);
    ft = Math.max(0, Math.min(1, ft));
    var k = y0 * W.nx + x0;
    var ks = [k, k + 1, k + W.nx, k + W.nx + 1];
    var ws = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
    var u = 0, v = 0;
    for (var q = 0; q < 4; q++) {
      var p = W.pts[ks[q]];
      if (!p) return null;
      var a = windVec(p, i), b = windVec(p, i + 1);
      u += ws[q] * (a[0] * (1 - ft) + b[0] * ft);
      v += ws[q] * (a[1] * (1 - ft) + b[1] * ft);
    }
    if (u !== u || v !== v) return null;
    return [u, v];
  }

  // ===== تحميل البيانات (مرة واحدة) =====
  function load() {
    if (loading || ready || !window.FC) return;
    loading = true;
    fetch(DATA_URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) {
        var ly = d.layers || {};
        var ref = ly.cur || ly.wav;
        var base = ref ? Date.parse(ref.times[0]) : 0;
        var step = (ref && ref.times.length > 1) ? (Date.parse(ref.times[1]) - base) : 10800000;
        if (ref) refT = ref.times.length;
        if (ly.cur) {
          CUR = FC.makeGrid(ly.cur);
          CUR.u = FC.flat(ly.cur.u, CUR);
          CUR.v = FC.flat(ly.cur.v, CUR);
          curOff = (Date.parse(ly.cur.times[0]) - base) / step;
        }
        if (ly.wav) {
          WAV = FC.buildWav(ly.wav);
          wavOff = (Date.parse(ly.wav.times[0]) - base) / step;
        }
        if (ly.tem && ly.tem.sst) {
          TEM = FC.makeGrid(ly.tem);
          TEM.sst = FC.flat(ly.tem.sst, TEM);
        }
        ready = true;
        loading = false;
      })
      .catch(function () { loading = false; });
  }

  // ===== التحديث =====
  function show(text, rot, dep) {
    root.style.display = 'block';
    elTxt.textContent = text;
    if (rot === null || rot === undefined) {
      elArr.style.display = 'none';
    } else {
      elArr.style.display = 'block';
      elArr.style.transform = 'rotate(' + rot + 'deg)';
    }
    if (dep) {
      elDep.textContent = dep;
      elDep.style.display = 'block';
    } else {
      elDep.style.display = 'none';
    }
  }
  function update() {
    var m = getMap();
    var layer = active();
    if (!m || !m.getCenter || !layer) { root.style.display = 'none'; return; }

    // الرياح: بيانات مستقلة وتعمل فوق اليابسة أيضاً
    if (layer === 'wind') {
      loadWind();
      if (!WND) { show('...', null, ''); return; }
      var frw = frac('whd');
      if (frw === null) return;
      var cw = m.getCenter();
      var depw = depthFor(cw.lat, cw.lng);
      var wv = windAt(cw.lat, cw.lng, frw);
      if (!wv) { show('--', null, depw); return; }
      var wsp = Math.sqrt(wv[0] * wv[0] + wv[1] * wv[1]);
      var wto = (Math.atan2(wv[0], wv[1]) * 180 / Math.PI + 360) % 360;
      show(Math.round(wsp) + ' km/h', wto, depw);
      return;
    }

    if (!ready) { load(); show('...', null, ''); return; }

    var sz = m.getSize();
    if (window.LAND && LAND.ready && LAND.ready() && LAND.isLand(sz.x / 2, sz.y / 2)) {
      show('يابسة', null, '');
      return;
    }
    var c = m.getCenter(), lat = c.lat, lng = c.lng;
    var dep = depthFor(lat, lng);

    if (layer === 'cur' && CUR) {
      var fr = frac('fhd');
      if (fr === null) return;
      var ff = fr * (refT - 1) - curOff;
      var u = FC.sample(CUR, CUR.u, ff, lat, lng);
      var v = FC.sample(CUR, CUR.v, ff, lat, lng);
      if (u !== u || v !== v) { show('--', null, dep); return; }
      var sp = Math.sqrt(u * u + v * v) * 3.6;
      var to = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360;
      show(sp.toFixed(1) + ' km/h', to, dep);
    } else if (layer === 'wav' && WAV) {
      var fr2 = frac('fhd');
      if (fr2 === null) return;
      var fw = fr2 * (refT - 1) - wavOff;
      var h = FC.sample(WAV, WAV.hs, fw, lat, lng);
      if (h !== h) { show('--', null, dep); return; }
      show(h.toFixed(1) + ' m', null, dep);
    } else if (layer === 'tem' && TEM) {
      var fr3 = frac('thd');
      if (fr3 === null) return;
      var t = FC.sample(TEM, TEM.sst, fr3 * (TEM.T - 1), lat, lng);
      if (t !== t) { show('--', null, dep); return; }
      show(t.toFixed(1) + ' °C', null, dep);
    } else {
      show('--', null, dep);
    }
  }

  setInterval(update, 250);
})();
