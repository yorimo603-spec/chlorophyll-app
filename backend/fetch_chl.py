# Download chlorophyll for the whole Mediterranean and save the newest day as light JSON files.
# 1) docs/chl_latest.json : whole Mediterranean (blocks of 4x4, light)
# 2) docs/chl_dz.json     : Algeria only, full resolution (no averaging)
import os
import json
import datetime
import warnings
import numpy as np
import copernicusmarine
import xarray as xr

warnings.filterwarnings("ignore")

DATASET_ID = "cmems_obs-oc_med_bgc-plankton_nrt_l4-gapfree-multi-1km_P1D"
LON_MIN, LON_MAX = -5.5, 36.0
LAT_MIN, LAT_MAX = 30.5, 45.5
OUT_DIR = "data_raw"
OUT_FILE = "chl_med.nc"
BLOCK = 4  # average blocks of 4x4 points (keeps coast cells, makes the file light)

# Algeria box (full resolution)
DZ_LON_MIN, DZ_LON_MAX = -2.4, 8.8
DZ_LAT_MIN, DZ_LAT_MAX = 34.9, 37.6

username = os.environ["COPERNICUS_USERNAME"]
password = os.environ["COPERNICUS_PASSWORD"]

today = datetime.date.today()
done = False
for lag in [1, 2, 3, 5]:
    end = today - datetime.timedelta(days=lag)
    start = end - datetime.timedelta(days=1)
    try:
        copernicusmarine.subset(
            dataset_id=DATASET_ID,
            variables=["CHL"],
            minimum_longitude=LON_MIN, maximum_longitude=LON_MAX,
            minimum_latitude=LAT_MIN, maximum_latitude=LAT_MAX,
            start_datetime=f"{start}T00:00:00",
            end_datetime=f"{end}T00:00:00",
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
print("Days downloaded:", [str(t)[:10] for t in ds[tdim].values])
print("CHL min / max:", float(chl.min()), float(chl.max()))

full = chl.isel({tdim: -1})
date = str(ds[tdim].values[-1])[:10]
os.makedirs("docs", exist_ok=True)


def to_json(arr, path):
    lats = [round(float(v), 4) for v in arr[ydim].values]
    lons = [round(float(v), 4) for v in arr[xdim].values]
    values = [[None if np.isnan(v) else round(float(v), 3) for v in row] for row in arr.values]
    with open(path, "w") as f:
        json.dump({"date": date, "lats": lats, "lons": lons, "values": values}, f, separators=(",", ":"))
    print("Saved", path, "for", date, "grid", len(lats), "x", len(lons),
          "size MB:", round(os.path.getsize(path) / 1e6, 2))


# 1) whole Mediterranean (light)
day = full.coarsen({ydim: BLOCK, xdim: BLOCK}, boundary="trim").mean()
to_json(day, "docs/chl_latest.json")

# 2) Algeria only, full resolution
lat_asc = float(full[ydim].values[0]) < float(full[ydim].values[-1])
lon_asc = float(full[xdim].values[0]) < float(full[xdim].values[-1])
ysl = slice(DZ_LAT_MIN, DZ_LAT_MAX) if lat_asc else slice(DZ_LAT_MAX, DZ_LAT_MIN)
xsl = slice(DZ_LON_MIN, DZ_LON_MAX) if lon_asc else slice(DZ_LON_MAX, DZ_LON_MIN)
dz = full.sel({ydim: ysl, xdim: xsl})
to_json(dz, "docs/chl_dz.json")
