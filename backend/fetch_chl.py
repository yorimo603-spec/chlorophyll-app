# REAL chlorophyll measurements (Copernicus L3, NOT gap-filled) for the whole Mediterranean.
# Merges the last DAYS days: each pixel keeps its NEWEST valid measurement + its age in days.
# Writes:
#   docs/chl_latest.json : whole Mediterranean (blocks of 4x4, light)
#   docs/chl_dz.json     : Algeria only, full 1 km resolution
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
DAYS = 5      # how many days to merge
BLOCK = 4     # whole Mediterranean: average blocks of 4x4 points (light file)
OUT_DIR = "data_raw"
OUT_FILE = "chl_l3.nc"

username = os.environ["COPERNICUS_USERNAME"]
password = os.environ["COPERNICUS_PASSWORD"]

today = datetime.date.today()
done = False
for lag in [0, 1, 3]:
    end = today - datetime.timedelta(days=lag)
    start = end - datetime.timedelta(days=DAYS + 3)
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
n = min(DAYS, len(times))
print("Days available:", [str(t)[:10] for t in times])
print("Days merged:", n)

arr = chl.isel({tdim: slice(-n, None)}).values.astype("float32")
arr = np.where(np.isfinite(arr) & (arr > 0), arr, np.nan)

merged = np.full(arr.shape[1:], np.nan, dtype="float32")
age = np.full(arr.shape[1:], np.nan, dtype="float32")
for k in range(n):  # oldest -> newest: the newest valid value overwrites
    ok = np.isfinite(arr[k])
    merged[ok] = arr[k][ok]
    age[ok] = float(n - 1 - k)

date = str(times[-1])[:10]
valid = float(np.isfinite(merged).mean()) * 100
newest = float((age == 0).sum()) / max(1, float(np.isfinite(merged).sum())) * 100
print("Merged valid pixels %:", round(valid, 1), "| of them from the newest day %:", round(newest, 1))

coords = {ydim: chl[ydim].values, xdim: chl[xdim].values}
vda = xr.DataArray(merged, coords=coords, dims=(ydim, xdim))
ada = xr.DataArray(age, coords=coords, dims=(ydim, xdim))

os.makedirs("docs", exist_ok=True)


def to_json(v, a, path):
    lats = [round(float(x), 4) for x in v[ydim].values]
    lons = [round(float(x), 4) for x in v[xdim].values]
    values = [[None if np.isnan(x) else round(float(x), 3) for x in row] for row in v.values]
    ages = [[None if np.isnan(x) else int(x) for x in row] for row in a.values]
    with open(path, "w") as f:
        json.dump({"date": date, "days": n, "lats": lats, "lons": lons,
                   "values": values, "age": ages}, f, separators=(",", ":"))
    print("Saved", path, "grid", len(lats), "x", len(lons),
          "size MB:", round(os.path.getsize(path) / 1e6, 2))


# 1) whole Mediterranean (light): mean of valid values, freshest age in the block
v4 = vda.coarsen({ydim: BLOCK, xdim: BLOCK}, boundary="trim").mean()
a4 = ada.coarsen({ydim: BLOCK, xdim: BLOCK}, boundary="trim").min()
to_json(v4, a4, "docs/chl_latest.json")

# 2) Algeria only, full resolution
lat_asc = float(vda[ydim].values[0]) < float(vda[ydim].values[-1])
lon_asc = float(vda[xdim].values[0]) < float(vda[xdim].values[-1])
ysl = slice(DZ_LAT_MIN, DZ_LAT_MAX) if lat_asc else slice(DZ_LAT_MAX, DZ_LAT_MIN)
xsl = slice(DZ_LON_MIN, DZ_LON_MAX) if lon_asc else slice(DZ_LON_MAX, DZ_LON_MIN)
to_json(vda.sel({ydim: ysl, xdim: xsl}), ada.sel({ydim: ysl, xdim: xsl}), "docs/chl_dz.json")
