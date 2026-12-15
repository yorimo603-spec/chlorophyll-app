/* center-probe.js
   مؤشر ثابت في وسط الخريطة يعرض قيمة الطبقة النشطة في ذلك المكان.
   الطبقات: التيارات (km/h + اتجاه) / الأمواج (م) / الحرارة (°C)
   يقرأ الوقت من شريط الزمن الظاهر، ويستعمل دوال FC من forecast.js */
(function () {
  'use strict';

  var DATA_URL = 'forecast_latest.json';
  var CUR = null, WAV = null, TEM = null;
  var curOff = 0, wavOff = 0, refT = 1;
  var ready = false, loading = false;

  // ===== الواجهة =====
  var css = document.createElement('style');
  css.textContent =
    '#cprobe{position:fixed;left:50%;top:50%;width:0;height:0;z-index:1000;pointer-events:none;display:none}' +
    '#cprobe svg.cx{position:absolute;left:-18px;top:-18px;width:36px;height:36px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;filter:drop-shadow(0 0 2px rgba(0,0,0,.9))}' +
    '#cpbub{position:absolute;left:0;bottom:26px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;white-space:nowrap;direction:ltr;background:rgba(11,24,41,.92);color:#e6f1fb;border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:5px 12px;font-size:16px;font-weight:600;box-shadow:0 3px 10px rgba(0,0,0,.4)}' +
    '#cpbub::after{content:"";position:absolute;left:50%;top:100%;margin-left:-6px;border-style:solid;border-width:6px 6px 0 6px;border-color:rgba(11,24,41,.92) transparent transparent transparent}' +
    '#cparr{display:none;width:18px;height:18px;fill:#8ff3e4}';
  document.head.appendChild(css);

  var root = document.createElement('div');
  root.id = 'cprobe';
  root.innerHTML =
    '<svg class="cx" viewBox="0 0 36 36" aria-hidden="true">' +
    '<circle cx="18" cy="18" r="4"/><path d="M18 3v8M18 25v8M3 18h8M25 18h8"/></svg>' +
    '<div id="cpbub"><svg id="cparr" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l6 9h-4v11h-4V11H6z"/></svg><span id="cptxt">--</span></div>';
  document.body.appendChild(root);
  var elTxt = document.getElementById('cptxt');
  var elArr = document.getElementById('cparr');

  // ===== أدوات =====
  function getMap() {
    try { return (typeof map !== 'undefined') ? map : null; } catch (e) { return null; }
  }
  function isOn(id) {
    var b = document.getElementById(id);
    return !!(b && b.className === 'on');
  }
  function active() {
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
  function show(text, rot) {
    root.style.display = 'block';
    elTxt.textContent = text;
    if (rot === null || rot === undefined) {
      elArr.style.display = 'none';
    } else {
      elArr.style.display = 'block';
      elArr.style.transform = 'rotate(' + rot + 'deg)';
    }
  }
  function update() {
    var m = getMap();
    var layer = active();
    if (!m || !m.getCenter || !layer) { root.style.display = 'none'; return; }
    if (!ready) { load(); root.style.display = 'block'; elTxt.textContent = '...'; elArr.style.display = 'none'; return; }

    var sz = m.getSize();
    if (window.LAND && LAND.ready && LAND.ready() && LAND.isLand(sz.x / 2, sz.y / 2)) {
      show('يابسة', null);
      return;
    }
    var c = m.getCenter(), lat = c.lat, lng = c.lng;

    if (layer === 'cur' && CUR) {
      var fr = frac('fhd');
      if (fr === null) return;
      var ff = fr * (refT - 1) - curOff;
      var u = FC.sample(CUR, CUR.u, ff, lat, lng);
      var v = FC.sample(CUR, CUR.v, ff, lat, lng);
      if (u !== u || v !== v) { show('--', null); return; }
      var sp = Math.sqrt(u * u + v * v) * 3.6;
      var to = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360;
      show(sp.toFixed(1) + ' km/h', to);
    } else if (layer === 'wav' && WAV) {
      var fr2 = frac('fhd');
      if (fr2 === null) return;
      var fw = fr2 * (refT - 1) - wavOff;
      var h = FC.sample(WAV, WAV.hs, fw, lat, lng);
      if (h !== h) { show('--', null); return; }
      show(h.toFixed(1) + ' m', null);
    } else if (layer === 'tem' && TEM) {
      var fr3 = frac('thd');
      if (fr3 === null) return;
      var t = FC.sample(TEM, TEM.sst, fr3 * (TEM.T - 1), lat, lng);
      if (t !== t) { show('--', null); return; }
      show(t.toFixed(1) + ' °C', null);
    } else {
      show('--', null);
    }
  }

  setInterval(update, 250);
})();
