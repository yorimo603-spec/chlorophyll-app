/* truecolor.js : صورة القمر الصناعي اليومية (NASA GIBS) */
(function () {
  if (typeof map === 'undefined') return;
  var layer = null, back = 1;   // 1 = أمس

  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:10px;top:70px;z-index:1002;display:flex;flex-direction:column;align-items:flex-end;gap:6px';
  var BTN = 'height:40px;border:1px solid rgba(255,255,255,.2);border-radius:10px;background:rgba(11,24,41,.92);color:#fff;font-size:14px;padding:0 12px';
  function button(text) {
    var b = document.createElement('button');
    b.textContent = text;
    b.style.cssText = BTN;
    return b;
  }
  var main = button('🛰 صورة حقيقية');
  var bar = document.createElement('div');
  bar.style.cssText = 'display:none;direction:ltr;align-items:center;gap:6px';
  var prev = button('◀'), next = button('▶'), label = button('');
  bar.appendChild(prev);
  bar.appendChild(label);
  bar.appendChild(next);
  box.appendChild(main);
  box.appendChild(bar);
  document.body.appendChild(box);
  L.DomEvent.disableClickPropagation(box);

  function day() {
    return new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
  }
  function draw() {
    if (layer) map.removeLayer(layer);
    layer = L.tileLayer('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/' + day() + '/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg',
      { maxNativeZoom: 9, maxZoom: 19, zIndex: 5, attribution: 'NASA GIBS' }).addTo(map);
    label.textContent = day();
  }
  main.onclick = function () {
    if (layer) {
      map.removeLayer(layer);
      layer = null;
      bar.style.display = 'none';
      main.style.background = 'rgba(11,24,41,.92)';
    } else {
      draw();
      bar.style.display = 'flex';
      main.style.background = '#d4980a';
    }
  };
  prev.onclick = function () { back++; draw(); };
  next.onclick = function () { if (back > 0) { back--; draw(); } };
})();
