/* truecolor.js (v3): الصورة الحقيقية داخل قائمة الطبقات */
(function () {
  'use strict';
  if (typeof map === 'undefined') return;
  var D = document;
  var BASE = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/';
  var OTHERS = ['mChl', 'mCur', 'mWav', 'mTemp', 'mWind', 'mPlk'];
  var on = false, back = 1, group = null, grace = 0;

  var css = D.createElement('style');
  css.textContent =
    '#tcpan{position:fixed;left:0;right:0;bottom:0;z-index:1001;display:none;direction:ltr;height:52px;padding-bottom:env(safe-area-inset-bottom,0px);background:#3a3a3a}' +
    '#tcpan button{flex:1;border:0;background:transparent;color:#fff;font-size:18px}' +
    'body.tc-open #lbtn{bottom:calc(70px + env(safe-area-inset-bottom,0px))!important}' +
    'body.tc-open .leaflet-bottom{bottom:calc(56px + env(safe-area-inset-bottom,0px))}';
  D.head.appendChild(css);

  var panel = D.createElement('div');
  panel.id = 'tcpan';
  panel.innerHTML = '<button id="tcPrev">◀</button><button id="tcDate"></button><button id="tcNext">▶</button>';
  D.body.appendChild(panel);
  L.DomEvent.disableClickPropagation(panel);

  var hidden = D.createElement('button');
  hidden.id = 'mTrue';
  hidden.style.display = 'none';
  D.body.appendChild(hidden);

  function day(n) {
    return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  }

  function draw() {
    if (group) map.removeLayer(group);
    group = L.layerGroup();
    L.tileLayer(BASE + 'VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/' + day(back) + '/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg',
      { maxNativeZoom: 9, maxZoom: 19, zIndex: 5, attribution: 'NASA GIBS' }).addTo(group);
    for (var k = 4; k >= 0; k--) {
      L.tileLayer(BASE + 'HLS_S30_Nadir_BRDF_Adjusted_Reflectance/default/' + day(back + k) + '/GoogleMapsCompatible_Level12/{z}/{y}/{x}.png',
        { minZoom: 10, maxNativeZoom: 12, maxZoom: 19, zIndex: 10 - k }).addTo(group);
    }
    group.addTo(map);
    D.getElementById('tcDate').textContent = day(back);
  }

  function setOn(v) {
    if (v === on) return;
    on = v;
    hidden.className = v ? 'on' : '';
    panel.style.display = v ? 'flex' : 'none';
    D.body.classList.toggle('tc-open', v);
    if (v) {
      grace = Date.now() + 1500;
      OTHERS.forEach(function (id) {
        var b = D.getElementById(id);
        if (!b || b.className !== 'on') return;
        if (id === 'mPlk') {
          var t = D.querySelector('[data-b="mPlk"]');
          if (t) t.click();
        } else b.click();
      });
      draw();
    } else if (group) {
      map.removeLayer(group);
      group = null;
    }
  }

  var grid = D.querySelector('#lpan .lg');
  if (grid) {
    var tile = D.createElement('button');
    tile.className = 'lc';
    tile.setAttribute('data-b', 'mTrue');
    tile.innerHTML = '<span class="lt" style="background:linear-gradient(135deg,#0b3d66,#1f7a8c 50%,#8a9a4a)">🛰</span><span class="ln">صورة حقيقية</span>';
    tile.onclick = function () {
      setOn(!on);
      var lp = D.getElementById('lpan');
      if (lp) lp.classList.remove('open');
      D.body.classList.remove('lp-open');
    };
    grid.appendChild(tile);
  }

  D.getElementById('tcPrev').onclick = function () { back++; draw(); };
  D.getElementById('tcNext').onclick = function () { if (back > 1) { back--; draw(); } };

  // إذا فُعّلت طبقة أخرى تُغلق الصورة الحقيقية
  setInterval(function () {
    if (!on || Date.now() < grace) return;
    for (var i = 0; i < OTHERS.length; i++) {
      var b = D.getElementById(OTHERS[i]);
      if (b && b.className === 'on') { setOn(false); return; }
    }
  }, 400);
})();
