"""
WMOP V2 Grid Distance Audit
===========================

Independent geodesic grid-spacing audit for WMOP surface coordinates.
Uses Haversine distances between adjacent grid points.
Does not modify FSLE or fill missing velocity data.
"""

import datetime as dt
import re
import time
import urllib.request
from pathlib import Path

import numpy as np
import xarray as xr

BASE = "https://thredds.socib.es/thredds"
DATA_PATH = (
    "operational_models/oceanographical/"
    "hydrodynamics/wmop_surface"
)
OUT = Path("backend/wmop_v2_data_audit_output")
LON_MIN, LON_MAX = -4.5, 9.21
LAT_MIN, LAT_MAX = 34.89, 41.5
MAX_FILES = 3
EARTH_RADIUS_M = 6_371_000.0


def retry(fn, attempts=3):
    last_error = None
    for attempt in range(attempts):
        try:
            return fn()
        except Exception as exc:
            last_error = exc
            print(f"Attempt {attempt + 1}/{attempts} failed: {exc}")
            time.sleep(10)
    raise last_error


def discover_files():
    today = dt.datetime.now(dt.timezone.utc).date()
    months = {
        (today - dt.timedelta(days=n)).strftime("%Y/%m")
        for n in range(15)
    }
    files = {}

    for month in sorted(months):
        url = f"{BASE}/catalog/{DATA_PATH}/{month}/catalog.xml"
        try:
            xml = retry(
                lambda: urllib.request.urlopen(
                    url, timeout=90
                ).read().decode()
            )
        except Exception as exc:
            print("Catalog unavailable:", month, exc)
            continue

        names = set(re.findall(
            r"roms_wmop_surface_(\d{8})\.nc", xml
        ))
        for name in names:
            day = dt.datetime.strptime(name, "%Y%m%d").date()
            if day <= today:
                files[day] = (
                    f"{BASE}/dodsC/{DATA_PATH}/{month}/"
                    f"roms_wmop_surface_{name}.nc"
                )

    days = sorted(files)[-MAX_FILES:]
    if not days:
        raise RuntimeError("No WMOP files discovered.")
    return [(day, files[day]) for day in days]


def haversine_m(lon1, lat1, lon2, lat2):
    lon1, lat1, lon2, lat2 = [
        np.deg2rad(np.asarray(x, dtype=float))
        for x in (lon1, lat1, lon2, lat2)
    ]
    dlon = lon2 - lon1
    dlat = lat2 - lat1
    a = (
        np.sin(dlat / 2.0) ** 2
        + np.cos(lat1) * np.cos(lat2)
        * np.sin(dlon / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_M * np.arcsin(
        np.sqrt(np.clip(a, 0.0, 1.0))
    )


def summarize(distances):
    values = np.asarray(distances, dtype=float)
    values = values[np.isfinite(values) & (values > 0)]
    if values.size == 0:
        raise RuntimeError("No valid neighbor distances found.")

    mean = float(np.mean(values))
    return {
        "count": int(values.size),
        "minimum_m": float(np.min(values)),
        "p01_m": float(np.percentile(values, 1)),
        "median_m": float(np.median(values)),
        "mean_m": mean,
        "p99_m": float(np.percentile(values, 99)),
        "maximum_m": float(np.max(values)),
        "std_m": float(np.std(values)),
        "coefficient_of_variation_percent": float(
            100.0 * np.std(values) / mean
        ),
    }


def inspect(day, url):
    def load():
        with xr.open_dataset(url) as ds:
            for name in ("lat_uv", "lon_uv"):
                if name not in ds:
                    raise RuntimeError(f"Missing coordinate: {name}")

            lat = np.asarray(ds["lat_uv"].values, dtype=float)
            lon = np.asarray(ds["lon_uv"].values, dtype=float)

            if lat.ndim != 1 or lon.ndim != 1:
                raise RuntimeError(
                    "Coordinates are not 1-D: "
                    f"lat shape={lat.shape}, lon shape={lon.shape}. "
                    "This requires a curvilinear-grid distance method."
                )

            jj = np.where(
                (lat >= LAT_MIN) & (lat <= LAT_MAX)
            )[0]
            ii = np.where(
                (lon >= LON_MIN) & (lon <= LON_MAX)
            )[0]

            if len(jj) < 2 or len(ii) < 2:
                raise RuntimeError("Insufficient coordinate coverage.")
            return lat[jj], lon[ii]

    lat, lon = retry(load)

    # East-west distances, evaluated at every selected latitude.
    lon1 = np.broadcast_to(
        lon[:-1][None, :], (len(lat), len(lon) - 1)
    )
    lon2 = np.broadcast_to(
        lon[1:][None, :], (len(lat), len(lon) - 1)
    )
    lat_ew = np.broadcast_to(lat[:, None], lon1.shape)
    east_west = haversine_m(lon1, lat_ew, lon2, lat_ew)

    # North-south distances, evaluated at every selected longitude.
    lat1 = np.broadcast_to(
        lat[:-1, None], (len(lat) - 1, len(lon))
    )
    lat2 = np.broadcast_to(
        lat[1:, None], (len(lat) - 1, len(lon))
    )
    lon_ns = np.broadcast_to(lon[None, :], lat1.shape)
    north_south = haversine_m(lon_ns, lat1, lon_ns, lat2)

    return {
        "date": day.isoformat(),
        "coordinate_shape": f"lat={lat.shape}, lon={lon.shape}",
        "longitude_bounds_deg": [float(lon[0]), float(lon[-1])],
        "latitude_bounds_deg": [float(lat[0]), float(lat[-1])],
        "longitude_monotonic": bool(
            np.all(np.diff(lon) > 0)
            or np.all(np.diff(lon) < 0)
        ),
        "latitude_monotonic": bool(
            np.all(np.diff(lat) > 0)
            or np.all(np.diff(lat) < 0)
        ),
        "east_west_neighbor_distance": summarize(east_west),
        "north_south_neighbor_distance": summarize(north_south),
        "combined_horizontal_spacing": summarize(
            np.concatenate([east_west.ravel(), north_south.ravel()])
        ),
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    results = [
        inspect(day, url) for day, url in discover_files()
    ]

    report = OUT / "wmop_v2_grid_distance_audit.txt"
    with report.open("w", encoding="utf-8") as f:
        f.write("WMOP V2 GEODESIC GRID DISTANCE AUDIT\n")
        f.write("====================================\n")
        f.write(
            "Haversine distances; Earth radius = 6,371,000 m.\n"
            "These are coordinate-neighbor distances, "
            "not model accuracy estimates.\n"
        )
        for item in results:
            f.write(f"\nDATE: {item['date']}\n")
            for key, value in item.items():
                f.write(f"{key}: {value}\n")

    for item in results:
        print("\n--- GRID DISTANCE RESULTS ---")
        for key, value in item.items():
            print(f"{key}: {value}")

    print("\nGRID DISTANCE AUDIT COMPLETED")
    print("Report:", report)


if __name__ == "__main__":
    main()
