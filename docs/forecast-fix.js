/* forecast-fix.js
   يشغّل forecast.js بعد تغيير شكل الرسم فقط:
   التيارات = ذيول قصيرة رفيعة الطرف ، الأمواج = موجات متحركة بألوان متدرجة.
   ملف forecast.js الأصلي يبقى كما هو. */
(function () {
  function newDraw() {
    var ctx = this.ctx, v = VIEW;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, v.W, v.H);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // ===== الأمواج: قمم موج متحركة =====
    if (this.kind === 'wav') {
      var SIZE = 5;     // نصف عرض الموجة (أكبر = موجة أعرض)
      var w = [new Path2D(), new Path2D(), new Path2D()];
      var o = this.o;
      for (var j = 0; j < this.n; j += 2) {
        if (this.cnt[j] < 1) continue;
        var x = this.px[j], y = this.py[j];
        if (!this.vel(x, y, o)) continue;
        var s = Math.sqrt(o.vx * o.vx + o.vy * o.vy);
        if (!(s > 0)) continue;
        var dx = o.vx / s, dy = o.vy / s;
        // ظهور واختفاء تدريجي
        var life = Math.min(this.age[j], this.max[j] - this.age[j]);
        var k = life < 10 ? 0 : (life < 22 ? 1 : 2);
        // قوس عمودي على اتجاه الموج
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
  // ألوان الأمواج المتدرجة
  var COLORS = "var WAV_STOPS = [[0, '#3b62b0'], [1, '#3b7fc4'], [2, '#2fa6b0'], [3, '#3db35a'], [4, '#d6d84a'], [5, '#f0a03a'], [5.25, '#e0402a'], [6, '#b01e2e'], [7, '#6e0a1a']];";
  src = src.replace(/var WAV_STOPS = .*;/, COLORS);
  // سرعة حركة الأمواج: 1 = السرعة القديمة ، أصغر = أبطأ
  var WAVE_SPEED = 0.45;
  src = src.replace('this.step(k);', "this.step(this.kind === 'wav' ? k * " + WAVE_SPEED + " : k);");

  var el = document.createElement('script');
  el.text = src;
  document.head.appendChild(el);
})();
