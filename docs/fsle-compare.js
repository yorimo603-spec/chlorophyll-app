/* fsle-compare.js : يضيف زرّي Copernicus / WMOP إلى fsle.js دون تعديله */
(function () {
  var r = new XMLHttpRequest();
  r.open('GET', 'fsle.js?v=6', false);
  r.send();
  var code = r.responseText;

  function swap(a, b) {
    if (code.indexOf(a) < 0) alert('fsle-compare: لم أجد ' + a);
    code = code.replace(a, b);
  }

  swap("'fsle_dz.json?t='", "'fsle_' + src + '.json?t='");

  swap("function show() {",
    "var src = 'dz';\n" +
    "function pick(s) { if (s === src) return; src = s; data = null; vals = null; setOn(false); setOn(true); }\n" +
    "function btn(s, name) { return '<button data-s=\"' + s + '\" style=\"flex:1;margin:4px 2px 0;padding:7px;border:0;border-radius:8px;font-weight:bold;' +\n" +
    "  (s === src ? 'background:#f5b83d;color:#111' : 'background:#24344f;color:#fff') + '\">' + name + '</button>'; }\n" +
    "function show() {");

  swap("'<canvas width=\"256\" height=\"1\"></canvas>' +",
    "'<div style=\"display:flex\">' + btn('dz', 'Copernicus') + btn('wmop', 'WMOP') + '</div>' +\n" +
    "'<canvas width=\"256\" height=\"1\"></canvas>' +");

  swap("layer._draw(); };",
    "layer._draw(); };\n" +
    "panel.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { pick(b.getAttribute('data-s')); }; });");

  var s = document.createElement('script');
  s.textContent = code;
  document.body.appendChild(s);
})();
