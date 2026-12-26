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
