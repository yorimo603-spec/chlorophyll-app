(function () {
  if (!window.map || !window.layersCtl) return;

  map.createPane('nasa');
  map.getPane('nasa').style.zIndex = 410;
  map.getPane('nasa').style.pointerEvents = 'none';

  function mk(layerId, level, label, daysAgo) {
    var d = new Date();
    d.setUTCDate(d.getUTCDate() - daysAgo);
    var date = d.toISOString().substr(0, 10);
    var l = L.tileLayer(
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/' + layerId +
      '/default/' + date + '/GoogleMapsCompatible_Level' + level + '/{z}/{y}/{x}.png',
      {
        pane: 'nasa',
        maxNativeZoom: level,
        maxZoom: 19,
        opacity: 0.9,
        attribution: 'NASA GIBS ' + label + ' ' + date
      }
    );
    layersCtl.addOverlay(l, '🛰️ ' + label + (daysAgo ? ' أمس (' : ' اليوم (') + date + ')');
  }

  mk('VIIRS_SNPP_L2_Chlorophyll_A', 6, 'VIIRS', 0);
  mk('VIIRS_SNPP_L2_Chlorophyll_A', 6, 'VIIRS', 1);
  mk('MODIS_Aqua_L2_Chlorophyll_A', 7, 'MODIS', 0);
  mk('MODIS_Aqua_L2_Chlorophyll_A', 7, 'MODIS', 1);
})();
