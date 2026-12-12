"""Previsions 72 h (temperature, courants, vagues) pour toute la Mediterranee
+ une partie de l'Atlantique (courants et temperature).
Ecrit le resultat dans docs/forecast_latest.json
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

# Zones : la premiere qui marche est utilisee, sinon la suivante
BOX_OLD = dict(
    minimum_longitude=-5.5,
    maximum_longitude=36.0,
    minimum_latitude=30.5,
    maximum_latitude=45.5,
)
BOX_WIDE = dict(          # courants + temperature : une partie de l'Atlantique
    minimum_longitude=-12.0,
    maximum_longitude=36.0,
    minimum_latitude=30.5,
    maximum_latitude=45.9,
)
BOX_WAV = dict(           # vagues : le modele Mediterranee commence vers -6
    minimum_longitude=-5.5,
    maximum_longitude=36.0,
    minimum_latitude=30.5,
    maximum_latitude=45.9,
)

HOURS = 72          # duree de la prevision
TIME_STEP = 6       # une valeur toutes les 6 heures
SPACE_STEP = 2      # moyenne par blocs de 2x2 cellules (3 = plus leger)
FILL_COAST = 3      # remplit 1 cellule fine vide pres de la cote (0 = rien)
SEA_FRACTION = 0    # un bloc n'est colore que si au moins cette part est de la mer

now = dt.datetime.now(dt.timezone.utc).replace(minute=0, second=0, microsecond=0)
START = now.strftime("%Y-%m-%dT%H:%M:%S")
END = (now + dt.timedelta(hours=HOURS)).strftime("%Y-%m-%dT%H:%M:%S")

# nom de la couche -> (dataset, {nom dans le JSON: variable Copernicus}, zones)
LAYERS = {
    "cur": (
        "cmems_mod_med_phy-cur_anfc_4.2km-2D_PT1H-m",
        {"u": "uo", "v": "vo"},
        [BOX_WIDE, BOX_OLD],
    ),
    "tem": (
        "cmems_mod_med_phy-tem_anfc_4.2km-2D_PT1H-m",
        {"sst": "thetao"},
        [BOX_WIDE, BOX_OLD],
    ),
    "wav": (
        "cmems_mod_med_wav_anfc_4.2km_PT1H-i",
        {"hs": "VHM0", "dir": "VMDR"},
        [BOX_WAV, BOX_OLD],
    ),
}


def fill_coast(a, n):
    """Remplit les cellules vides (terre) collees a la mer avec la moyenne
    de leurs voisines (n cellules). Avec n = 0, ne fait rien."""
    a = np.array(a, dtype=float)
    pad = [(0, 0)] * (a.ndim - 2) + [(1, 1), (1, 1)]
    for _ in range(n):
        p = np.pad(a, pad, constant_values=np.nan)
        neigh = np.stack([
            p[..., :-2, 1:-1],
            p[..., 2:, 1:-1],
            p[..., 1:-1, :-2],
            p[..., 1:-1, 2:],
        ])
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            m = np.nanmean(neigh, axis=0)
        a = np.where(np.isnan(a), m, a)
    return a


def clean(a):
    """Arrondit et remplace les NaN (terre) par null."""
    a = np.round(np.asarray(a, dtype=float), 2)
    mask = np.isnan(a)
    out = a.astype(object)
    out[mask] = None
    return out.tolist()


def fetch_one(dataset_id, variables, box):
    ds = cm.open_dataset(
        dataset_id=dataset_id,
        variables=list(variables.values()),
        start_datetime=START,
        end_datetime=END,
        username=USER,
        password=PASS,
        **box,
    )
    # s'il y a une dimension de profondeur, garder la surface
    if "depth" in ds.dims:
        ds = ds.isel(depth=0)
    ds = ds.isel(time=slice(0, None, TIME_STEP)).load()

    # 1) remplir la bande vide pres de la cote, sur la grille fine
    for var in variables.values():
        ds[var] = ds[var].copy(data=fill_coast(ds[var].values, FILL_COAST))

    # 2) part de mer dans chaque bloc (calculee avant la moyenne)
    first_var = list(variables.values())[0]
    sea = ds[first_var].isel(time=0).notnull().astype("float32")
    frac = sea.coarsen(
        latitude=SPACE_STEP, longitude=SPACE_STEP, boundary="trim"
    ).mean().values

    # 3) moyenne par blocs
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        ds = ds.coarsen(
            latitude=SPACE_STEP, longitude=SPACE_STEP, boundary="trim"
        ).mean()

    layer = {
        "times": [str(t)[:19] + "Z" for t in ds["time"].values],
        "lats": [round(float(x), 4) for x in ds["latitude"].values],
        "lons": [round(float(x), 4) for x in ds["longitude"].values],
    }
    for key, var in variables.items():
        arr = np.where(frac >= SEA_FRACTION, ds[var].values, np.nan)
        layer[key] = clean(arr)
    print("   zone utilisee : lon %.2f -> %.2f, lat %.2f -> %.2f" % (
        layer["lons"][0], layer["lons"][-1], layer["lats"][0], layer["lats"][-1]))
    return layer


def fetch_layer(dataset_id, variables, boxes):
    last = None
    for box in boxes:
        try:
            return fetch_one(dataset_id, variables, box)
        except Exception as e:
            print("   zone refusee, essai suivant :", repr(e))
            last = e
    raise last


def main():
    if not USER or not PASS:
        print("ERREUR : COPERNICUS_USERNAME / COPERNICUS_PASSWORD manquants")
        sys.exit(1)

    result = {
        "generated": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "hours": HOURS,
        "layers": {},
    }
    errors = []
    for name, (dataset_id, variables, boxes) in LAYERS.items():
        try:
            print("Telechargement :", name, dataset_id)
            result["layers"][name] = fetch_layer(dataset_id, variables, boxes)
            print("OK :", name)
        except Exception as e:  # on continue avec les autres couches
            print("ECHEC :", name, repr(e))
            errors.append(name)

    if not result["layers"]:
        print("Aucune couche n'a pu etre telechargee")
        sys.exit(1)

    result["failed_layers"] = errors
    os.makedirs("docs", exist_ok=True)
    with open("docs/forecast_latest.json", "w") as f:
        json.dump(result, f, separators=(",", ":"))
    size = os.path.getsize("docs/forecast_latest.json") / 1e6
    print("Ecrit docs/forecast_latest.json (%.1f Mo)" % size)


if __name__ == "__main__":
    main()
