# Test: are the Copernicus L3 datasets (real measurements, not gap-filled) available for us?
import os
import datetime
import warnings
import numpy as np
import copernicusmarine
import xarray as xr

warnings.filterwarnings("ignore")

IDS = [
    "cmems_obs-oc_med_bgc-plankton_nrt_l3-multi-1km_P1D",
    "cmems_obs-oc_med_bgc-plankton_nrt_l3-olci-300m_P1D",
]

username = os.environ["COPERNICUS_USERNAME"]
password = os.environ["COPERNICUS_PASSWORD"]

# small box near Mostaganem
LON_MIN, LON_MAX = -1.5, 1.5
LAT_MIN, LAT_MAX = 35.5, 37.0

today = datetime.date.today()

for i, ds_id in enumerate(IDS):
    print("=" * 60)
    print("DATASET:", ds_id)
    ok = False
    fname = "test_" + str(i) + ".nc"
    for lag in [0, 1, 2, 3]:
        end = today - datetime.timedelta(days=lag)
        start = end - datetime.timedelta(days=4)
        try:
            copernicusmarine.subset(
                dataset_id=ds_id,
                variables=["CHL"],
                minimum_longitude=LON_MIN, maximum_longitude=LON_MAX,
                minimum_latitude=LAT_MIN, maximum_latitude=LAT_MAX,
                start_datetime=str(start) + "T00:00:00",
                end_datetime=str(end) + "T23:59:59",
                output_directory="data_test",
                output_filename=fname,
                username=username,
                password=password,
                overwrite=True,
            )
            ok = True
            break
        except Exception as e:
            print("lag", lag, "failed:", str(e)[:300])
    if not ok:
        print("RESULT: FAILED")
        continue
    ds = xr.open_dataset(os.path.join("data_test", fname))
    chl = ds["CHL"]
    tdim = chl.dims[0]
    print("variables:", list(ds.data_vars))
    print("grid:", dict(chl.sizes))
    for t in ds[tdim].values:
        day = chl.sel({tdim: t})
        valid = float(np.isfinite(day.values).mean()) * 100
        print(" day", str(t)[:16], "valid %:", round(valid, 1))
    print("RESULT: OK")
