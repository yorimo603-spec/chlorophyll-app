# Test: list NOAA CoastWatch chlorophyll datasets that cover the whole Mediterranean (changes nothing in the app)
import csv
import io
import urllib.request

BASE = "https://coastwatch.noaa.gov/erddap"
COLS = "datasetID,title,minLongitude,maxLongitude,minLatitude,maxLatitude,minTime,maxTime"
url = BASE + "/tabledap/allDatasets.csv?" + COLS
raw = urllib.request.urlopen(url, timeout=120).read().decode("utf-8")

# Whole Mediterranean box
LON_MIN, LON_MAX = -5.5, 36.0
LAT_MIN, LAT_MAX = 30.5, 45.5


def f(x):
    try:
        return float(x)
    except Exception:
        return None


found = 0
for row in csv.DictReader(io.StringIO(raw)):
    title = (row.get("title") or "")
    t = title.lower()
    if "chlor" not in t:
        continue
    if not ("viirs" in t or "olci" in t or "sentinel" in t):
        continue
    a, b = f(row["minLongitude"]), f(row["maxLongitude"])
    c, d = f(row["minLatitude"]), f(row["maxLatitude"])
    if None in (a, b, c, d):
        continue
    if a <= LON_MAX and b >= LON_MIN and c <= LAT_MAX and d >= LAT_MIN:
        found += 1
        print("ID:", row["datasetID"])
        print("  title:", title)
        print("  lon:", a, "->", b, " lat:", c, "->", d)
        print("  time:", row["minTime"], "->", row["maxTime"])

print("TOTAL FOUND:", found)
