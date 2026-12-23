/* truecolor.js (v2): VIIRS 250 م + Sentinel-2 30 م عند التقريب */
(function () {
  if (typeof map === 'undefined') return;
  var group = null, back = 1;
  var BASE = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/';

  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:10px;top:70px;z-index:1002;display:flex;flex-direction:column;align-items:flex-end;gap:6px';
  function button(text) {
    var b = document.createElement('button');
    b.textContent = text;
    b.style.cssText = 'height:40px;border:1px solid rgba(255,255,255,.2);border-radius:10px;background:rgba(11,24,41,.92);color:#fff;font-size:14px;padding:0 12px';
    return b;
  }
  var main = button('🛰 صورة حقيقية');
  var bar = document.createElement('div');
  bar.style.cssText = 'display:none;direction:ltr;gap:6px';
  var prev = button('◀'), label = button(''), next = button('▶');
  bar.appendChild(prev);
  bar.appendChild(label);
  bar.appendChild(next);
  box.appendChild(main);
  box.appendChild(bar);
  document.body.appendChild(box);
  L.DomEvent.disableClickPropagation(box);

  function day(n) {
    return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  }
  function draw() {
    if (group) map.removeLayer(group);
    group = L.layerGroup();
    L.tileLayer(BASE + 'VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/' + day(back) + '/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg',
      { maxNativeZoom: 9, maxZoom: 19, zIndex: 5, attribution: 'NASA GIBS' }).addTo(group);
    // Sentinel-2: نجمع 5 أيام لأن القمر لا يمر يوميا ، الأحدث في الأعلى
    for (var k = 4; k >= 0; k--) {
      L.tileLayer(BASE + 'HLS_S30_Nadir_BRDF_Adjusted_Reflectance/default/' + day(back + k) + '/GoogleMapsCompatible_Level12/{z}/{y}/{x}.png',
        { minZoom: 10, maxNativeZoom: 12, maxZoom: 19, zIndex: 10 - k }).addTo(group);
    }
    group.addTo(map);
    label.textContent = day(back);
  }
  main.onclick = function () {
    if (group) {
      map.removeLayer(group);
      group = null;
      bar.style.display = 'none';
      main.style.background = 'rgba(11,24,41,.92)';
    } else {
      draw();
      bar.style.display = 'flex';
      main.style.background = '#d4980a';
    }
  };
  prev.onclick = function () { back++; draw(); };
  next.onclick = function () { if (back > 1) { back--; draw(); } };
})();
