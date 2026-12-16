"""Construit les tuiles de profondeur EMODnet (Mediterranee).
Sortie: docs/depth/  (tuiles 4x4 degres, int16, gzip)"""
import gzip, json, os, re, sys, time
import numpy as np
import requests
from rasterio.io import MemoryFile

W, E, S, N = -8, 37, 30, 46
TILE = 4
DEN = 240            # pixels par degre (~460 m)
OUT = "docs/depth"
URL = "https://ows.emodnet-bathymetry.eu/wcs"
RES = 1.0 / DEN
HEAD = {"User-Agent": "Mozilla/5.0 (build-depth)"}


def variants(w, s, e, n):
    nx = int(round((e - w) * DEN))
    ny = int(round((n - s) * DEN))
    base = {
        "service": "WCS", "version": "1.0.0",
        "request": "GetCoverage", "coverage": "emodnet:mean",
        "crs": "EPSG:4326", "BBOX": f"{w},{s},{e},{n}",
        "format": "image/tiff", "interpolation": "nearest",
    }
    a = dict(base, resx=RES, resy=RES)
    b = dict(base, width=nx, height=ny)
    return [("resx", a), ("width", b)]


def try_get(name, params):
    try:
        r = requests.get(URL, params=params, headers=HEAD, timeout=180)
    except Exception as ex:
        print("  [" + name + "] erreur reseau:", ex, flush=True)
        return None
    ok = r.status_code == 200 and r.content[:4] in (b"II*\x00", b"MM\x00*")
    if not ok:
        txt = r.content[:3000].decode("utf-8", "replace")
        msgs = re.findall(r"<ows:ExceptionText>(.*?)</ows:ExceptionText>", txt, re.S)
        print("  [" + name + "] refuse: HTTP", r.status_code, flush=True)
        print("  MESSAGE:", " | ".join(m.strip() for m in msgs) or txt[:500],
              flush=True)
        return None
    try:
        with MemoryFile(r.content) as mf:
            with mf.open() as ds:
                return ds.read(1)
    except Exception as ex:
        print("  [" + name + "] TIFF illisible:", ex, flush=True)
        return None


def fetch(w, s, e, n):
    for rnd in range(2):
        for name, params in variants(w, s, e, n):
            a = try_get(name, params)
            if a is not None:
                print("  ok avec", name, a.shape, flush=True)
                return a
        time.sleep(5 * (rnd + 1))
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
