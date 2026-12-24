/* menu-style.js (v1): أيقونات متحركة وألوان معبرة لقائمة الطبقات */
(function () {
  'use strict';
  var css = document.createElement('style');
  css.textContent = [
    '#lpan .lc .lt{overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,.45);transition:transform .15s}',
    '#lpan .lc:active .lt{transform:scale(.92)}',
    '#lpan .lc .lt svg.ms{width:100%!important;height:100%!important}',
    '.ms .flow{stroke-dasharray:18 10;animation:msflow 1.4s linear infinite}',
    '.ms .fast{animation-duration:.8s}',
    '.ms .wave{animation:mswave 2s linear infinite}',
    '.ms .leaf{transform-origin:50px 65px;animation:mssway 2.6s ease-in-out infinite alternate}',
    '.ms .merc{transform-origin:50px 56px;animation:msrise 2.4s ease-in-out infinite alternate}',
    '.ms .dot{animation:msfloat 2s ease-in-out infinite alternate}',
    '.ms .orbit{transform-origin:50px 40px;animation:msspin 5s linear infinite}',
    '@keyframes msflow{to{stroke-dashoffset:-28}}',
    '@keyframes mswave{to{transform:translateX(-40px)}}',
    '@keyframes mssway{from{transform:rotate(-9deg)}to{transform:rotate(9deg)}}',
    '@keyframes msrise{from{transform:scaleY(.25)}to{transform:scaleY(1)}}',
    '@keyframes msfloat{from{transform:translateY(-4px)}to{transform:translateY(5px)}}',
    '@keyframes msspin{to{transform:rotate(360deg)}}'
  ].join('');
  document.head.appendChild(css);

  function wave(y, o) {
    return '<path opacity="' + o + '" d="M-10 ' + y + ' q10 -10 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0"/>';
  }
  function dot(x, y, r, c, d) {
    return '<circle class="dot" style="animation-delay:-' + d + 's" cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '" stroke="none"/>';
  }

  var ICONS = {
    mChl: ['#064e3b,#16a34a,#a3e635',
      '<g class="leaf"><path d="M50 66C22 52 28 20 72 14C78 46 70 62 50 66Z" fill="#d9f99d" stroke="none"/><path d="M50 72V62M50 62L66 24M54 50l-12-8M59 39l10-1" stroke="#166534"/></g>'],
    mCur: ['#0c2461,#1e6fd9,#22d3ee',
      '<path class="flow" d="M8 22C30 6 55 40 90 20"/><path class="flow" d="M8 42C30 26 55 60 90 40" stroke="#a5f3fc"/><path class="flow" d="M8 62C30 46 55 80 90 60"/><path d="M82 16l9 4-5 8M82 36l9 4-5 8"/>'],
    mWav: ['#172554,#2563eb,#38bdf8',
      '<g class="wave">' + wave(28, 0.55) + wave(45, 1) + wave(62, 0.75) + '</g>'],
    mTemp: ['#1d4ed8,#f59e0b,#dc2626',
      '<path d="M43 14a7 7 0 0 1 14 0v34a13 13 0 1 1-14 0Z" fill="rgba(255,255,255,.9)" stroke="none"/><rect class="merc" x="47" y="18" width="6" height="40" rx="3" fill="#dc2626" stroke="none"/><circle cx="50" cy="59" r="8" fill="#dc2626" stroke="none"/><path d="M66 20h8M66 32h8M66 44h8"/>'],
    mWind: ['#334155,#0ea5a4,#99f6e4',
      '<path class="flow fast" d="M10 28H62c14 0 14-18 1-15"/><path class="flow fast" d="M10 42H76c16 0 14 20 0 16"/><path class="flow fast" d="M16 56H50"/>'],
    mPlk: ['#2e1065,#7c3aed,#2dd4bf',
      dot(28, 30, 9, '#f0abfc', 0) + dot(58, 22, 6, '#a7f3d0', 0.7) + dot(72, 50, 11, '#fde68a', 1.2) + dot(40, 56, 7, '#bae6fd', 0.4) + dot(52, 40, 4, '#fff', 1.6)],
    mTrue: ['#020617,#0f172a,#1e3a8a',
      '<circle cx="50" cy="40" r="21" fill="#2563eb" stroke="#93c5fd" stroke-width="2"/><path d="M36 30q10-10 18-3q-2 9-10 8t-8-5M52 45q11-4 14 3q-5 10-11 9z" fill="#4ade80" stroke="none"/><g class="orbit"><rect x="46" y="6" width="8" height="8" rx="2" fill="#fbbf24" stroke="none"/><path d="M36 10h9M55 10h9" stroke="#e2e8f0" stroke-width="5"/></g>']
  };

  function apply() {
    Object.keys(ICONS).forEach(function (id) {
      var box = document.querySelector('#lpan [data-b="' + id + '"] .lt');
      if (!box || box.querySelector('svg.ms')) return;
      box.style.setProperty('background', 'linear-gradient(135deg,' + ICONS[id][0] + ')', 'important');
      box.innerHTML = '<svg class="ms" viewBox="0 0 100 80" aria-hidden="true"><g fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">' + ICONS[id][1] + '</g></svg>';
    });
  }
  apply();
  setTimeout(apply, 1500);
})();
