"""FSLE (fronts / tourbillons) devant la cote algerienne -> docs/fsle_dz.json"""
import json, datetime as dt
import numpy as np

DATASET = "cmems_mod_med_phy-cur_anfc_4.2km-3D_PT1H-m"
D0 = 0.02        # distance initiale (degres)
DF = 0.20        # distance finale (degres)
DAYS = 10        # remontee dans le temps
STEP_H = 3       # pas de calcul (heures)
LON = (-2.4, 8.8)
LAT = (35.0, 39.0)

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
    tau = np.zeros(x.shape)
    h = -STEP_H / 24.0
    for n in range(1, len(u)):
        k = len(u) - n
        k1x, k1y = vel(k, x, y)
        k2x, k2y = vel(k - 1, x + h * k1x, y + h * k1y)
        x = x + h * (k1x + k2x) / 2
        y = y + h * (k1y + k2y) / 2
        c = np.cos(np.radians(y))
        far = np.zeros(x.shape, bool)
        for axis in (0, 1):
            d = np.hypot(np.diff(x, axis=axis) * (c[1:] if axis == 0 else c[:, 1:]),
                         np.diff(y, axis=axis))
            big = d >= DF
            if axis == 0:
                far[1:] |= big; far[:-1] |= big
            else:
                far[:, 1:] |= big; far[:, :-1] |= big
        tau[far & (tau == 0)] = n * STEP_H / 24.0
    fsle = np.where(tau > 0, np.log(DF / D0) / np.where(tau > 0, tau, 1), 0.0)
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
        minimum_latitude=34.8, maximum_latitude=40.5,
        start_datetime=start.isoformat(), end_datetime=today.isoformat(),
        minimum_depth=0, maximum_depth=2)
    ds = ds.isel(depth=0, time=slice(None, None, STEP_H)).load()
    u = ds.uo.transpose("time", "latitude", "longitude").values
    v = ds.vo.transpose("time", "latitude", "longitude").values
    glon, glat, f = compute(u, v, ds.longitude.values, ds.latitude.values)
    vals = [None if np.isnan(a) else round(float(a), 3) for a in f.ravel()]
    out = {"date": str(ds.time.values[-1])[:10],
           "lon0": float(glon[0]), "lat0": float(glat[0]), "d": D0,
           "nx": len(glon), "ny": len(glat), "v": vals}
    with open("docs/fsle_dz.json", "w") as fp:
        json.dump(out, fp, separators=(",", ":"))
    print("OK", out["date"], out["nx"], out["ny"], "max", np.nanmax(f))

if __name__ == "__main__":
    main()
