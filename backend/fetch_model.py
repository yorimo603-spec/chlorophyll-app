import os
import json
import datetime
import numpy as np
import copernicusmarine as cm

DS = 'cmems_mod_med_bgc-pft_anfc_4.2km_P1D-m'
DAYS = 7
STEP = 2

U = os.environ.get('COPERNICUS_USERNAME')
P = os.environ.get('COPERNICUS_PASSWORD')

today = datetime.datetime.utcnow().date()
d0 = np.datetime64(today.isoformat())
dend = d0 + np.timedelta64(DAYS - 1, 'D')

ds = cm.open_dataset(
    dataset_id=DS, username=U, password=P,
    minimum_longitude=-5.5, maximum_longitude=36.3,
    minimum_latitude=30.2, maximum_latitude=46.0,
    minimum_depth=0, maximum_depth=2)
v = ds['chl']
if 'depth' in v.dims:
    v = v.isel(depth=0)

t = v['time'].values.astype('datetime64[D]')
idx = [i for i in range(len(t)) if d0 <= t[i] <= dend]
dates = [str(t[i]) for i in idx]
print('days found:', dates, flush=True)
if not idx:
    raise SystemExit('no days found')

latn = [d for d in v.dims if d.startswith('lat')][0]
lonn = [d for d in v.dims if d.startswith('lon')][0]
v = v.isel(time=idx).transpose('time', latn, lonn)
v = v.coarsen({latn: STEP, lonn: STEP}, boundary='trim').mean(skipna=True)
v = v.load()

lats = [round(float(x), 4) for x in v[latn].values]
lons = [round(float(x), 4) for x in v[lonn].values]

for k in range(len(dates)):
    arr = v.isel(time=k).values
    rows = [[None if np.isnan(x) else round(float(x), 3) for x in row] for row in arr]
    out = {'date': dates[k], 'model': True, 'lats': lats, 'lons': lons, 'values': rows}
    with open('docs/model_%d.json' % k, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print('wrote model_%d.json' % k, dates[k], flush=True)

idxf = {'updated': datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M'), 'dates': dates}
with open('docs/model_index.json', 'w') as f:
    json.dump(idxf, f)
print('DONE', flush=True)
