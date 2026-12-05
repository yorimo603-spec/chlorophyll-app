import csv, io, urllib.request, datetime

SERVERS = [
    "https://coastwatch.noaa.gov/erddap",
    "https://upwell.pfeg.noaa.gov/erddap",
]
COLS = "datasetID,title,minTime,maxTime,minLongitude,maxLongitude,minLatitude,maxLatitude"
now = datetime.datetime.utcnow()
lines = ["Now UTC: " + now.strftime("%Y-%m-%d %H:%M"), ""]

def parse(t):
    for f in ("%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%d"):
        try:
            return datetime.datetime.strptime(t, f)
        except Exception:
            pass
    return None

def num(x):
    try:
        return float(x)
    except Exception:
        return None

for s in SERVERS:
    lines.append("== " + s)
    try:
        url = s + "/tabledap/allDatasets.csv?" + COLS
        data = urllib.request.urlopen(url, timeout=120).read().decode("utf-8", "ignore")
    except Exception as e:
        lines.append("ERROR: " + str(e))
        lines.append("")
        continue
    rows = list(csv.DictReader(io.StringIO(data)))
    found = []
    for r in rows[1:]:
        title = (r.get("title") or "").lower()
        if "chlorophyll" not in title and "chl" not in title:
            continue
        mx = parse(r.get("maxTime") or "")
        if mx is None:
            continue
        lo1, lo2 = num(r["minLongitude"]), num(r["maxLongitude"])
        la1, la2 = num(r["minLatitude"]), num(r["maxLatitude"])
        if None in (lo1, lo2, la1, la2):
            continue
        if not (lo1 <= 3 <= lo2 and la1 <= 36 <= la2):
            continue
        age = (now - mx).total_seconds() / 3600.0
        if age > 24 * 15:
            continue
        found.append((age, r["datasetID"], r["title"][:70], r["maxTime"]))
    found.sort()
    for age, i, t, m in found:
        lines.append("%6.1f h | %s | %s | last=%s" % (age, i, t, m))
    if not found:
        lines.append("nothing found")
    lines.append("")

text = "\n".join(lines)
print(text)
open("docs/fresh_report.txt", "w", encoding="utf-8").write(text)
