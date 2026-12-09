# REAL chlorophyll measurements (Copernicus L3, NOT gap-filled) for the whole Mediterranean.
# Each output day merges the last DAYS days: each pixel keeps its NEWEST valid measurement + its age in days.
# Writes (day 0 = newest, same names as before so the site keeps working):
#   docs/chl_latest.json , docs/chl_dz.json         : newest day (Mediterranean 4x4 blocks / Algeria full 1 km)
#   docs/chl_latest_1.json , docs/chl_dz_1.json     : 1 day before
#   docs/chl_latest_2.json , docs/chl_dz_2.json     : 2 days before
#   docs/chl_latest_3.json , docs/chl_dz_3.json     : 3 days before
# (previous days are lighter: Mediterranean 8x8 blocks, Algeria at half resolution)
import os
import json
import datetime
import warnings
import numpy as np
import copernicusmarine
import xarray as xr

warnings.filterwarnings("ignore")

DATASET_ID = "cmems_obs-oc_med_bgc-plankton_nrt_l3-multi-1km_P1D"
LON_MIN, LON_MAX = -5.5, 36.0
LAT_MIN, LAT_MAX = 30.5, 45.5
DZ_LON_MIN, DZ_LON_MAX = -2.4, 8.8
DZ_LAT_MIN, DZ_LAT_MAX = 34.9, 37.6
DAYS = 5      # how many days are merged for each output day
PREV = 3      # how many previous days to also save
BLOCK = 4     # newest day, whole Mediterranean: blocks of 4x4
BLOCK_PREV = 8  # previous days, whole Mediterranean: blocks of 8x8 (lighter)
DZ_COARSEN_PREV = 2  # previous days, Algeria: half resolution (lighter)
OUT_DIR = "data_raw"
OUT_FILE = "chl_l3.nc"

username = os.environ["COPERNICUS_USERNAME"]
password = os.environ["COPERNICUS_PASSWORD"]

today = datetime.date.today()
done = False
for lag in [0, 1, 3]:
    end = today - datetime.timedelta(days=lag)
    start = end - datetime.timedelta(days=DAYS + PREV + 3)
    try:
        copernicusmarine.subset(
            dataset_id=DATASET_ID,
            variables=["CHL"],
            minimum_longitude=LON_MIN, maximum_longitude=LON_MAX,
            minimum_latitude=LAT_MIN, maximum_latitude=LAT_MAX,
            start_datetime=f"{start}T00:00:00",
            end_datetime=f"{end}T23:59:59",
            output_directory=OUT_DIR,
            output_filename=OUT_FILE,
            username=username,
            password=password,
            overwrite=True,
        )
        done = True
        break
    except Exception as e:
        print(f"Try with lag={lag} failed: {e}")

if not done:
    raise SystemExit("Download failed for all tries")

ds = xr.open_dataset(os.path.join(OUT_DIR, OUT_FILE))
chl = ds["CHL"]
tdim, ydim, xdim = chl.dims
times = ds[tdim].values
n_total = len(times)
print("Days available:", [str(t)[:10] for t in times])

os.makedirs("docs", exist_ok=True)


def merge(end_idx):
    """Merge the DAYS days ending at index end_idx: newest valid value wins."""
    start_idx = max(0, end_idx - DAYS + 1)
    arr = chl.isel({tdim: slice(start_idx, end_idx + 1)}).values.astype("float32")
    m = arr.shape[0]
    arr = np.where(np.isfinite(arr) & (arr > 0), arr, np.nan)
    merged = np.full(arr.shape[1:], np.nan, dtype="float32")
    age = np.full(arr.shape[1:], np.nan, dtype="float32")
    for k in range(m):  # oldest -> newest: the newest valid value overwrites
        ok = np.isfinite(arr[k])
        merged[ok] = arr[k][ok]
        age[ok] = float(m - 1 - k)
    return merged, age, m


def to_json(v, a, path, date, days):
    lats = [round(float(x), 4) for x in v[ydim].values]
    lons = [round(float(x), 4) for x in v[xdim].values]
    values = [[None if np.isnan(x) else round(float(x), 3) for x in row] for row in v.values]
    ages = [[None if np.isnan(x) else int(x) for x in row] for row in a.values]
    with open(path, "w") as f:
        json.dump({"date": date, "days": days, "lats": lats, "lons": lons,
                   "values": values, "age": ages}, f, separators=(",", ":"))
    print("Saved", path, "grid", len(lats), "x", len(lons),
          "size MB:", round(os.path.getsize(path) / 1e6, 2))


for o in range(PREV + 1):
    end_idx = n_total - 1 - o
    if end_idx < 0:
        print("Not enough days for offset", o)
        break
    merged, age, m = merge(end_idx)
    date = str(times[end_idx])[:10]
    valid = float(np.isfinite(merged).mean()) * 100
    print("Day offset", o, date, "| days merged:", m, "| valid pixels %:", round(valid, 1))

    coords = {ydim: chl[ydim].values, xdim: chl[xdim].values}
    vda = xr.DataArray(merged, coords=coords, dims=(ydim, xdim))
    ada = xr.DataArray(age, coords=coords, dims=(ydim, xdim))

    suffix = "" if o == 0 else "_" + str(o)
    blk = BLOCK if o == 0 else BLOCK_PREV

    # 1) whole Mediterranean (light): mean of valid values, freshest age in the block
    v4 = vda.coarsen({ydim: blk, xdim: blk}, boundary="trim").mean()
    a4 = ada.coarsen({ydim: blk, xdim: blk}, boundary="trim").min()
    to_json(v4, a4, "docs/chl_latest" + suffix + ".json", date, m)

    # 2) Algeria only
    lat_asc = float(vda[ydim].values[0]) < float(vda[ydim].values[-1])
    lon_asc = float(vda[xdim].values[0]) < float(vda[xdim].values[-1])
    ysl = slice(DZ_LAT_MIN, DZ_LAT_MAX) if lat_asc else slice(DZ_LAT_MAX, DZ_LAT_MIN)
    xsl = slice(DZ_LON_MIN, DZ_LON_MAX) if lon_asc else slice(DZ_LON_MAX, DZ_LON_MIN)
    vz = vda.sel({ydim: ysl, xdim: xsl})
    az = ada.sel({ydim: ysl, xdim: xsl})
    if o > 0 and DZ_COARSEN_PREV > 1:
        vz = vz.coarsen({ydim: DZ_COARSEN_PREV, xdim: DZ_COARSEN_PREV}, boundary="trim").mean()
        az = az.coarsen({ydim: DZ_COARSEN_PREV, xdim: DZ_COARSEN_PREV}, boundary="trim").min()
    to_json(vz, az, "docs/chl_dz" + suffix + ".json", date, m)
