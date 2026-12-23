/* forecast-fix.js (v8)
   يشغّل forecast.js بعد تعديله: ذيول قصيرة، أمواج متحركة،
   أزرار تيارات العمق (30 / 50 / 100 م)، وألوان أقوى عند التقريب. */
(function () {
  function newDraw() {
    var ctx = this.ctx, v = VIEW;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, v.W, v.H);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // ===== الأمواج =====
    if (this.kind === 'wav') {
      var SIZE = 5;
      var w = [new Path2D(), new Path2D(), new Path2D()];
      var o = this.o;
      for (var j = 0; j < this.n; j += 2) {
        if (this.cnt[j] < 1) continue;
        var x = this.px[j], y = this.py[j];
        if (!this.vel(x, y, o)) continue;
        var s = Math.sqrt(o.vx * o.vx + o.vy * o.vy);
        if (!(s > 0)) continue;
        var dx = o.vx / s, dy = o.vy / s;
        var life = Math.min(this.age[j], this.max[j] - this.age[j]);
        var k = life < 10 ? 0 : (life < 22 ? 1 : 2);
        w[k].moveTo(x - dy * SIZE - dx * 2, y + dx * SIZE - dy * 2);
        w[k].quadraticCurveTo(x + dx * 2.5, y + dy * 2.5, x + dy * SIZE - dx * 2, y - dx * SIZE - dy * 2);
      }
      var AL = [0.25, 0.55, 0.9];
      ctx.lineWidth = 1.5;
      for (var r = 0; r < 3; r++) {
        ctx.strokeStyle = 'rgba(255,255,255,' + AL[r] + ')';
        ctx.stroke(w[r]);
      }
      return;
    }

    // ===== التيارات =====
    var TRAIL = 22;
    var paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (var i = 0; i < this.n; i++) {
      var m = Math.min(this.cnt[i], TRAIL, Math.floor(this.max[i] - this.age[i]));
      if (m < 2) continue;
      var base = i * TL, hd = this.hd[i];
      var ax = this.tx[base + hd], ay = this.ty[base + hd];
      var b = 0;
      while (b < m - 1) {
        var nb = Math.min(b + STRIDE, m - 1);
        var idx = (hd - nb + TL * 2) % TL;
        var bx = this.tx[base + idx], by = this.ty[base + idx];
        var bk = Math.min(3, (b * 4 / (m - 1)) | 0);
        paths[bk].moveTo(ax, ay);
        paths[bk].lineTo(bx, by);
        ax = bx;
        ay = by;
        b = nb;
      }
    }
    var TAPER = [1.15, 0.95, 0.75, 0.5];
    for (var q = 0; q < 4; q++) {
      ctx.lineWidth = this.lw * TAPER[q];
      ctx.strokeStyle = 'rgba(' + LINE_RGB + ',' + ALPHAS[q] + ')';
      ctx.stroke(paths[q]);
    }
  }

  // ===== أزرار العمق (تُضاف داخل forecast.js) =====
  function depthSetup() {
    var surf = cur, cache = {}, wanted = 0, depthBar = null;

    function useCur(g) {
      cur = g;
      curOff = off(g);
      curFlow.g = g;
      curFlow.off = curOff;
      if (curFlow.on) curFlow.reset();
      ui.read.innerHTML = '';
    }
    function mark(d) {
      var list = depthBar.children;
      for (var i = 0; i < list.length; i++) {
        var on = Number(list[i].getAttribute('data-d')) === d;
        list[i].style.background = on ? '#d4980a' : 'rgba(11,24,41,.92)';
      }
    }
    function pick(d) {
      wanted = d;
      mark(d);
      if (d === 0) { useCur(surf); return; }
      if (cache[d]) { useCur(cache[d]); return; }
      ui.read.innerHTML = 'جاري التحميل...';
      fetch('forecast_deep_' + d + '.json?v=' + Date.now())
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (j) {
          var g = buildCur(j.layers.cur);
          g.u = smoothArr(g, smoothArr(g, g.u));
          g.v = smoothArr(g, smoothArr(g, g.v));
          cache[d] = g;
          if (wanted === d) useCur(g);
        })
        .catch(function () {
          if (wanted === d) ui.read.innerHTML = 'تعذّر تحميل عمق ' + d + ' م';
        });
    }

    if (surf) {
      depthBar = document.createElement('div');
      depthBar.style.cssText = 'display:none;position:absolute;left:10px;bottom:100%;margin-bottom:46px;gap:6px;direction:rtl;pointer-events:auto';
      [0, 30, 50, 100].forEach(function (d) {
        var b = document.createElement('button');
        b.textContent = d === 0 ? 'السطح' : d + ' م';
        b.setAttribute('data-d', d);
        b.style.cssText = 'min-width:52px;height:34px;padding:0 10px;border:1px solid rgba(255,255,255,.2);border-radius:10px;color:#fff;font-size:13px';
        b.onclick = function () { pick(d); };
        depthBar.appendChild(b);
      });
      ui.body.appendChild(depthBar);
      mark(0);
      var css = document.createElement('style');
      css.textContent = '#fpanel #fread{margin-bottom:90px}';
      document.head.appendChild(css);
    }
  }

  var req = new XMLHttpRequest();
  req.open('GET', 'forecast.js?t=' + Date.now(), false);
  req.send();
  var src = req.responseText;

  var a = src.indexOf('Flow.prototype.draw = function');
  var z = src.indexOf('Flow.prototype.frame = function');
  if (a > 0 && z > a) {
    src = src.slice(0, a) + 'Flow.prototype.draw = ' + newDraw.toString() + ';\n  ' + src.slice(z);
  }

  var COLORS = "var WAV_STOPS = [[0, '#3b62b0'], [1, '#3b7fc4'], [2, '#2fa6b0'], [3, '#3db35a'], [4, '#d6d84a'], [5, '#f0a03a'], [5.25, '#e0402a'], [6, '#b01e2e'], [7, '#6e0a1a']];";
  src = src.replace(/var WAV_STOPS = .*;/, COLORS);

  var WAVE_SPEED = 0.45;
  src = src.replace('this.step(k);', "this.step(this.kind === 'wav' ? k * " + WAVE_SPEED + " : k);");

  var code = depthSetup.toString();
  code = code.slice(code.indexOf('{') + 1, code.lastIndexOf('}'));
  src = src.replace('function refresh() {', function () {
    return code + '\n    function refresh() {';
  });
  src = src.replace('st.layer = w;', "st.layer = w; if (depthBar) depthBar.style.display = w === 'cur' ? 'flex' : 'none';");

  // ألوان التيارات أقوى عند التقريب (0 = أقوى ، 0.72 = الأصلي)
  src = src.replace('1 - 0.72 * this.zoomFade()', '1 - 0.15 * this.zoomFade()');

  var el = document.createElement('script');
  el.text = src;
  document.head.appendChild(el);
})();
