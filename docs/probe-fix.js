/* probe-fix.js (v4) : عمق الطبقة المختارة + عمق البحر في طبقة الجبهات */
(function () {
  function deepCode() {
    var DEEP = {};
    function deepDepth() {
      var list = document.querySelectorAll('#fbody [data-d]');
      for (var i = 0; i < list.length; i++) {
        if (list[i].style.background.indexOf('212') !== -1) {
          return Number(list[i].getAttribute('data-d'));
        }
      }
      return 0;
    }
    function loadDeep(d) {
      DEEP[d] = 'loading';
      fetch('forecast_deep_' + d + '.json?t=' + Date.now())
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (j) {
          var ly = j.layers.cur;
          var g = FC.makeGrid(ly);
          g.u = FC.flat(ly.u, g);
          g.v = FC.flat(ly.v, g);
          DEEP[d] = g;
        })
        .catch(function () { delete DEEP[d]; });
    }
    function showDeep(lat, lng, dep) {
      var d = deepDepth(), g = DEEP[d], fr = frac('fhd');
      var sea = dep.match(/\d+/);
      if (sea && Number(sea[0]) < d) {
        show('القاع أقل من ' + d + ' م', null, dep);
        return;
      }
      var label = 'عند ' + d + ' م' + (dep ? ' · ' + dep : '');
      if (!g) loadDeep(d);
      if (!g || g === 'loading' || fr === null) { show('...', null, label); return; }
      var base = Date.parse(CUR.times[0]);
      var step = Date.parse(CUR.times[1]) - base;
      var ff = fr * (refT - 1) - (Date.parse(g.times[0]) - base) / step;
      var u = FC.sample(g, g.u, ff, lat, lng);
      var v = FC.sample(g, g.v, ff, lat, lng);
      if (u !== u || v !== v) { show('--', null, label); return; }
      var sp = Math.sqrt(u * u + v * v) * 3.6;
      var to = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360;
      show(sp.toFixed(1) + ' km/h', to, label);
    }
  }

  var req = new XMLHttpRequest();
  req.open('GET', 'center-probe.js?t=' + Date.now(), false);
  req.send();
  var src = req.responseText;

  var code = deepCode.toString();
  code = code.slice(code.indexOf('{') + 1, code.lastIndexOf('}'));
  src = src.replace('function show(text, rot, dep) {', function () {
    return code + '\n  function show(text, rot, dep) {';
  });
  src = src.replace("if (layer === 'cur' && CUR) {",
    "if (layer === 'cur' && CUR && deepDepth()) { showDeep(lat, lng, dep); } else if (layer === 'cur' && CUR) {");

  /* طبقة الجبهات: تعرض الفقاعة عمق البحر */
  src = src.replace("if (chlOn()) return 'chl';",
    "if (chlOn()) return 'chl';\n    if (isOn('mFsl')) return 'fsl';");
  src = src.replace("var c = m.getCenter(), lat = c.lat, lng = c.lng;",
    "var c = m.getCenter(), lat = c.lat, lng = c.lng;\n" +
    "    root.querySelector('.cx').style.visibility = layer === 'fsl' ? 'hidden' : '';\n" +
    "    if (layer === 'fsl') { show(onLand(m) ? 'يابسة' : (depthFor(lat, lng) || '--'), null, ''); return; }");

  var el = document.createElement('script');
  el.text = src;
  document.head.appendChild(el);
})();
