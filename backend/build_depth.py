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
RES = 1.0 / DEN


def fetch(w, s, e, n):
    nx = int(round((e - w) * DEN))
    ny = int(round((n - s) * DEN))
    params = {
        "service": "wcs", "version": "1.0.0",
        "request": "getcoverage", "coverage": "emodnet:mean",
        "crs": "EPSG:4326", "BBOX": f"{w},{s},{e},{n}",
        "format": "image/tiff", "interpolation": "nearest",
        "resx": RES, "resy": RES,
    }
    headers = {"User-Agent": "Mozilla/5.0 (build-depth)"}
    for attempt in range(2):
        try:
            r = requests.get(URL, params=params, headers=headers, timeout=180)
            head = r.content[:4]
            if r.status_code != 200 or head not in (b"II*\x00", b"MM\x00*"):
                print("  reponse inattendue: HTTP", r.status_code,
                      r.headers.get("Content-Type"), flush=True)
                print("  URL:", r.url, flush=True)
                print("  MESSAGE:", r.content[:1500].decode("utf-8", "replace"),
                      flush=True)
                raise ValueError("pas un TIFF")
            with MemoryFile(r.content) as mf:
                with mf.open() as ds:
                    a = ds.read(1)
            if a.shape != (ny, nx):
                print("  taille recue", a.shape, "attendue", (ny, nx), flush=True)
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
                    if failed >= 2:
                        print("trop d'echecs, arret", flush=True)
                        sys.exit(1)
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
