import glob, json, os
import geopandas as gpd
from shapely.geometry import box
from shapely.ops import unary_union

BOX = (-2.6, 34.7, 9.0, 37.8)

shp = glob.glob("**/water_polygons.shp", recursive=True)[0]
print("shp:", shp)
gdf = gpd.read_file(shp, bbox=BOX)
print("polygons:", len(gdf))

geom = unary_union(list(gdf.geometry)).intersection(box(*BOX))

def rnd(coords):
    return [[round(x, 5), round(y, 5)] for x, y in coords]

for tol in (0.00007, 0.00015, 0.0003):
    g = geom.simplify(tol, preserve_topology=True)
    polys = list(g.geoms) if hasattr(g, "geoms") else [g]
    rings = []
    for p in polys:
        if p.geom_type != "Polygon":
            continue
        rings.append(rnd(p.exterior.coords))
        for h in p.interiors:
            rings.append(rnd(h.coords))
    out = json.dumps({"box": list(BOX), "rings": rings}, separators=(",", ":"))
    print("tol", tol, "rings", len(rings), "bytes", len(out))
    if len(out) < 4000000:
        break

with open("docs/water_dz.json", "w") as f:
    f.write(out)
print("done")
