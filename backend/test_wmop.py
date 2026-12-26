import re
import urllib.request
import xarray as xr

BASE = "https://thredds.socib.es/thredds"
PATH = "operational_models/oceanographical/hydrodynamics/wmop_surface/2026/12"

xml = urllib.request.urlopen(
    BASE + "/catalog/" + PATH + "/catalog.xml", timeout=90).read().decode()
files = sorted(set(re.findall(r"roms_wmop_surface_\d{8}\.nc", xml)))
print("NOMBRE DE FICHIERS:", len(files))
print("DERNIER FICHIER:", files[-1])

ds = xr.open_dataset(BASE + "/dodsC/" + PATH + "/" + files[-1])
print("DIMENSIONS:", dict(ds.sizes))
print("VARIABLES:", list(ds.variables))

for name in ds.variables:
    if name.lower().startswith(("lon", "lat")):
        v = ds[name].values
        print(name, "min", float(v.min()), "max", float(v.max()), v.shape)

for name in ds.variables:
    if "time" in name.lower():
        v = ds[name].values.ravel()
        print(name, v[0], "->", v[-1])

import numpy as np

print("\n===== TEMPORAL VALIDATION =====")

t = ds.ocean_time.values
hours = np.diff(t) / np.timedelta64(1, "h")

print("TIME STEPS:", np.unique(hours, return_counts=True))
print("FIRST 5 TIMES:", t[:5])
print("LAST 5 TIMES:", t[-5:])

print("\n===== VELOCITY VALIDATION =====")

for name in ["u", "v"]:
    a = ds[name]
    print("\nVARIABLE:", name)
    print("DIMENSIONS:", a.dims)
    print("SHAPE:", a.shape)

    sample = a.isel(ocean_time=0).values

    print("VALID CELLS:", np.isfinite(sample).sum())
    print("MISSING CELLS:", np.isnan(sample).sum())
    print("MIN:", np.nanmin(sample))
    print("MAX:", np.nanmax(sample))

print("\n===== GRID VALIDATION =====")

for name in ["lat_uv", "lon_uv"]:
    a = ds[name].values
    delta = np.diff(a)

    print("\n", name)
    print("MIN SPACING:", np.min(np.abs(delta)))
    print("MAX SPACING:", np.max(np.abs(delta)))
    print("MEAN SPACING:", np.mean(np.abs(delta)))
