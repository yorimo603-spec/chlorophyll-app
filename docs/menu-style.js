/* menu-style.js (v2): صور مصغرة لكل طبقة */
(function () {
  'use strict';
  var COAST = [[0,128],[30,118],[55,123],[80,106],[115,112],[135,96],[160,104],[190,88],[215,98],[240,90]];

  function line(c) {
    c.beginPath();
    COAST.forEach(function (p, i) { c[i ? 'lineTo' : 'moveTo'](p[0], p[1]); });
  }
  function sea(c, colors) {
    var g = c.createLinearGradient(0, 0, 0, 130);
    colors.forEach(function (k, i) { g.addColorStop(i / (colors.length - 1), k); });
    c.fillStyle = g;
    c.fillRect(0, 0, 240, 180);
  }
  function bands(c, colors) {
    c.lineJoin = c.lineCap = 'round';
    colors.forEach(function (k, i) {
      c.strokeStyle = k;
      c.lineWidth = 90 - i * 22;
      line(c);
      c.stroke();
    });
  }
  function land(c) {
    line(c);
    c.lineTo(240, 180);
    c.lineTo(0, 180);
    c.closePath();
    var g = c.createLinearGradient(0, 95, 0, 180);
    g.addColorStop(0, '#3f5d34');
    g.addColorStop(0.5, '#8a7f4e');
    g.addColorStop(1, '#d9b982');
    c.fillStyle = g;
    c.fill();
    line(c);
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.stroke();
  }
  function strokes(c, n, len, slope, bend) {
    c.lineCap = 'round';
    for (var i = 0; i < n; i++) {
      var x = (i * 67) % 250 - 10, y = (i * 37) % 120 + 4;
      c.strokeStyle = 'rgba(255,255,255,' + (0.35 + (i % 4) * 0.18) + ')';
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + len / 2, y - bend, x + len, y + slope);
      c.stroke();
    }
  }

  var DRAW = {
    mChl: function (c) {
      sea(c, ['#2a0a7a', '#1634c4']);
      bands(c, ['#0a6fe0', '#00d0e0', '#3ccf4e', '#ffd500']);
    },
    mCur: function (c) {
      sea(c, ['#0b1f6b', '#1668c9', '#19b6c9']);
      strokes(c, 34, 34, 8, 14);
    },
    mWav: function (c) {
      sea(c, ['#172a80', '#1f6fe0', '#35c3e8']);
      for (var i = 0; i < 24; i++) strokesArc(c, (i % 5) * 52 + (Math.floor(i / 5) % 2) * 24 + 8, Math.floor(i / 5) * 26 + 18);
    },
    mTemp: function (c) {
      sea(c, ['#1746c8', '#14b8c4', '#8fd13f', '#ffc21a', '#e8431f']);
    },
    mWind: function (c) {
      sea(c, ['#2b4a78', '#108a84', '#4cc46a']);
      strokes(c, 40, 24, -12, 2);
    },
    mPlk: function (c) {
      sea(c, ['#2a0f5e', '#43208c']);
      bands(c, ['#3d3f9e', '#1f7f9c', '#22b594', '#d7de4a']);
    }
  };
  function strokesArc(c, x, y) {
    c.strokeStyle = 'rgba(255,255,255,.85)';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(x, y, 11, Math.PI * 1.2, Math.PI * 1.8);
    c.stroke();
  }

  var TRUE_IMG = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/8/99/130';

  function apply() {
    Object.keys(DRAW).concat('mTrue').forEach(function (id) {
      var box = document.querySelector('#lpan [data-b="' + id + '"] .lt');
      if (!box || box.getAttribute('data-thumb')) return;
      var url = TRUE_IMG;
      if (DRAW[id]) {
        var cv = document.createElement('canvas');
        cv.width = 240;
        cv.height = 180;
        var c = cv.getContext('2d');
        DRAW[id](c);
        land(c);
        url = cv.toDataURL();
      }
      box.setAttribute('data-thumb', '1');
      box.innerHTML = '';
      box.style.setProperty('background', 'url("' + url + '") center/cover', 'important');
    });
  }
  apply();
  setTimeout(apply, 1500);
})();
