(function () {
  if (!window.map || !window.layersCtl) return;

  map.createPane('nasa');
  map.getPane('nasa').style.zIndex = 410;
  map.getPane('nasa').style.pointerEvents = 'none';

  function mk(daysAgo) {
    var d = new Date();
    d.setUTCDate(d.getUTCDate() - daysAgo);
    var date = d.toISOString().substr(0, 10);
    return {
      date: date,
      layer: L.tileLayer(
        'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_L2_Chlorophyll_A/default/' +
        date + '/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png',
        {
          pane: 'nasa',
          maxNativeZoom: 7,
          maxZoom: 19,
          opacity: 0.9,
          attribution: 'NASA GIBS VIIRS ' + date
        }
      )
    };
  }

  var t0 = mk(0), t1 = mk(1);
  layersCtl.addOverlay(t0.layer, '🛰️ NASA اليوم (' + t0.date + ')');
  layersCtl.addOverlay(t1.layer, '🛰️ NASA أمس (' + t1.date + ')');
})();
