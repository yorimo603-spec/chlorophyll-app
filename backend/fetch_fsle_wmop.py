"""FSLE a partir de WMOP (SOCIB, ~2 km) -> docs/fsle_wmop.json"""
import base64, json, re, time, datetime as dt, urllib.request
import numpy as np
import xarray as xr
from fetch_fsle import compute, D0, STEP_H, DAYS   # meme calcul que Copernicus

BASE = "https://thredds.socib.es/thredds"
PATH = "operational_models/oceanographical/hydrodynamics/wmop_surface"

def retry(fn):
    for i in range(3):
        try:
            return fn()
        except Exception as e:
            print("essai", i + 1, "echoue :", e)
            time.sleep(20)
    return fn()

def list_files(days):
    files = {}
    for ym in sorted({d.strftime("%Y/%m") for d in days}):
        url = f"{BASE}/catalog/{PATH}/{ym}/catalog.xml"
        xml = retry(lambda: urllib.request.urlopen(url, timeout=90).read().decode())
        for s in re.findall(r"roms_wmop_surface_(\d{8})\.nc", xml):
            day = dt.datetime.strptime(s, "%Y%m%d").date()
            files[day] = f"{BASE}/dodsC/{PATH}/{ym}/roms_wmop_surface_{s}.nc"
    return files

def read_day(url, day, last):
    def go():
        with xr.open_dataset(url) as ds:
            t = ds.ocean_time.values
            t0 = np.datetime64(day.isoformat(), "ns")
            span = np.timedelta64(1 if last else 24, "h")
            idx = np.where((t >= t0) & (t < t0 + span))[0]
            lat, lon = ds.lat_uv.values, ds.lon_uv.values
            j = np.where((lat >= 34.89) & (lat <= 41.5))[0]
            i = np.where((lon >= -4.5) & (lon <= 9.21))[0]
            sub = ds[["u", "v"]].isel(ocean_time=idx, lat_uv=j, lon_uv=i).load()
            sub = sub.transpose("ocean_time", "lat_uv", "lon_uv")
            return sub.u.values, sub.v.values, lat[j], lon[i]
    return retry(go)

def regular_lat(f, lat, new):
    """La grille WMOP n'est pas reguliere en latitude."""
    p = np.interp(new, lat, np.arange(len(lat)))
    j = np.minimum(p.astype(int), len(lat) - 2)
    w = (p - j)[None, :, None]
    a, b = f[:, j], f[:, j + 1]
    r = a * (1 - w) + b * w
    return np.where(np.isfinite(r), r, np.where(w < 0.5, a, b))

def fill(f, n=8):
    """Prolonge la vitesse de la mer sur la terre : evite une fausse bande cotiere."""
    for _ in range(n):
        p = np.pad(f, ((0, 0), (1, 1), (1, 1)), constant_values=np.nan)
        nb = (p[:, :-2, 1:-1], p[:, 2:, 1:-1], p[:, 1:-1, :-2], p[:, 1:-1, 2:])
        total = sum(np.nan_to_num(a) for a in nb)
        count = sum(np.isfinite(a) for a in nb)
        f = np.where(~np.isfinite(f) & (count > 0), total / np.maximum(count, 1), f)
    return f

def main():
    today = dt.datetime.utcnow().date()
    files = list_files([today - dt.timedelta(days=n) for n in range(DAYS + 4)])
    end = max(d for d in files if d <= today)
    days = [end - dt.timedelta(days=n) for n in range(DAYS, -1, -1)]
    us, vs = [], []
    for day in days:
        src = max(d for d in files if d <= day)   # jour manquant : prevision precedente
        if (day - src).days > 2:
            raise SystemExit(f"Trop de fichiers manquants avant {day}")
        u, v, lat, lon = read_day(files[src], day, day == end)
        expected = 1 if day == end else 24 // STEP_H
        if len(u) != expected:
            raise SystemExit(f"{day} : {len(u)} pas de temps au lieu de {expected}")
        us.append(u)
        vs.append(v)
        print(day, "OK")
    new_lat = np.arange(lat[0], lat[-1], 0.018)
    u = fill(regular_lat(np.concatenate(us), lat, new_lat))
    v = fill(regular_lat(np.concatenate(vs), lat, new_lat))
    glon, glat, f = compute(u, v, lon, new_lat)
    vmax = float(np.nanpercentile(f, 99.5)) or 1.0
    q = np.round(np.clip(np.nan_to_num(f) / vmax, 0, 1) * 254).astype("uint8")
    q[np.isnan(f)] = 255
    out = {"date": end.isoformat(),
           "lon0": float(glon[0]), "lat0": float(glat[0]), "d": D0,
           "nx": len(glon), "ny": len(glat), "vmax": round(vmax, 3),
           "b": base64.b64encode(q.tobytes()).decode()}
    with open("docs/fsle_wmop.json", "w") as fp:
        json.dump(out, fp, separators=(",", ":"))
    print("OK", out["date"], out["nx"], out["ny"], "max", np.nanmax(f))

if __name__ == "__main__":
    main()
