import os
import signal
import datetime
import numpy as np
import copernicusmarine as cm

REPORT = 'docs/model_report.txt'
open(REPORT, 'w').write('')


def log(*a):
    s = ' '.join(str(x) for x in a)
    print(s, flush=True)
    with open(REPORT, 'a') as f:
        f.write(s + '\n')


class TO(Exception):
    pass


def _h(signum, frame):
    raise TO('timeout')


signal.signal(signal.SIGALRM, _h)

U = os.environ.get('COPERNICUS_USERNAME')
P = os.environ.get('COPERNICUS_PASSWORD')
now = datetime.datetime.utcnow()
log('today UTC:', now.strftime('%Y-%m-%d %H:%M'))

CANDS = [
    'cmems_mod_med_bgc-bio_anfc_4.2km_P1D-m',
    'cmems_mod_med_bgc-pft_anfc_4.2km_P1D-m',
]
for ds_id in CANDS:
    log('')
    log('== test', ds_id)
    signal.alarm(240)
    try:
        ds = cm.open_dataset(
            dataset_id=ds_id, username=U, password=P,
            minimum_longitude=-2.4, maximum_longitude=8.8,
            minimum_latitude=34.9, maximum_latitude=37.6,
            minimum_depth=0, maximum_depth=2)
        log('variables:', list(ds.data_vars))
        t = ds['time'].values
        log('time first/last:', str(t[0])[:16], '/', str(t[-1])[:16], 'count', len(t))
        if 'chl' in ds:
            v = ds['chl']
            if 'depth' in v.dims:
                v = v.isel(depth=0)
            today = np.datetime64(now.strftime('%Y-%m-%d'))
            idx = int(np.argmin(np.abs(t.astype('datetime64[D]') - today)))
            picks = sorted(set([max(0, idx - 2), idx, min(len(t) - 1, idx + 3), len(t) - 1]))
            for i in picks:
                a = v.isel(time=i).values
                log(str(t[i])[:10], 'mean chl', round(float(np.nanmean(a)), 3))
        else:
            log('no chl variable here')
    except Exception as e:
        log('FAILED:', repr(e)[:400])
    signal.alarm(0)

log('')
log('== datasets of product')
signal.alarm(150)
try:
    cat = cm.describe(contains=['MEDSEA_ANALYSISFORECAST_BGC_006_014'], disable_progress_bar=True)
    for p in cat.products:
        for d in p.datasets:
            log('  ', d.dataset_id)
except Exception as e:
    log('describe failed:', repr(e)[:300])
signal.alarm(0)
log('DONE')
