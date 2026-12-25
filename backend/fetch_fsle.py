"""FSLE (fronts / tourbillons) devant la cote algerienne -> docs/fsle_dz.json"""
import base64, json, datetime as dt
import numpy as np

DATASET = "cmems_mod_med_phy-cur_anfc_4.2km-3D_PT1H-m"
D0 = 0.01        # distance initiale (degres)
DF = 0.10        # distance finale (degres)
DAYS = 20        # remontee dans le temps
STEP_H = 3       # pas de calcul (heures)
LON = (-2.4, 8.8)
LAT = (35.0, 40.0)

def compute(u, v, lons, lats):
    """u, v : (temps, lat, lon) en m/s, pas STEP_H, le dernier = le plus recent."""
    sea = np.isfinite(u[-1])
    u = np.nan_to_num(u).astype("float32")
    v = np.nan_to_num(v).astype("float32")
    dx, dy = lons[1] - lons[0], lats[1] - lats[0]
    ny, nx = len(lats), len(lons)

    def vel(k, x, y):
        fx = np.clip((x - lons[0]) / dx, 0, nx - 1.001)
        fy = np.clip((y - lats[0]) / dy, 0, ny - 1.001)
        i, j = fx.astype(int), fy.astype(int)
        a, b = fx - i, fy - j
        def interp(f):
            return ((f[j, i] * (1 - a) + f[j, i + 1] * a) * (1 - b)
                    + (f[j + 1, i] * (1 - a) + f[j + 1, i + 1] * a) * b)
        ku = interp(u[k]) * 86400 / (111320 * np.cos(np.radians(y)))
        kv = interp(v[k]) * 86400 / 110540
        return ku, kv

    glon = np.arange(LON[0], LON[1] + D0 / 2, D0)
    glat = np.arange(LAT[0], LAT[1] + D0 / 2, D0)
    x, y = np.meshgrid(glon, glat)
    x0, y0 = x.copy(), y.copy()
    prev = np.full(x.shape, D0, dtype="float32")
    tau = np.zeros(x.shape)
    h = -STEP_H / 24.0
    for n in range(1, len(u)):
        k = len(u) - n
        k1x, k1y = vel(k, x, y)
        k2x, k2y = vel(k - 1, x + h * k1x, y + h * k1y)
        x = x + h * (k1x + k2x) / 2
        y = y + h * (k1y + k2y) / 2
        c = np.cos(np.radians(y))
        sep = np.zeros(x.shape, dtype="float32")   # plus grande distance aux voisins
        dh = np.hypot(np.diff(x, axis=1) * c[:, 1:], np.diff(y, axis=1))
        dv = np.hypot(np.diff(x, axis=0) * c[1:], np.diff(y, axis=0))
        for part, d in ((sep[:, 1:], dh), (sep[:, :-1], dh), (sep[1:], dv), (sep[:-1], dv)):
            np.maximum(part, d, out=part)
        new = (sep >= DF) & (tau == 0)
        frac = np.clip((DF - prev[new]) / np.maximum(sep[new] - prev[new], 1e-9), 0, 1)
        tau[new] = (n - 1 + frac) * STEP_H / 24.0
        prev = sep
    fsle = np.where(tau > 0, np.log(DF / D0) / np.where(tau > 0, np.maximum(tau, 0.125), 1), 0.0)
    ix = np.clip(np.round((x0 - lons[0]) / dx).astype(int), 0, nx - 1)
    iy = np.clip(np.round((y0 - lats[0]) / dy).astype(int), 0, ny - 1)
    fsle[~sea[iy, ix]] = np.nan
    return glon, glat, fsle

def main():
    import copernicusmarine
    today = dt.datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    start = today - dt.timedelta(days=DAYS)
    ds = copernicusmarine.open_dataset(
        dataset_id=DATASET, variables=["uo", "vo"],
        minimum_longitude=-4.5, maximum_longitude=10.8,
        minimum_latitude=34.3, maximum_latitude=41.5,
        start_datetime=start.isoformat(), end_datetime=today.isoformat(),
        minimum_depth=0, maximum_depth=2)
    ds = ds.isel(depth=0, time=slice(None, None, STEP_H)).load()
    u = ds.uo.transpose("time", "latitude", "longitude").values
    v = ds.vo.transpose("time", "latitude", "longitude").values
    glon, glat, f = compute(u, v, ds.longitude.values, ds.latitude.values)
    vmax = float(np.nanpercentile(f, 99.5)) or 1.0
    q = np.round(np.clip(np.nan_to_num(f) / vmax, 0, 1) * 254).astype("uint8")
    q[np.isnan(f)] = 255      # 255 = pas de mer
    out = {"date": str(ds.time.values[-1])[:10],
           "lon0": float(glon[0]), "lat0": float(glat[0]), "d": D0,
           "nx": len(glon), "ny": len(glat), "vmax": round(vmax, 3),
           "b": base64.b64encode(q.tobytes()).decode()}
    with open("docs/fsle_dz.json", "w") as fp:
        json.dump(out, fp, separators=(",", ":"))
    print("OK", out["date"], out["nx"], out["ny"], "max", np.nanmax(f))

if __name__ == "__main__":
    main()
