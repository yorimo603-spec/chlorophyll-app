/* land.js - قص الألوان عند خط الساحل الحقيقي (Natural Earth 10m)
   LAND.load(cb) ثم LAND.clip(ctx, map, W, H) و LAND.isLand(x, y) */
(function () {
  'use strict';
  var URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-10m.json';
  var BOX = [-9, 27, 38, 48]; // منطقة المتوسط: lon min, lat min, lon max, lat max
  var rings = null, state = 0, waiting = [], path = null;
  var hit = document.createElement('canvas').getContext('2d');

  function mx(lon) { return (lon + 180) / 360; }
  function my(lat) {
    var s = Math.sin(lat * Math.PI / 180);
    s = Math.max(-0.9999, Math.min(0.9999, s));
    return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  }

  function decode(topo) {
    var sc = topo.transform.scale, tr = topo.transform.translate;
    var ax = [], ay = [], a, i, n, x, y, arc, xs, ys;
    for (a = 0; a < topo.arcs.length; a++) {
      arc = topo.arcs[a]; n = arc.length;
      xs = new Float64Array(n); ys = new Float64Array(n); x = 0; y = 0;
      for (i = 0; i < n; i++) {
        x += arc[i][0]; y += arc[i][1];
        xs[i] = mx(x * sc[0] + tr[0]);
        ys[i] = my(y * sc[1] + tr[1]);
      }
      ax.push(xs); ay.push(ys);
    }
    var bx0 = mx(BOX[0]), bx1 = mx(BOX[2]), by0 = my(BOX[3]), by1 = my(BOX[1]);
    var out = [];

    function ring(idx) {
      var total = 0, i, k, t, p = 0, j, rev, id, sx, sy, m;
      for (i = 0; i < idx.length; i++) {
        k = idx[i];
        total += ax[k < 0 ? ~k : k].length - (i ? 1 : 0);
      }
      var rx = new Float64Array(total), ry = new Float64Array(total);
      var x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (i = 0; i < idx.length; i++) {
        k = idx[i]; rev = k < 0; id = rev ? ~k : k;
        sx = ax[id]; sy = ay[id]; m = sx.length;
        for (t = (i ? 1 : 0); t < m; t++) {
          j = rev ? m - 1 - t : t;
          rx[p] = sx[j]; ry[p] = sy[j];
          if (sx[j] < x0) x0 = sx[j];
          if (sx[j] > x1) x1 = sx[j];
          if (sy[j] < y0) y0 = sy[j];
          if (sy[j] > y1) y1 = sy[j];
          p++;
        }
      }
      if (x1 < bx0 || x0 > bx1 || y1 < by0 || y0 > by1) return;
      out.push({ x: rx, y: ry, x0: x0, x1: x1, y0: y0, y1: y1 });
    }
    function poly(p) { for (var r = 0; r < p.length; r++) ring(p[r]); }
    function geom(g) {
      var k;
      if (g.type === 'Polygon') poly(g.arcs);
      else if (g.type === 'MultiPolygon') { for (k = 0; k < g.arcs.length; k++) poly(g.arcs[k]); }
      else if (g.type === 'GeometryCollection') { for (k = 0; k < g.geometries.length; k++) geom(g.geometries[k]); }
    }
    var names = Object.keys(topo.objects);
    geom(topo.objects.land || topo.objects[names[0]]);
    return out;
  }

  // رمز موضع النقطة بالنسبة للشاشة: أي جهات تقع خارجها
  function code(x, y, W, H, M) {
    return (x < -M ? 1 : 0) | (x > W + M ? 2 : 0) | (y < -M ? 4 : 0) | (y > H + M ? 8 : 0);
  }

  function build(map, W, H) {
    var s = 256 * Math.pow(2, map.getZoom());
    var tl = map.containerPointToLatLng([0, 0]);
    var ox = mx(tl.lng) * s, oy = my(tl.lat) * s;
    var M = 60, P = new Path2D();
    for (var r = 0; r < rings.length; r++) {
      var R = rings[r];
      if (R.x1 * s - ox < -M || R.x0 * s - ox > W + M ||
          R.y1 * s - oy < -M || R.y0 * s - oy > H + M) continue;
      var xs = R.x, ys = R.y, n = xs.length;
      var x = xs[0] * s - ox, y = ys[0] * s - oy;
      var mask = code(x, y, W, H, M);
      var px = x, py = y, lx = x, ly = y, skipped = false;
      P.moveTo(x, y);
      for (var i = 1; i < n; i++) {
        x = xs[i] * s - ox; y = ys[i] * s - oy;
        var c = code(x, y, W, H, M);
        var m = mask & c;
        if (m) {
          // نقطة خارج الشاشة من نفس الجهة: نؤجلها
          mask = m; skipped = true;
        } else {
          if (skipped) { P.lineTo(px, py); lx = px; ly = py; skipped = false; }
          if (Math.abs(x - lx) >= 0.6 || Math.abs(y - ly) >= 0.6) {
            P.lineTo(x, y); lx = x; ly = y;
          }
          mask = c;
        }
        px = x; py = y;
      }
      if (skipped) P.lineTo(px, py);
      P.closePath();
    }
    return P;
  }

  function load(cb) {
    if (rings) { if (cb) cb(); return; }
    if (cb) waiting.push(cb);
    if (state) return;
    state = 1;
    fetch(URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (t) {
        rings = decode(t);
        state = 2;
        var w = waiting; waiting = [];
        for (var i = 0; i < w.length; i++) w[i]();
      })
      .catch(function () { state = 0; });
  }

  function clip(ctx, map, W, H) {
    if (!rings) return;
    path = build(map, W, H);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fill(path, 'evenodd');
    ctx.restore();
  }

  function isLand(x, y) {
    return !!(path && hit.isPointInPath(path, x, y, 'evenodd'));
  }

  window.LAND = { load: load, clip: clip, isLand: isLand, ready: function () { return !!rings; } };
})();
