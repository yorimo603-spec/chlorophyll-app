"""Courants de profondeur (30 m, 50 m, 100 m) - Mediterranee + une partie de l'Atlantique.
Ecrit docs/forecast_deep_30.json, forecast_deep_50.json, forecast_deep_100.json
Valeurs u/v en cm/s (entiers) pour des fichiers legers.
"""
import os
import sys
import json
import warnings
import datetime as dt

import numpy as np
import copernicusmarine as cm

USER = os.environ.get("COPERNICUS_USERNAME")
PASS = os.environ.get("COPERNICUS_PASSWORD")

DATASET = "cmems_mod_med_phy-cur_anfc_4.2km-3D_PT1H-m"
DEPTHS = [30, 50, 100]
BOXES = [
    dict(minimum_longitude=-12.0, maximum_longitude=36.0, minimum_latitude=30.5, maximum_latitude=45.9),
    dict(minimum_longitude=-5.5, maximum_longitude=36.0, minimum_latitude=30.5, maximum_latitude=45.5),
]
HOURS = 72
TIME_STEP = 6
SPACE_STEP = 4      # blocs de 4x4 cellules (fichiers plus legers)
FILL_COAST = 3

now = dt.datetime.now(dt.timezone.utc).replace(minute=0, second=0, microsecond=0)
START = now.strftime("%Y-%m-%dT%H:%M:%S")
END = (now + dt.timedelta(hours=HOURS)).strftime("%Y-%m-%dT%H:%M:%S")


def fill_coast(a, n):
    a = np.array(a, dtype=float)
    pad = [(0, 0)] * (a.ndim - 2) + [(1, 1), (1, 1)]
    for _ in range(n):
        p = np.pad(a, pad, constant_values=np.nan)
        neigh = np.stack([p[..., :-2, 1:-1], p[..., 2:, 1:-1], p[..., 1:-1, :-2], p[..., 1:-1, 2:]])
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            m = np.nanmean(neigh, axis=0)
        a = np.where(np.isnan(a), m, a)
    return a


def to_int(a):
    """m/s -> cm/s entiers, NaN -> null."""
    a = np.asarray(a, dtype=float) * 100.0
    out = np.round(a).astype(object)
    out[np.isnan(a)] = None
    return out.tolist()


def open_ds(box):
    return cm.open_dataset(
        dataset_id=DATASET,
        variables=["uo", "vo"],
        start_datetime=START,
        end_datetime=END,
        minimum_depth=min(DEPTHS) - 8,
        maximum_depth=max(DEPTHS) + 15,
        username=USER,
        password=PASS,
        **box,
    )


def build(ds, depth):
    d = ds.sel(depth=depth, method="nearest")
    d = d.isel(time=slice(0, None, TIME_STEP)).load()
    real_depth = float(ds["depth"].sel(depth=depth, method="nearest").values)
    for var in ("uo", "vo"):
        d[var] = d[var].copy(data=fill_coast(d[var].values, FILL_COAST))
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        d = d.coarsen(latitude=SPACE_STEP, longitude=SPACE_STEP, boundary="trim").mean()
    return {
        "depth": round(real_depth, 1),
        "scale": 100,
        "times": [str(t)[:19] + "Z" for t in d["time"].values],
        "lats": [round(float(x), 4) for x in d["latitude"].values],
        "lons": [round(float(x), 4) for x in d["longitude"].values],
        "u": to_int(d["uo"].values),
        "v": to_int(d["vo"].values),
    }


def main():
    if not USER or not PASS:
        print("ERREUR : COPERNICUS_USERNAME / COPERNICUS_PASSWORD manquants")
        sys.exit(1)
    ds = None
    for box in BOXES:
        try:
            ds = open_ds(box)
            print("Zone utilisee :", box)
            break
        except Exception as e:
            print("Zone refusee :", repr(e))
    if ds is None:
        sys.exit(1)
    print("Profondeurs disponibles (extrait) :", [float(x) for x in ds["depth"].values][:12])
    os.makedirs("docs", exist_ok=True)
    ok = 0
    for depth in DEPTHS:
        try:
            layer = build(ds, depth)
            path = "docs/forecast_deep_%d.json" % depth
            with open(path, "w") as f:
                json.dump(layer, f, separators=(",", ":"))
            print("Ecrit", path, "(%.1f Mo)" % (os.path.getsize(path) / 1e6), "profondeur reelle", layer["depth"])
            ok += 1
        except Exception as e:
            print("ECHEC profondeur", depth, repr(e))
    if not ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
