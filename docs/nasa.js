(function () {
  if (!window.map || !window.layersCtl) return;

  map.createPane('nasa');
  map.getPane('nasa').style.zIndex = 410;
  map.getPane('nasa').style.pointerEvents = 'none';

  function mk(layerId, level, label, daysAgo, z) {
    var d = new Date();
    d.setUTCDate(d.getUTCDate() - daysAgo);
    var date = d.toISOString().substr(0, 10);
    return L.tileLayer(
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/' + layerId +
      '/default/' + date + '/GoogleMapsCompatible_Level' + level + '/{z}/{y}/{x}.png',
      {
        pane: 'nasa',
        zIndex: z,
        maxNativeZoom: level,
        maxZoom: 19,
        opacity: 0.9,
        attribution: 'NASA GIBS ' + label + ' ' + date
      }
    );
  }

  var group = L.layerGroup([
    mk('MODIS_Aqua_L2_Chlorophyll_A', 7, 'MODIS', 1, 1),
    mk('VIIRS_SNPP_L2_Chlorophyll_A', 6, 'VIIRS', 1, 2),
    mk('MODIS_Aqua_L2_Chlorophyll_A', 7, 'MODIS', 0, 3),
    mk('VIIRS_SNPP_L2_Chlorophyll_A', 6, 'VIIRS', 0, 4)
  ]);

  layersCtl.addOverlay(group, '🛰️ NASA (VIIRS + MODIS، اليوم وأمس)');
})();
