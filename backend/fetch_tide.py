import json, os
from datetime import datetime, timedelta, timezone
import numpy as np
import copernicusmarine

now = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0, tzinfo=None)
ds = copernicusmarine.open_dataset(
    dataset_id="cmems_mod_med_phy-ssh_anfc_4.2km-2D_PT1H-m",
    variables=["zos"],
    minimum_longitude=-2.4, maximum_longitude=8.9,
    minimum_latitude=35.0, maximum_latitude=37.8,
    start_datetime=(now - timedelta(days=1)).isoformat(),
    end_datetime=(now + timedelta(days=4)).isoformat(),
    username=os.environ["COPERNICUS_USERNAME"],
    password=os.environ["COPERNICUS_PASSWORD"],
)
z = ds["zos"].isel(latitude=slice(0, None, 4), longitude=slice(0, None, 4)).load()
times = [str(t)[:16] + "Z" for t in z.time.values]
points = []
for i, lat in enumerate(z.latitude.values):
    for j, lon in enumerate(z.longitude.values):
        v = z.values[:, i, j]
        if np.isfinite(v).all():
            cm = np.round((v - v.mean()) * 100, 1)
            points.append([round(float(lat), 3), round(float(lon), 3), [float(x) for x in cm]])
if not points:
    raise SystemExit("no data")
with open("docs/tide_dz.json", "w") as f:
    json.dump({"times": times, "points": points}, f, separators=(",", ":"))
print("points:", len(points), "hours:", len(times))
