/* fsle-style.js : خلفية ملونة بسرعة التيار + أسهم سوداء، تحت خيوط الجبهات */
(function () {
  var pane = map.getPane('flowbg') || map.createPane('flowbg');
  pane.style.zIndex = 250;
  pane.style.pointerEvents = 'none';
  var cv = document.createElement('canvas'), mask = document.createElement('canvas');
  var small = document.createElement('canvas');
  var x = cv.getContext('2d'), mx = mask.getContext('2d'), sx = small.getContext('2d');
  var cur = null, loading = false, ti = 0, stale = true, moving = false;
  cv.style.position = 'absolute';
  pane.appendChild(cv);
  map.on('zoomstart', function () { moving = true; cv.style.visibility = 'hidden'; });
  map.on('moveend zoomend resize', function () { moving = false; stale = true; });

  var STOPS = [[0, 30, 60, 150], [0.1, 30, 130, 210], [0.2, 40, 200, 200], [0.3, 90, 210, 100],
               [0.4, 240, 225, 60], [0.5, 245, 140, 40], [0.65, 215, 40, 50]];

  function color(s) {
    var i = 1;
    while (i < STOPS.length - 1 && s > STOPS[i][0]) i++;
    var a = STOPS[i - 1], b = STOPS[i];
    var t = Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0])));
    return [1, 2, 3].map(function (k) { return Math.round(a[k] + (b[k] - a[k]) * t); });
  }

  function load() {
    loading = true;
    fetch('forecast_latest.json?t=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
      cur = d.layers.cur;
      var best = 1e15;
      cur.times.forEach(function (t, i) {
        var gap = Math.abs(Date.parse(t) - Date.now());
        if (gap < best) { best = gap; ti = i; }
      });
      stale = true;
    }).catch(function () { loading = false; });
  }

  function speed(lat, lon) {
    var a = cur.lats, o = cur.lons;
    var fy = (lat - a[0]) / (a[1] - a[0]), fx = (lon - o[0]) / (o[1] - o[0]);
    var j = Math.floor(fy), i = Math.floor(fx);
    if (j < 0 || i < 0 || j >= a.length - 1 || i >= o.length - 1) return null;
    var ty = fy - j, tx = fx - i, u = 0, v = 0, s = 0;
    [[0, 0, (1 - tx) * (1 - ty)], [0, 1, tx * (1 - ty)], [1, 0, (1 - tx) * ty], [1, 1, tx * ty]].forEach(function (c) {
      var uu = cur.u[ti][j + c[0]][i + c[1]], vv = cur.v[ti][j + c[0]][i + c[1]];
      if (uu === null || vv === null) return;
      u += uu * c[2]; v += vv * c[2]; s += c[2];
    });
    return s > 0.3 ? [u / s, v / s] : null;
  }

  function at(px, py) {
    var ll = map.containerPointToLatLng([px, py]);
    return speed(ll.lat, ll.lng);
  }

  function arrow(px, py, u, v) {
    var sp = Math.sqrt(u * u + v * v);
    if (sp < 0.02) return;
    var len = 9 + Math.min(sp, 0.6) * 22;
    x.save();
    x.translate(px, py);
    x.rotate(Math.atan2(-v, u));
    x.beginPath();
    x.moveTo(-len / 2, 0); x.lineTo(len / 2, 0);
    x.moveTo(len / 2 - 4, -3.5); x.lineTo(len / 2, 0); x.lineTo(len / 2 - 4, 3.5);
    x.stroke();
    x.restore();
  }

  function draw() {
    var s = map.getSize(), W = s.x, H = s.y, step = 6;
    cv.width = mask.width = W; cv.height = mask.height = H;
    L.DomUtil.setPosition(cv, map.containerPointToLayerPoint([0, 0]));

    small.width = Math.ceil(W / step); small.height = Math.ceil(H / step);
    var img = sx.createImageData(small.width, small.height);
    for (var j = 0; j < small.height; j++) {
      for (var i = 0; i < small.width; i++) {
        var w = at(i * step + step / 2, j * step + step / 2);
        if (!w) continue;
        var c = color(Math.sqrt(w[0] * w[0] + w[1] * w[1])), k = (j * small.width + i) * 4;
        img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 170;
      }
    }
    sx.putImageData(img, 0, 0);
    x.imageSmoothingEnabled = true;
    x.drawImage(small, 0, 0, small.width * step, small.height * step);

    x.strokeStyle = 'rgba(0,0,0,0.85)';
    x.lineWidth = 1.3;
    for (var py = 17; py < H; py += 34) {
      for (var px = 17; px < W; px += 34) {
        var a = at(px, py);
        if (a) arrow(px, py, a[0], a[1]);
      }
    }

    if (window.LAND && LAND.ready()) {
      mx.fillStyle = '#fff';
      mx.fillRect(0, 0, W, H);
      LAND.clip(mx, map, W, H);
      x.globalCompositeOperation = 'destination-in';
      x.drawImage(mask, 0, 0);
      x.globalCompositeOperation = 'source-over';
      stale = false;
    }
  }

  setInterval(function () {
    var b = document.getElementById('mFsl');
    if (!b || b.className !== 'on') { cv.style.visibility = 'hidden'; return; }
    if (!cur) { if (!loading) load(); return; }
    if (moving) return;
    cv.style.visibility = 'visible';
    if (stale) draw();
  }, 400);
})();
