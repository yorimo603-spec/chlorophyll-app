# Zooplankton + phytoplankton carbon (Copernicus MedBFM model, 4 km, daily)
# Writes:  docs/zoo_latest.json (newest day) , docs/zoo_1.json .. docs/zoo_3.json (previous days)
# Each file: {"date","lats","lons","values","phyto"} ; values = zooplankton carbon (mmol C/m3)
#            phyto = phytoplankton carbon (mmol C/m3)
import os
import json
import datetime
import warnings
import numpy as np
import xarray as xr

warnings.filterwarnings("ignore")

DATASET_ID = "cmems_mod_med_bgc-pft_anfc_4.2km_P1D-m"
LON_MIN, LON_MAX = -5.5, 36.3
LAT_MIN, LAT_MAX = 30.2, 46.0
PREV = 3             # previous days to also save
COARSEN_PREV = 2     # previous days are lighter (half resolution)
OUT_DIR = "data_raw"
OUT_FILE = "zoo.nc"


def pick(ds, names):
    for n in names:
        if n in ds.variables:
            return n
    raise SystemExit("Variable not found, available: " + str(list(ds.variables)))


def surface(da):
    for d in list(da.dims):
        if d.lower() in ("depth", "z", "lev"):
            da = da.isel({d: 0})
    return da


def to_json(v, p, path, date):
    ydim, xdim = v.dims
    lats = [round(float(x), 4) for x in v[ydim].values]
    lons = [round(float(x), 4) for x in v[xdim].values]

    def rows(a):
        return [[None if not np.isfinite(x) else round(float(x), 2) for x in r] for r in a.values]

    with open(path, "w") as f:
        json.dump({"date": date, "lats": lats, "lons": lons,
                   "values": rows(v), "phyto": rows(p)}, f, separators=(",", ":"))
    print("Saved", path, len(lats), "x", len(lons), "MB:", round(os.path.getsize(path) / 1e6, 2))


def build(ds, out_dir="docs"):
    zname = pick(ds, ["zooc"])
    pname = pick(ds, ["phyc"])
    z = surface(ds[zname])
    p = surface(ds[pname])
    tdim = [d for d in z.dims if d.lower().startswith("time")][0]
    times = ds[tdim].values
    today = np.datetime64(datetime.date.today())
    idx = [i for i, t in enumerate(times) if np.datetime64(t, "D") <= today]
    if not idx:
        raise SystemExit("No day available")
    last = idx[-1]
    os.makedirs(out_dir, exist_ok=True)
    for o in range(PREV + 1):
        i = last - o
        if i < 0:
            break
        zv = z.isel({tdim: i}).squeeze(drop=True)
        pv = p.isel({tdim: i}).squeeze(drop=True)
        if o > 0 and COARSEN_PREV > 1:
            ydim, xdim = zv.dims
            c = {ydim: COARSEN_PREV, xdim: COARSEN_PREV}
            zv = zv.coarsen(c, boundary="trim").mean()
            pv = pv.coarsen(c, boundary="trim").mean()
        name = "zoo_latest.json" if o == 0 else "zoo_%d.json" % o
        to_json(zv, pv, os.path.join(out_dir, name), str(times[i])[:10])


def download():
    import copernicusmarine
    username = os.environ["COPERNICUS_USERNAME"]
    password = os.environ["COPERNICUS_PASSWORD"]
    today = datetime.date.today()
    start = today - datetime.timedelta(days=PREV + 3)
    copernicusmarine.subset(
        dataset_id=DATASET_ID,
        variables=["zooc", "phyc"],
        minimum_longitude=LON_MIN, maximum_longitude=LON_MAX,
        minimum_latitude=LAT_MIN, maximum_latitude=LAT_MAX,
        minimum_depth=0, maximum_depth=2,
        start_datetime=str(start) + "T00:00:00",
        end_datetime=str(today) + "T23:59:59",
        output_directory=OUT_DIR,
        output_filename=OUT_FILE,
        username=username,
        password=password,
        overwrite=True,
    )


if __name__ == "__main__":
    download()
    build(xr.open_dataset(os.path.join(OUT_DIR, OUT_FILE)))
