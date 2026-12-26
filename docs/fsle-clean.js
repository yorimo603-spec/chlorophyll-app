/* fsle-clean.js : عرض أنظف للجبهات (يعدّل fsle.js عند تحميله) */
(function () {
  var r = new XMLHttpRequest();
  r.open('GET', 'fsle.js?v=6', false);
  r.send();
  var code = r.responseText;
  function swap(a, b) { code = code.replace(a, function () { return b; }); }

  /* أسهم التيار الخفيفة */
  function arrows(x, m, W, H) {
    if (!arrows.asked) {
      arrows.asked = true;
      fetch('forecast_latest.json?t=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
        arrows.c = d.layers.cur;
        if (layer && on) layer._draw();
      }).catch(function () { arrows.asked = false; });
    }
    var c = arrows.c;
    if (!c) return;
    var ti = 0, best = 1e15;
    c.times.forEach(function (t, i) {
      var g = Math.abs(Date.parse(t) - Date.now());
      if (g < best) { best = g; ti = i; }
    });
    x.strokeStyle = 'rgba(255,255,255,0.4)';
    x.lineWidth = 1.2;
    for (var py = 28; py < H; py += 56) {
      for (var px = 28; px < W; px += 56) {
        var ll = m.containerPointToLatLng([px, py]);
        var j = Math.round((ll.lat - c.lats[0]) / (c.lats[1] - c.lats[0]));
        var i = Math.round((ll.lng - c.lons[0]) / (c.lons[1] - c.lons[0]));
        if (j < 0 || i < 0 || j >= c.lats.length || i >= c.lons.length) continue;
        var u = c.u[ti][j][i], v = c.v[ti][j][i];
        if (u === null || v === null) continue;
        var len = 8 + Math.min(Math.sqrt(u * u + v * v), 0.6) * 18;
        x.save();
        x.translate(px, py);
        x.rotate(Math.atan2(-v, u));
        x.beginPath();
        x.moveTo(-len / 2, 0); x.lineTo(len / 2, 0);
        x.moveTo(len / 2 - 4, -3); x.lineTo(len / 2, 0); x.lineTo(len / 2 - 4, 3);
        x.stroke();
        x.restore();
      }
    }
  }

  /* قراءة قيمة الجبهة عند علامة التصويب */
  function probe() {
    var mk = D.createElement('div'), raw = null;
    mk.style.cssText = 'position:fixed;left:50%;top:50%;z-index:1001;display:none;pointer-events:none;' +
      'transform:translate(-50%,22px);color:#fff;font-size:13px;white-space:nowrap;' +
      'background:rgba(10,20,35,.85);padding:5px 10px;border-radius:9px';
    mk.dir = 'rtl';
    D.body.appendChild(mk);
    setInterval(function () {
      if (!on || !data || !data.b) { mk.style.display = 'none'; return; }
      if (!raw || raw.d !== data) raw = { d: data, s: atob(data.b) };
      var c = map.getCenter();
      var x = Math.round((c.lng - data.lon0) / data.d), y = Math.round((c.lat - data.lat0) / data.d), q = 255;
      if (x >= 0 && y >= 0 && x < data.nx && y < data.ny) q = raw.s.charCodeAt(y * data.nx + x);
      var f = q / 254;
      mk.textContent = q === 255 ? 'لا توجد بيانات' :
        'FSLE ' + (f * data.vmax).toFixed(2) + ' /يوم · ' + (f < 0.35 ? 'ضعيف' : f < 0.65 ? 'متوسط' : 'قوي');
      mk.style.display = 'block';
    }, 300);
  }

  swap(/var STOPS = \[[\s\S]*?\]\];/,
    "var STOPS = [[0,30,170,150,0],[0.45,30,170,150,0],[0.58,40,200,140,190]," +
    "[0.72,190,225,70,240],[0.87,250,185,40,250],[1,235,60,50,255]];");
  swap("0.9 * (v[i] - avg[i])", "0.6 * (v[i] - avg[i])");
  swap("Math.max(0.55, Math.min(1, 1 - (m.getZoom() - 8) * 0.15))", "1");

  swap("x.drawImage(off, 0, 0, W, H);",
    "if (!(window.chlLayer && m.hasLayer(chlLayer)) && !(window.TEMP && TEMP.isOn())) {\n" +
    "  x.fillStyle = 'rgba(10,28,62,0.82)'; x.fillRect(0, 0, W, H);\n" +
    "}\n" +
    "arrows(x, m, W, H);\n" +
    "x.filter = 'blur(0.8px)'; x.drawImage(off, 0, 0, W, H); x.filter = 'none';");

  swap("'fsle_dz.json?t='", "'fsle_' + src + '.json?t='");
  swap("height:8px;border-radius", "height:12px;border-radius");

  swap("function show() {",
    "var src = 'dz';\n" +
    "function pick(s) { if (s === src) return; src = s; data = null; vals = null; setOn(false); setOn(true); }\n" +
    "function btn(s, name) { return '<button data-s=\"' + s + '\" style=\"flex:1;margin:4px 2px 0;padding:7px;border:0;border-radius:8px;font-weight:bold;' +\n" +
    "  (s === src ? 'background:#f5b83d;color:#111' : 'background:#24344f;color:#fff') + '\">' + name + '</button>'; }\n" +
    "function show() {");

  swap("'<canvas width=\"256\" height=\"1\"></canvas>' +",
    "'<div style=\"display:flex\">' + btn('dz', 'Copernicus') + btn('wmop', 'WMOP') + '</div>' +\n" +
    "'<canvas width=\"256\" height=\"1\"></canvas>' +\n" +
    "'<div style=\"display:flex;justify-content:space-between\"><span>0</span><span>' + (data.vmax / 2).toFixed(2) +\n" +
    "'</span><span>' + data.vmax.toFixed(2) + '+ /يوم</span></div>' +");

  swap("layer._draw(); };",
    "layer._draw(); };\n" +
    "panel.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { pick(b.getAttribute('data-s')); }; });");

  swap("var FsleLayer", arrows.toString() + "\nvar FsleLayer");
  swap("// إذا فُعّلت", probe.toString() + "\nprobe();\n// إذا فُعّلت");

  var s = document.createElement('script');
  s.textContent = code;
  document.body.appendChild(s);
})();
