/* fsle-flow.js : تيار السطح المتحرك فوق طبقة الجبهات */
(function () {
  var cv = document.createElement('canvas'), mask = document.createElement('canvas');
  var x = cv.getContext('2d'), mx = mask.getContext('2d');
  var cur = null, loading = false, ti = 0, parts = [], W = 0, H = 0, moving = false, stale = true;
  cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:460';
  map.getContainer().appendChild(cv);
  map.on('movestart zoomstart', function () { moving = true; x.clearRect(0, 0, W, H); });
  map.on('moveend zoomend resize', function () { moving = false; stale = true; });

  function load() {
    loading = true;
    fetch('forecast_latest.json?t=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
      cur = d.layers.cur;
      var best = 1e15;
      cur.times.forEach(function (t, i) {
        var gap = Math.abs(Date.parse(t) - Date.now());
        if (gap < best) { best = gap; ti = i; }
      });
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

  function spawn() { return { x: Math.random() * W, y: Math.random() * H, age: Math.random() * 60 | 0 }; }

  function reset() {
    var s = map.getSize();
    W = s.x; H = s.y;
    cv.width = mask.width = W; cv.height = mask.height = H;
    mx.fillStyle = '#fff';
    mx.fillRect(0, 0, W, H);
    if (window.LAND && LAND.ready()) { LAND.clip(mx, map, W, H); stale = false; }
    parts = [];
    for (var n = Math.min(900, W * H / 450); n > 0; n--) parts.push(spawn());
  }

  setInterval(function () {
    var b = document.getElementById('mFsl');
    if (!b || b.className !== 'on') { cv.style.display = 'none'; return; }
    cv.style.display = 'block';
    if (!cur) { if (!loading) load(); return; }
    if (moving) return;
    if (stale) reset();
    x.globalCompositeOperation = 'destination-in';
    x.fillStyle = 'rgba(0,0,0,0.88)';
    x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'source-over';
    x.strokeStyle = 'rgba(255,255,255,0.85)';
    x.fillStyle = '#fff';
    x.lineWidth = 1.3;
    parts.forEach(function (p, n) {
      var ll = map.containerPointToLatLng([p.x, p.y]), s = speed(ll.lat, ll.lng);
      if (!s || ++p.age > 70) { parts[n] = spawn(); parts[n].age = 0; return; }
      var nx = p.x + s[0] * 6, ny = p.y - s[1] * 6;
      x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(nx, ny); x.stroke();
      x.fillRect(nx - 1, ny - 1, 2, 2);
      p.x = nx; p.y = ny;
    });
    x.globalCompositeOperation = 'destination-in';
    x.drawImage(mask, 0, 0);
    x.globalCompositeOperation = 'source-over';
  }, 40);
})();
