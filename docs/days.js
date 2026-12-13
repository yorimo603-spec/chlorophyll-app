(function () {
  var D = document;
  var LABELS = ['اليوم', 'أمس', 'قبل يومين', 'قبل 3 أيام'];
  var cur = 0;
  var orig = null;
  var cache = {};
  var token = 0;
  var row = null;

  var st = D.createElement('style');
  st.textContent = '#cdays{display:flex;direction:rtl;gap:4px;justify-content:center;margin-top:4px}' +
    '#cdays button{flex:1;min-width:0;margin:0!important;padding:8px 2px!important;font-size:12px!important}' +
    'body #mpanel button{background:rgba(255,255,255,.07)!important;color:#e6f1fb!important;border:1px solid rgba(255,255,255,.10)!important;border-radius:10px!important}' +
    'body #mpanel button.on{background:rgba(45,212,191,.15)!important;color:#8ff3e4!important;border-color:rgba(45,212,191,.55)!important}';
  D.head.appendChild(st);

  function setInfo(d) {
    var el = D.getElementById('info');
    if (!el || !d) return;
    el.innerHTML = 'الكلوروفيل في البحر المتوسط (قياسات حقيقية)<br>اليوم المعروض: ' + d.date +
      (d.days ? '<br>مدمج من ' + d.days + ' أيام' : '');
  }

  function mark() {
    if (!row) return;
    for (var i = 0; i < row.children.length; i++) {
      row.children[i].className = (i === cur) ? 'on' : '';
    }
  }

  function redraw() {
    if (window.chlLayer && map.hasLayer(chlLayer)) chlLayer._draw();
  }

  function load(k) {
    if (cache[k]) return Promise.resolve(cache[k]);
    var t = Date.now();
    return Promise.all([
      fetch('chl_latest_' + k + '.json?' + t).then(function (r) { if (!r.ok) throw 0; return r.json(); }),
      fetch('chl_dz_' + k + '.json?' + t).then(function (r) { if (!r.ok) throw 0; return r.json(); })
    ]).then(function (res) {
      var p = prep(res[0], 3);
      var p2 = prep(res[1], 4);
      cache[k] = {d: res[0], p: p, dz: {d: res[1], bnd: p2.bnd, p: p2}};
      return cache[k];
    });
  }

  function pick(k) {
    if (!orig) orig = {data: data, genP: genP, bnd: bnd, chlDz: chlDz};
    var my = ++token;
    if (k === 0) {
      data = orig.data; genP = orig.genP; bnd = orig.bnd; chlDz = orig.chlDz;
      cur = 0; mark(); setInfo(data); redraw();
      return;
    }
    var info = D.getElementById('info');
    if (info) info.textContent = 'جاري تحميل ' + LABELS[k] + '...';
    load(k).then(function (c) {
      if (my !== token) return;
      data = c.d; genP = c.p; bnd = c.p.bnd; chlDz = c.dz;
      cur = k; mark(); setInfo(c.d); redraw();
    }).catch(function () {
      if (my !== token) return;
      if (info) info.textContent = 'تعذر تحميل هذا اليوم (الملفات غير موجودة بعد)';
      cur = 0; mark();
    });
  }

  function build(panel) {
    row = D.createElement('div');
    row.id = 'cdays';
    LABELS.forEach(function (txt, i) {
      var b = D.createElement('button');
      b.textContent = txt;
      b.onclick = function () { cur = i; mark(); pick(i); };
      row.appendChild(b);
    });
    panel.appendChild(row);
    mark();

    // رفع حقوق الخريطة فوق اللوحة تلقائياً
    function lift() {
      var lbs = D.querySelectorAll('.leaflet-bottom');
      var r = panel.getBoundingClientRect();
      var visible = panel.offsetHeight > 0 && r.top > 0;
      for (var j = 0; j < lbs.length; j++) {
        lbs[j].style.bottom = visible ? (window.innerHeight - r.top + 6) + 'px' : '';
      }
    }
    lift();
    setInterval(lift, 800);
  }

  var tries = 0;
  var iv = setInterval(function () {
    var panel = D.getElementById('mpanel');
    if (panel && typeof prep === 'function') {
      clearInterval(iv);
      build(panel);
    } else if (++tries > 50) {
      clearInterval(iv);
    }
  }, 200);
})();
