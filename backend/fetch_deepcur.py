"""Courants en profondeur (30, 50, 100 m), 72 h, cote algerienne, 4,2 km.
Ecrit docs/forecast_deep_30.json, _50.json et _100.json
"""
import os
import sys
import json

import fetch_phy as phy

DATASET = "cmems_mod_med_phy-cur_anfc_4.2km-3D_PT1H-m"
DEPTHS = [30, 50, 100]
VARS = {"u": "uo", "v": "vo"}
FILL = 4   # cellules estimees vers le rivage (augmenter si un vide reste)
BOX_DZ = dict(
    minimum_longitude=-3.0,
    maximum_longitude=10.0,
    minimum_latitude=35.0,
    maximum_latitude=39.5,
)


def make_layer(ds, depth):
    ds = ds.sel(depth=depth, method="nearest")
    print("   profondeur reelle : %.1f m" % float(ds["depth"]))
    ds = ds.isel(time=slice(0, None, phy.TIME_STEP)).load()
    layer = {
        "times": [str(t)[:19] + "Z" for t in ds["time"].values],
        "lats": [round(float(x), 4) for x in ds["latitude"].values],
        "lons": [round(float(x), 4) for x in ds["longitude"].values],
    }
    for key, var in VARS.items():
        layer[key] = phy.clean(phy.fill_coast(ds[var].values, FILL))
    return layer


def main():
    if not phy.USER or not phy.PASS:
        print("ERREUR : identifiants Copernicus manquants")
        sys.exit(1)

    ds = phy.cm.open_dataset(
        dataset_id=DATASET,
        variables=list(VARS.values()),
        start_datetime=phy.START,
        end_datetime=phy.END,
        minimum_depth=25,
        maximum_depth=120,
        username=phy.USER,
        password=phy.PASS,
        **BOX_DZ,
    )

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
