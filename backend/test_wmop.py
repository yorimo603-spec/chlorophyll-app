"""Test : peut-on lire le modele WMOP (SOCIB, 2 km) depuis GitHub Actions ?"""
import urllib.request
import xml.etree.ElementTree as ET
from urllib.parse import urljoin

ROOT = "http://thredds.socib.es/thredds/catalog.xml"
DODS = "http://thredds.socib.es/thredds/dodsC/"
HREF = "{http://www.w3.org/1999/xlink}href"
KEYS = ("operational", "oceanograph", "hydrodynam", "wmop")

def crawl():
    todo, seen, found = [ROOT], set(), []
    while todo and len(seen) < 80:
        url = todo.pop(0)
        if url in seen:
            continue
        seen.add(url)
        try:
            xml = ET.fromstring(urllib.request.urlopen(url, timeout=60).read())
        except Exception as e:
            print("ERREUR catalogue", url, e)
            continue
        for el in xml.iter():
            tag = el.tag.split("}")[-1]
            if tag == "catalogRef":
                href = el.get(HREF, "")
                if any(k in href.lower() for k in KEYS):
                    nxt = urljoin(url, href)
                    # les annees anciennes d'abord ecartees
                    if not any(y in nxt for y in ("/201", "/2020", "/2021", "/2022", "/2023", "/2024", "/2025")):
                        todo.append(nxt)
            elif tag == "dataset" and "wmop" in el.get("urlPath", "").lower():
                found.append(el.get("urlPath"))
    print("Catalogues lus :", len(seen), "| jeux WMOP :", len(found))
    return found

def main():
    found = crawl()
    for p in found[:25] + found[-25:]:
        print("  ", p)
    if not found:
        raise SystemExit("Aucun jeu WMOP trouve")
    import xarray as xr
    best = [p for p in found if any(k in p.lower() for k in ("surface", "best", "latest", "agg"))]
    for path in (best[-4:] + found[-4:]):
        print("\n=== Essai :", path)
        try:
            ds = xr.open_dataset(DODS + path, decode_times=False)
            print(ds)
            for name in ("time", "ocean_time"):
                if name in ds:
                    print("temps :", ds[name].values[:2], ds[name].values[-2:], ds[name].attrs.get("units"))
        except Exception as e:
            print("ECHEC", e)

if __name__ == "__main__":
    main()
