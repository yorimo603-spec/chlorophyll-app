/* forecast-fix.js
   يشغّل forecast.js بعد تغيير شكل الرسم فقط:
   التيارات = ذيول قصيرة رفيعة الطرف ، الأمواج = أسهم ثابتة منتظمة.
   ملف forecast.js الأصلي يبقى كما هو. */
(function () {
  function newDraw() {
    var ctx = this.ctx, v = VIEW;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, v.W, v.H);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // ===== الأمواج: أسهم =====
    if (this.kind === 'wav') {
      var GAP = 44;   // المسافة بين الأسهم
      var LEN = 20;   // طول السهم
      var p = new Path2D(), o = this.o;
      for (var y = GAP / 2; y < v.H; y += GAP) {
        for (var x = GAP / 2; x < v.W; x += GAP) {
          if (!isSea(x, y) || !this.vel(x, y, o)) continue;
          var s = Math.sqrt(o.vx * o.vx + o.vy * o.vy);
          if (!(s > 0)) continue;
          var dx = o.vx / s, dy = o.vy / s;
          var hx = x + dx * LEN / 2, hy = y + dy * LEN / 2;
          p.moveTo(x - dx * LEN / 2, y - dy * LEN / 2);
          p.lineTo(hx, hy);
          p.moveTo(hx - dx * 7 - dy * 5, hy - dy * 7 + dx * 5);
          p.lineTo(hx, hy);
          p.lineTo(hx - dx * 7 + dy * 5, hy - dy * 7 - dx * 5);
        }
      }
      ctx.strokeStyle = 'rgba(0,0,0,.35)';
      ctx.lineWidth = 3.6;
      ctx.stroke(p);
      ctx.strokeStyle = 'rgba(255,255,255,.95)';
      ctx.lineWidth = 1.8;
      ctx.stroke(p);
      return;
    }

    // ===== التيارات: ذيول قصيرة =====
    var TRAIL = 22;   // طول الذيل (أصغر = أقصر)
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

  // قراءة forecast.js ثم استبدال دالة الرسم وتشغيله
  var req = new XMLHttpRequest();
  req.open('GET', 'forecast.js?t=' + Date.now(), false);
  req.send();
  var src = req.responseText;
  var a = src.indexOf('Flow.prototype.draw = function');
  var z = src.indexOf('Flow.prototype.frame = function');
  if (a > 0 && z > a) {
    src = src.slice(0, a) + 'Flow.prototype.draw = ' + newDraw.toString() + ';\n  ' + src.slice(z);
  }
  var el = document.createElement('script');
  el.text = src;
  document.head.appendChild(el);
})();
