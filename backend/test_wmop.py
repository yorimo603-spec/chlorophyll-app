import urllib.request

URL = ("https://thredds.socib.es/thredds/catalog/operational_models/"
       "oceanographical/hydrodynamics/wmop_surface/2026/12/catalog.xml")

for i in range(2):
    try:
        data = urllib.request.urlopen(URL, timeout=90).read().decode()
        print("REUSSI", len(data))
        print(data[-2500:])
        break
    except Exception as e:
        print("ECHEC", i + 1, e)
