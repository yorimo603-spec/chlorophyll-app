/* menu-style.js (v4): لوحة الطبقات بأسلوب بحري داكن */
(function () {
  'use strict';
  var D = document, panel = D.getElementById('lpan');
  if (!panel) return;

  var font = D.createElement('link');
  font.rel = 'stylesheet';
  font.href = 'https://fonts.googleapis.com/css2?family=Cairo:wght@500;700&display=swap';
  D.head.appendChild(font);

  var css = D.createElement('style');
  css.textContent = [
    '#lpan{direction:rtl;font-family:Cairo,Tahoma,sans-serif!important;width:min(360px,92vw)!important;box-sizing:border-box;overflow-y:auto;background:rgba(10,25,47,.85)!important;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border-left:1px solid rgba(0,180,216,.35);box-shadow:inset 0 0 30px rgba(0,245,212,.08),0 0 30px rgba(0,0,0,.5)!important}',
    '#lpan *{font-family:inherit}',
    '#lbar{display:flex;justify-content:space-between;align-items:center;margin:6px 0 12px;color:#9fdcea;font-size:13px}',
    '#lbar button{background:transparent;border:1px solid rgba(0,180,216,.45);color:#00f5d4;border-radius:20px;padding:4px 14px;font-size:13px}',
    '#lpan .lg{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:10px!important}',
    '#lpan .lc{position:relative;display:flex!important;flex-direction:column;align-items:center;gap:6px;margin:0!important;padding:10px 4px 8px!important;width:auto!important;border-radius:16px!important;border:1px solid rgba(0,180,216,.22)!important;background:rgba(255,255,255,.05)!important;transition:transform .2s,border-color .2s,box-shadow .2s}',
    '#lpan .lc:active{transform:scale(.95)}',
    '#lpan .lc:focus-visible{outline:2px solid #00f5d4;outline-offset:2px}',
    '@media(hover:hover){#lpan .lc:hover{transform:translateY(-2px);border-color:#00b4d8!important}}',
    '#lpan .lc .lt{display:flex!important;align-items:center;justify-content:center;width:56px!important;height:56px!important;min-height:0!important;aspect-ratio:auto!important;border:0!important;outline:0!important;border-radius:50%!important;box-shadow:none!important;background:radial-gradient(circle,rgba(0,180,216,.22),rgba(10,25,47,.4))!important}',
    '#lpan .lc .lt svg{width:38px!important;height:38px!important;fill:none;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}',
    '#lpan .lc .ln{color:#fff!important;font-size:12.5px!important;font-weight:700;margin:0!important;white-space:nowrap}',
    '#lpan .lc[data-on="1"]{border-color:#ffb703!important;background:rgba(255,183,3,.12)!important;box-shadow:0 0 14px rgba(255,183,3,.45)!important}',
    '#lpan .lc[data-on="1"] .ln{color:#ffb703!important}',
    '#lpan .lc[data-on="1"]::after{content:"✓";position:absolute;top:5px;left:5px;width:17px;height:17px;border-radius:50%;background:#ffb703;color:#0a192f;font-size:12px;font-weight:700;line-height:17px;text-align:center}',
    '.lc .fl{stroke-dasharray:9 6}',
    '.lc[data-on="1"] .fl,.lc:hover .fl{animation:lflow 1s linear infinite}',
    '.lc[data-on="1"] .gl,.lc:hover .gl{animation:lglow 1.6s ease-in-out infinite alternate}',
    '@keyframes lflow{to{stroke-dashoffset:-30}}',
    '@keyframes lglow{to{opacity:.4}}',
    '@media(prefers-reduced-motion:reduce){.lc *{animation:none!important}}'
  ].join('');
  D.head.appendChild(css);

  var C = '#00b4d8', T = '#00f5d4', A = '#ffb703';
  function p(d, c, k) { return '<path d="' + d + '" stroke="' + c + '"' + (k ? ' class="' + k + '"' : '') + '/>'; }
  function o(x, y, r, c, k) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '"' + (k ? ' class="' + k + '"' : '') + '/>'; }

  var ICONS = {
    mWav: p('M4 16q5-7 11 0t11 0t11 0t7-2', T, 'fl') + p('M4 26q5-7 11 0t11 0t11 0t7-2', C) + p('M4 36q5-7 11 0t11 0t11 0t7-2', '#3a7bd5'),
    mCur: p('M5 14C16 4 28 24 41 13', T, 'fl') + p('M5 26C16 16 28 36 41 25', C, 'fl') + p('M5 38C16 28 28 48 41 37', '#3a7bd5', 'fl') + p('M36 10l6 3-3 6M36 22l6 3-3 6', T),
    mChl: '<circle cx="24" cy="24" r="20" stroke="#2dd4bf" stroke-dasharray="40 8"/>' + p('M15 33C11 17 23 11 36 12C37 27 29 37 15 33Z', '#7ddf64') + p('M13 36L28 21', '#7ddf64') + o(38, 36, 2.5, T, 'gl'),
    mTemp: p('M14 9a4 4 0 0 1 8 0v20a8 8 0 1 1-8 0Z', '#fff') + p('M18 34V18', '#ff5a3c') + o(18, 35, 4, '#ff5a3c', 'gl') + p('M34 8v6', '#ff5a3c') + p('M34 18v6', A) + p('M34 28v6', T) + p('M34 38v3', C),
    mWind: p('M5 16H29c8 0 7-10 0-8', '#e0fbff', 'fl') + p('M5 25H37c8 0 7 11-1 9', T, 'fl') + p('M5 34H24', C, 'fl') + p('M36 14l7 4-7 4', A),
    mPlk: o(13, 15, 5, T, 'gl') + o(32, 11, 3, '#a78bfa') + o(35, 29, 6, C, 'gl') + o(17, 35, 3.5, '#7ddf64') + o(24, 23, 2, '#fff', 'gl') + o(40, 43, 2, T),
    mTrue: o(21, 27, 15, '#1d6fb8') + p('M12 20q7-6 13-1q-2 6-8 5M23 33q8-4 9 2', '#4ade80') + p('M31 10a9 9 0 0 1 8 8M32 4a15 15 0 0 1 13 13', A, 'gl') + o(31, 17, 2.5, '#fff'),
    mTide: p('M5 30q7-10 14 0t14 0t10-3', C, 'fl') + p('M5 40H43', '#3a7bd5') + p('M15 17V6M11 10l4-4 4 4', T) + p('M32 6v11M28 13l4 4 4-4', A)
  };

  var tiles = panel.querySelector('.lg');
  var bar = D.createElement('div');
  bar.id = 'lbar';
  bar.innerHTML = '<span aria-live="polite"></span><button type="button">إخفاء الكل</button>';
  if (tiles) tiles.parentNode.insertBefore(bar, tiles);

  function tileOf(id) { return panel.querySelector('[data-b="' + id + '"]'); }
  function isOn(id) {
    if (id === 'mTide') {
      var x = D.getElementById('tdX');
      return !!x && x.parentNode.parentNode.style.display === 'block';
    }
    var b = D.getElementById(id);
    return !!b && b.className === 'on';
  }

  bar.querySelector('button').onclick = function () {
    Object.keys(ICONS).forEach(function (id) {
      if (!isOn(id)) return;
      var el = id === 'mTide' ? D.getElementById('tdX')
        : (id === 'mPlk' || id === 'mTrue') ? tileOf(id) : D.getElementById(id);
      if (el) el.click();
    });
    setTimeout(sync, 100);
  };

  function apply() {
    Object.keys(ICONS).forEach(function (id) {
      var t = tileOf(id), box = t && t.querySelector('.lt');
      if (!box || box.querySelector('[data-v4]')) return;
      box.innerHTML = '<svg data-v4 viewBox="0 0 48 48" aria-hidden="true">' + ICONS[id] + '</svg>';
      var name = t.querySelector('.ln');
      if (name) t.setAttribute('aria-label', name.textContent);
    });
  }

  function sync() {
    var n = 0;
    Object.keys(ICONS).forEach(function (id) {
      var t = tileOf(id), v = isOn(id);
      if (v) n++;
      if (!t) return;
      t.setAttribute('data-on', v ? '1' : '0');
      t.setAttribute('aria-pressed', v ? 'true' : 'false');
    });
    bar.firstChild.textContent = 'الطبقات النشطة: ' + n;
  }

  apply();
  sync();
  setTimeout(apply, 1500);
  setInterval(sync, 500);
})();
