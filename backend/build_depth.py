"""Construit les tuiles de profondeur EMODnet (Mediterranee).
Sortie: docs/depth/  (tuiles 4x4 degres, int16, gzip)"""
import gzip, json, os, sys, time
import numpy as np
import requests
from rasterio.io import MemoryFile

W, E, S, N = -8, 37, 30, 46
TILE = 4
DEN = 240            # pixels par degre (~460 m)
OUT = "docs/depth"
URL = "https://ows.emodnet-bathymetry.eu/wcs"


def fetch(w, s, e, n):
    nx = int(round((e - w) * DEN))
    ny = int(round((n - s) * DEN))
    params = {
        "service": "WCS", "version": "1.0.0",
        "request": "GetCoverage", "coverage": "emodnet:mean",
        "crs": "EPSG:4326", "bbox": f"{w},{s},{e},{n}",
        "width": nx, "height": ny, "format": "image/tiff",
    }
    for attempt in range(4):
        try:
            r = requests.get(URL, params=params, timeout=180)
            r.raise_for_status()
            with MemoryFile(r.content) as mf:
                with mf.open() as ds:
                    a = ds.read(1)
            if a.shape != (ny, nx):
                raise ValueError(f"taille inattendue {a.shape}")
            return a
        except Exception as ex:
            print("  nouvel essai", attempt + 1, ex, flush=True)
            time.sleep(5 * (attempt + 1))
    return None


def main():
    os.makedirs(OUT, exist_ok=True)
    failed = 0
    w = W
    while w < E:
        e = min(w + TILE, E)
        s = S
        while s < N:
            n = min(s + TILE, N)
            name = f"{w}_{s}.bin.gz"
            path = os.path.join(OUT, name)
            if os.path.exists(path):
                print("deja fait", name, flush=True)
            else:
                print("telechargement", name, flush=True)
                a = fetch(w, s, e, n)
                if a is None:
                    failed += 1
                else:
                    a = np.nan_to_num(a, nan=0.0)
                    a = np.clip(np.round(a), -32768, 32767)
                    a = a.astype("<i2")
                    with gzip.open(path, "wb", compresslevel=9) as f:
                        f.write(a.tobytes())
            s = n
        w = e

    meta = {"W": W, "E": E, "S": S, "N": N, "tile": TILE, "den": DEN}
    with open(os.path.join(OUT, "meta.json"), "w") as f:
        json.dump(meta, f)
    print("termine, echecs:", failed)
    if failed:
        sys.exit(1)


main()
