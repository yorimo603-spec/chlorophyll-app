"""Courants en profondeur (30, 50, 100 m), 72 h.
Ecrit docs/forecast_deep_30.json, _50.json et _100.json
"""
import os
import sys
import json

import numpy as np
import fetch_phy as phy   # reutilise les reglages et fonctions de fetch_phy.py

DATASET = "cmems_mod_med_phy-cur_anfc_4.2km-3D_PT1H-m"
DEPTHS = [30, 50, 100]
VARS = {"u": "uo", "v": "vo"}


def open_box(box):
    return phy.cm.open_dataset(
        dataset_id=DATASET,
        variables=list(VARS.values()),
        start_datetime=phy.START,
        end_datetime=phy.END,
        minimum_depth=25,
        maximum_depth=120,
        username=phy.USER,
        password=phy.PASS,
        **box,
    )


def make_layer(ds, depth):
    ds = ds.sel(depth=depth, method="nearest")
    print("   profondeur reelle : %.1f m" % float(ds["depth"]))
    ds = ds.isel(time=slice(0, None, phy.TIME_STEP)).load()

    for var in VARS.values():
        ds[var] = ds[var].copy(data=phy.fill_coast(ds[var].values, phy.FILL_COAST))

    step = dict(latitude=phy.SPACE_STEP, longitude=phy.SPACE_STEP)
    sea = ds["uo"].isel(time=0).notnull().astype("float32")
    frac = sea.coarsen(boundary="trim", **step).mean().values
    ds = ds.coarsen(boundary="trim", **step).mean()

    layer = {
        "times": [str(t)[:19] + "Z" for t in ds["time"].values],
        "lats": [round(float(x), 4) for x in ds["latitude"].values],
        "lons": [round(float(x), 4) for x in ds["longitude"].values],
    }
    for key, var in VARS.items():
        arr = np.where(frac >= phy.SEA_FRACTION, ds[var].values, np.nan)
        layer[key] = phy.clean(arr)
    return layer


def main():
    if not phy.USER or not phy.PASS:
        print("ERREUR : identifiants Copernicus manquants")
        sys.exit(1)

    try:
        ds = open_box(phy.BOX_WIDE)
    except Exception as e:
        print("Zone large refusee :", repr(e))
        ds = open_box(phy.BOX_OLD)

    os.makedirs("docs", exist_ok=True)
    for depth in DEPTHS:
        print("Profondeur", depth, "m")
        result = {
            "generated": phy.now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "hours": phy.HOURS,
            "depth": depth,
            "layers": {"cur": make_layer(ds, depth)},
        }
        path = "docs/forecast_deep_%d.json" % depth
        with open(path, "w") as f:
            json.dump(result, f, separators=(",", ":"))
        print("Ecrit %s (%.1f Mo)" % (path, os.path.getsize(path) / 1e6))


if __name__ == "__main__":
    main()
