(function () {
  var N = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  function fix(box) {
    var els = box.children, ref = -1, at = -1, i, j, t;
    if (!els.length || !box.clientWidth) return;
    for (i = 0; i < els.length && ref < 0; i++) {
      t = els[i].textContent;
      for (j = 0; j < 7; j++) {
        if (t.indexOf(N[j]) > -1) { ref = j; at = i; break; }
      }
    }
    if (ref < 0) return;
    for (i = 0; i < els.length; i++) {
      t = els[i].textContent;
      if (!/^\d+$/.test(t)) continue;
      els[i].textContent = N[((ref + i - at) % 7 + 7) % 7] + ' ' + t;
      if (els[i].scrollWidth > els[i].clientWidth + 1) els[i].textContent = t;
    }
  }
  setInterval(function () {
    ['fdays', 'tdays', 'wdays'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) fix(b);
    });
  }, 700);
})();
