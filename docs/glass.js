/* glass.js : شكل زجاجي. للإزالة احذف سطره من index.html */
(function () {
  var s = document.createElement('style');
  s.textContent = [
    'body #info, body #legend, body #lpan, body #lbtn, body .leaflet-bar a[class] {',
    '  -webkit-backdrop-filter: blur(12px) saturate(1.6);',
    '  backdrop-filter: blur(12px) saturate(1.6);',
    '}',
    'body #info, body #legend {',
    '  background: rgba(11,24,41,.55) !important;',
    '  border: 1px solid rgba(255,255,255,.22) !important;',
    '  box-shadow: inset 0 1px 0 rgba(255,255,255,.25), 0 6px 18px rgba(0,0,0,.3) !important;',
    '}',
    'body #lpan {',
    '  background: rgba(11,24,41,.62) !important;',
    '  border-left: 1px solid rgba(255,255,255,.22);',
    '}',
    'body #lbtn {',
    '  background: rgba(20,168,154,.65) !important;',
    '  border: 1px solid rgba(255,255,255,.4) !important;',
    '  box-shadow: inset 0 1px 0 rgba(255,255,255,.45), 0 6px 18px rgba(0,0,0,.35) !important;',
    '}',
    'body .leaflet-bar a[class] {',
    '  background-color: rgba(11,24,41,.55) !important;',
    '}'
  ].join('\n');
  document.head.appendChild(s);
})();
