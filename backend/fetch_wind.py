import json, time, urllib.request

LON0, LON1, LAT0, LAT1, STEP = -10.0, 38.0, 19.0, 46.0, 1.5
HOURS, TIME_STEP, BATCH = 72, 6, 50

lons, x = [], LON0
while x <= LON1:
    lons.append(round(x, 2)); x += STEP
lats, y = [], LAT0
while y <= LAT1:
    lats.append(round(y, 2)); y += STEP
pts = [(la, lo) for la in lats for lo in lons]

def get(url):
    for i in range(5):
        try:
            return json.load(urllib.request.urlopen(url, timeout=60))
        except Exception as e:
            print("retry", e); time.sleep(20 * (i + 1))
    raise SystemExit("failed")

out, times = [], None
for i in range(0, len(pts), BATCH):
    b = pts[i:i + BATCH]
    url = ("https://api.open-meteo.com/v1/forecast?latitude="
           + ",".join(str(p[0]) for p in b)
           + "&longitude=" + ",".join(str(p[1]) for p in b)
           + "&hourly=wind_speed_10m,wind_direction_10m,pressure_msl"
           + "&wind_speed_unit=kn&forecast_days=4&timezone=UTC")
    d = get(url)
    if isinstance(d, dict):
        d = [d]
    for (la, lo), r in zip(b, d):
        h = r["hourly"]
        n = HOURS + 1
        if times is None:
            times = h["time"][0:n:TIME_STEP]
        out.append({"lat": la, "lon": lo,
                    "s": [round(v, 1) for v in h["wind_speed_10m"][0:n:TIME_STEP]],
                    "d": [round(v) for v in h["wind_direction_10m"][0:n:TIME_STEP]],
                    "p": [round(v, 1) for v in h["pressure_msl"][0:n:TIME_STEP]]})
    time.sleep(6)

json.dump({"times": times, "lons": lons, "lats": lats, "points": out},
          open("docs/wind_latest.json", "w"), separators=(",", ":"))
print("ok", len(out))
