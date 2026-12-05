import os
import datetime
import numpy as np
import copernicusmarine as cm

lines = []


def log(*a):
    s = ' '.join(str(x) for x in a)
    print(s, flush=True)
    lines.append(s)


U = os.environ.get('COPERNICUS_USERNAME')
P = os.environ.get('COPERNICUS_PASSWORD')
PRODUCT = 'MEDSEA_ANALYSISFORECAST_BGC_006_014'

log('today UTC:', datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M'))
log('== datasets of', PRODUCT)
try:
    cat = cm.describe(contains=[PRODUCT], disable_progress_bar=True)
    for p in cat.products:
        for d in p.datasets:
            log('  ', d.dataset_id)
except Exception as e:
    log('describe failed:', repr(e)[:300])

CANDS = [
    'cmems_mod_med_bgc-bio_anfc_4.2km_P1D-m',
    'cmems_mod_med_bgc-pft_anfc_4.2km_P1D-m',
]
for ds_id in CANDS:
    log('')
    log('== test', ds_id)
    try:
        ds = cm.open_dataset(
            dataset_id=ds_id, username=U, password=P,
            minimum_longitude=-2.4, maximum_longitude=8.8,
            minimum_latitude=34.9, maximum_latitude=37.6)
        log('variables:', list(ds.data_vars))
        t = ds['time'].values
        log('time first/last:', str(t[0])[:16], '/', str(t[-1])[:16], 'count', len(t))
        if 'chl' in ds:
            v = ds['chl']
            if 'depth' in v.dims:
                v = v.isel(depth=0)
            for i in range(max(0, len(t) - 14), len(t)):
                a = v.isel(time=i).values
                log(str(t[i])[:10], 'mean chl', round(float(np.nanmean(a)), 3))
        else:
            log('no chl variable here')
    except Exception as e:
        log('FAILED:', repr(e)[:400])

open('docs/model_report.txt', 'w').write('\n'.join(lines))
