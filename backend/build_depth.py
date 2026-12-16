"""Construit les tuiles de profondeur a partir d'ETOPO 2022 (NOAA, 15 arcsec ~ 460 m).
Sortie: docs/depth/  (tuiles 4x4 degres int16 gzip + meta.json)
Valeurs en metres: negatif = sous la mer."""
import gzip, json, os, sys, tempfile, time
import numpy as np
import requests
import rasterio
from rasterio.windows import Window

W, E, S, N = -8, 37, 30, 46
TILE = 4
DEN = 240            # pixels par degre (15 arcsec)
OUT = "docs/depth"
BASE = "https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/"
CANDS = [("15s_surface_elev_gtif/", "surface"), ("15s_bed_elev_gtif/", "bed")]
HEAD = {"User-Agent": "Mozilla/5.0 (build-depth)"}


def src_name(top, left, suffix):
    ns = "N" if top >= 0 else "S"
    ew = "E" if left >= 0 else "W"
    return f"ETOPO_2022_v1_15s_{ns}{abs(top):02d}{ew}{abs(left):03d}_{suffix}.tif"


def download(url, path):
    for attempt in range(4):
        try:
            with requests.get(url, headers=HEAD, stream=True, timeout=120) as r:
                if r.status_code == 404:
                    print("  404:", url, flush=True)
                    return False
                if r.status_code != 200:
                    raise ValueError("HTTP %s" % r.status_code)
                size = 0
                with open(path, "wb") as f:
                    for chunk in r.iter_content(1 << 20):
                        f.write(chunk)
                        size += len(chunk)
            print("  telecharge %.0f Mo" % (size / 1e6), flush=True)
            return True
        except Exception as ex:
            print("  nouvel essai", attempt + 1, ex, flush=True)
            time.sleep(10 * (attempt + 1))
    return False


def to_grid(a, ny, nx):
    if a.shape == (ny, nx):
        return a
    ri = np.minimum(((np.arange(ny) + 0.5) * a.shape[0] / ny).astype(int),
                    a.shape[0] - 1)
    ci = np.minimum(((np.arange(nx) + 0.5) * a.shape[1] / nx).astype(int),
                    a.shape[1] - 1)
    return a[ri][:, ci]


def main():
    if os.path.exists(os.path.join(OUT, "meta.json")):
        print("deja construit, rien a faire")
        return
    os.makedirs(OUT, exist_ok=True)
    H = (N - S) * DEN
    WD = (E - W) * DEN
    mosaic = np.zeros((H, WD), dtype="<i2")

    tops = [t for t in range(90, -91, -15) if t - 15 < N and t > S]
    lefts = [l for l in range(-180, 180, 15) if l + 15 > W and l < E]

    for top in tops:
        for left in lefts:
            path = os.path.join(tempfile.gettempdir(), "etopo_tile.tif")
            ok = False
            for folder, suffix in CANDS:
                name = src_name(top, left, suffix)
                print("source", name, flush=True)
                if download(BASE + folder + name, path):
                    ok = True
                    break
            if not ok:
                print("echec: tuile introuvable", top, left, flush=True)
                sys.exit(1)

            lonmin, lonmax = max(left, W), min(left + 15, E)
            latmin, latmax = max(top - 15, S), min(top, N)
            nx = int(round((lonmax - lonmin) * DEN))
            ny = int(round((latmax - latmin) * DEN))

            with rasterio.open(path) as ds:
                b = ds.bounds
                rx, ry = ds.transform.a, -ds.transform.e
                col0 = max(0, int(round((lonmin - b.left) / rx)))
                row0 = max(0, int(round((b.top - latmax) / ry)))
                ncols = min(int(round((lonmax - lonmin) / rx)), ds.width - col0)
                nrows = min(int(round((latmax - latmin) / ry)), ds.height - row0)
                a = ds.read(1, window=Window(col0, row0, ncols, nrows))
                print("  taille source", ds.width, ds.height,
                      "fenetre", a.shape, flush=True)
            os.remove(path)

            a = to_grid(a.astype("float32"), ny, nx)
            a = np.clip(np.round(np.nan_to_num(a, nan=0.0)), -32768, 32767)
            r0 = int(round((N - latmax) * DEN))
            c0 = int(round((lonmin - W) * DEN))
            mosaic[r0:r0 + ny, c0:c0 + nx] = a.astype("<i2")

    print("profondeur min/max (m):", int(mosaic.min()), int(mosaic.max()),
          flush=True)

    count = 0
    w = W
    while w < E:
        e = min(w + TILE, E)
        s = S
        while s < N:
            n = min(s + TILE, N)
            r0 = int(round((N - n) * DEN))
            r1 = int(round((N - s) * DEN))
            c0 = int(round((w - W) * DEN))
            c1 = int(round((e - W) * DEN))
            a = np.ascontiguousarray(mosaic[r0:r1, c0:c1])
            with gzip.open(os.path.join(OUT, f"{w}_{s}.bin.gz"), "wb",
                           compresslevel=9) as f:
                f.write(a.tobytes())
            count += 1
            s = n
        w = e

    meta = {"W": W, "E": E, "S": S, "N": N, "tile": TILE, "den": DEN,
            "source": "ETOPO 2022 (NOAA)"}
    with open(os.path.join(OUT, "meta.json"), "w") as f:
        json.dump(meta, f)
    print("termine,", count, "tuiles ecrites")


main()
