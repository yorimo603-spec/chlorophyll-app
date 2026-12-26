/* glass.js (v2) : شكل زجاجي. للإزالة احذف سطره من index.html */
(function () {
  var s = document.createElement('style');
  s.textContent = [
    'body #info, body #legend, body #lpan, body #lbtn, body #ctl, body .leaflet-bar a[class] {',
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
    '}',
    /* شريط الأيام */
    'body #ctl {',
    '  border-top: 1px solid rgba(255,255,255,.25);',
    '}',
    'body #cseg .cs {',
    '  background: rgba(11,24,41,.50) !important;',
    '  text-shadow: 0 1px 3px rgba(0,0,0,.8);',
    '}',
    'body #cseg .cs.alt {',
    '  background: rgba(11,24,41,.66) !important;',
    '}',
    'body #cBtn {',
    '  background: rgba(255,255,255,.16) !important;',
    '}',
    'body #cBtn.on {',
    '  background: rgba(212,152,10,.85) !important;',
    '}',
    'body #cbub {',
    '  background: rgba(212,152,10,.85) !important;',
    '  box-shadow: inset 0 1px 0 rgba(255,255,255,.4), 0 4px 12px rgba(0,0,0,.35) !important;',
    '}'
  ].join('\n');
  document.head.appendChild(s);
})();
(function () {
  var s = document.createElement('style');
  s.textContent =
    'body #cpbub { background: rgba(11,24,41,.55) !important; border: 1px solid rgba(255,255,255,.25) !important;' +
    ' -webkit-backdrop-filter: blur(12px) saturate(1.6); backdrop-filter: blur(12px) saturate(1.6); }';
  document.head.appendChild(s);
})();
