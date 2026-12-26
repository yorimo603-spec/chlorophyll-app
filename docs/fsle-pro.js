/* fsle-pro.js : ألوان ومقياس وقراءة القيمة + زرّا Copernicus / WMOP */
(function () {
  var r = new XMLHttpRequest();
  r.open('GET', 'fsle.js?v=6', false);
  r.send();
  var code = r.responseText;

  function swap(a, b) { code = code.replace(a, b); }

  swap(/var STOPS = \[[\s\S]*?\]\];/,
    "var STOPS = [[0,20,60,140,150],[0.25,20,110,200,175],[0.45,0,190,200,200],[0.6,60,215,100,230]," +
    "[0.75,245,230,50,245],[0.9,250,135,30,255],[1,225,35,60,255]];");
  swap("0.9 * (v[i] - avg[i])", "0.3 * (v[i] - avg[i])");
  swap("Math.max(0.55, Math.min(1, 1 - (m.getZoom() - 8) * 0.15))", "0.9");
  swap("height:8px;border-radius", "height:12px;border-radius");
  swap("'fsle_dz.json?t='", "'fsle_' + src + '.json?t='");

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

  function probe() {
    var mk = D.createElement('div'), raw = null;
    mk.style.cssText = 'position:fixed;z-index:1001;display:none;pointer-events:none;transform:translate(-50%,-14px);' +
      'text-align:center;color:#fff;font-size:13px;white-space:nowrap';
    D.body.appendChild(mk);
    setInterval(function () {
      if (!on || !data || !data.b) { mk.style.display = 'none'; return; }
      if (!raw || raw.d !== data) raw = { d: data, s: atob(data.b) };
      var box = map.getContainer().getBoundingClientRect(), c = map.getCenter();
      var x = Math.round((c.lng - data.lon0) / data.d), y = Math.round((c.lat - data.lat0) / data.d), q = 255;
      if (x >= 0 && y >= 0 && x < data.nx && y < data.ny) q = raw.s.charCodeAt(y * data.nx + x);
      var f = q / 254;
      var txt = q === 255 ? 'لا توجد بيانات' :
        'FSLE ' + (f * data.vmax).toFixed(2) + ' /يوم · ' + (f < 0.35 ? 'ضعيف' : f < 0.65 ? 'متوسط' : 'قوي');
      mk.style.left = (box.left + box.width / 2) + 'px';
      mk.style.top = (box.top + box.height / 2) + 'px';
      mk.style.display = 'block';
      mk.innerHTML = '<div style="font-size:28px;line-height:28px;text-shadow:0 0 4px #000">⊕</div>' +
        '<div dir="rtl" style="background:rgba(10,20,35,.9);padding:5px 10px;border-radius:9px">' + txt + '</div>';
    }, 300);
  }
  swap("// إذا فُعّلت", probe.toString() + "\nprobe();\n// إذا فُعّلت");

  var s = document.createElement('script');
  s.textContent = code;
  document.body.appendChild(s);
})();
