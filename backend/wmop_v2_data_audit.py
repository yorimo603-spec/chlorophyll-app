
"""
WMOP V2 Raw Data Audit
======================

Independent audit of raw WMOP surface-current data.
Does not modify production files or calculate FSLE.

Checks:
1. Geographic coverage.
2. Grid spacing and regularity.
3. Time coordinate consistency.
4. Missing and non-finite velocity values.
5. Original ocean/land mask.
6. Current velocity ranges.

Output:
backend/wmop_v2_data_audit_output/
"""

import re
import time
import datetime as dt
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

# Broad region covering the Algerian coast and nearby waters.
LON_MIN = -4.5
LON_MAX = 9.21
LAT_MIN = 34.89
LAT_MAX = 41.5

# Audit the latest available daily files.
MAX_FILES = 3


def retry(fn, attempts=3):
    last_error = None

    for attempt in range(attempts):
        try:
            return fn()
        except Exception as exc:
            last_error = exc
            print(
                f"Attempt {attempt + 1}/{attempts} failed: {exc}"
            )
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
        url = (
            f"{BASE}/catalog/{DATA_PATH}/"
            f"{month}/catalog.xml"
        )

        print("Reading catalog:", month)

        try:
            xml = retry(
                lambda: urllib.request.urlopen(
                    url, timeout=90
                ).read().decode()
            )
        except Exception as exc:
            print("Catalog unavailable:", exc)
            continue

        names = set(
            re.findall(
                r"roms_wmop_surface_(\d{8})\.nc",
                xml
            )
        )

        for name in names:
            day = dt.datetime.strptime(
                name, "%Y%m%d"
            ).date()

            if day <= today:
                files[day] = (
                    f"{BASE}/dodsC/{DATA_PATH}/"
                    f"{month}/roms_wmop_surface_{name}.nc"
                )

    selected_days = sorted(files)[-MAX_FILES:]

    if not selected_days:
        raise RuntimeError("No WMOP files discovered.")

    return [
        (day, files[day])
        for day in selected_days
    ]


def coordinate_spacing(values):
    values = np.asarray(values, dtype=float)

    differences = np.diff(values)
    absolute = np.abs(differences)

    return {
        "minimum": float(np.min(absolute)),
        "median": float(np.median(absolute)),
        "maximum": float(np.max(absolute)),
        "irregularity_percent": float(
            100 * np.std(absolute)
            / np.mean(absolute)
        ),
    }


def inspect_file(day, url):
    print("\n================================")
    print("FILE DATE:", day)
    print("URL:", url)

    def load():
        with xr.open_dataset(url) as ds:

            required = [
                "ocean_time",
                "lat_uv",
                "lon_uv",
                "u",
                "v",
            ]

            missing = [
                name for name in required
                if name not in ds
            ]

            if missing:
                raise RuntimeError(
                    f"Missing variables: {missing}"
                )

            times = np.asarray(
                ds["ocean_time"].values
            )

            lat = np.asarray(
                ds["lat_uv"].values
            )

            lon = np.asarray(
                ds["lon_uv"].values
            )

            if times.ndim != 1:
                raise RuntimeError(
                    "ocean_time is not one-dimensional."
                )

            if lat.ndim != 1 or lon.ndim != 1:
                raise RuntimeError(
                    "Expected one-dimensional lat_uv/lon_uv."
                )

            j = np.where(
                (lat >= LAT_MIN)
                & (lat <= LAT_MAX)
            )[0]

            i = np.where(
                (lon >= LON_MIN)
                & (lon <= LON_MAX)
            )[0]

            if len(j) < 2 or len(i) < 2:
                raise RuntimeError(
                    "Insufficient grid coverage."
                )

            subset = ds[["u", "v"]].isel(
                ocean_time=slice(None),
                lat_uv=j,
                lon_uv=i,
            ).load()

            u = subset["u"].transpose(
                "ocean_time",
                "lat_uv",
                "lon_uv",
            ).values.astype(np.float64)

            v = subset["v"].transpose(
                "ocean_time",
                "lat_uv",
                "lon_uv",
            ).values.astype(np.float64)

            return (
                times,
                lat[j],
                lon[i],
                u,
                v,
            )

    times, lat, lon, u, v = retry(load)

    if u.shape != v.shape:
        raise RuntimeError(
            "U and V arrays have different shapes."
        )

    if u.ndim != 3:
        raise RuntimeError(
            "Velocity arrays must have 3 dimensions."
        )

    if u.shape[0] != len(times):
        raise RuntimeError(
            "Time dimension does not match velocity arrays."
        )

    # Time diagnostics.
    time_ns = times.astype("datetime64[ns]")
    time_diffs = np.diff(time_ns)

    if len(time_diffs):
        time_hours = (
            time_diffs
            / np.timedelta64(1, "h")
        ).astype(float)

        time_stats = {
            "time_samples": int(len(times)),
            "time_start": str(time_ns[0]),
            "time_end": str(time_ns[-1]),
            "minimum_interval_hours": float(
                np.min(time_hours)
            ),
            "median_interval_hours": float(
                np.median(time_hours)
            ),
            "maximum_interval_hours": float(
                np.max(time_hours)
            ),
            "strictly_increasing": bool(
                np.all(time_diffs > np.timedelta64(0, "ns"))
            ),
        }
    else:
        time_stats = {
            "time_samples": int(len(times)),
            "time_start": str(time_ns[0]),
            "time_end": str(time_ns[-1]),
            "strictly_increasing": None,
        }

    # Coordinate diagnostics.
    lon_stats = coordinate_spacing(lon)
    lat_stats = coordinate_spacing(lat)

    # Raw velocity validity.
    valid_u = np.isfinite(u)
    valid_v = np.isfinite(v)
    valid_pair = valid_u & valid_v

    total = int(u.size)
    valid_count = int(valid_pair.sum())

    # A cell is considered ocean only when both components
    # are finite at the selected time.
    ocean_mask = valid_pair[-1]

    ocean_cells = int(ocean_mask.sum())
    land_or_missing_cells = int(
        ocean_mask.size - ocean_cells
    )

    def velocity_stats(array):
        finite = array[np.isfinite(array)]

        if finite.size == 0:
            return {
                "count": 0,
                "minimum": None,
                "median": None,
                "maximum": None,
                "p01": None,
                "p99": None,
            }

        return {
            "count": int(finite.size),
            "minimum": float(np.min(finite)),
            "median": float(np.median(finite)),
            "maximum": float(np.max(finite)),
            "p01": float(np.percentile(finite, 1)),
            "p99": float(np.percentile(finite, 99)),
        }

    result = {
        "date": day.isoformat(),
        "grid_shape": str(u.shape),
        "longitude_range": (
            float(lon[0]),
            float(lon[-1]),
        ),
        "latitude_range": (
            float(lat[0]),
            float(lat[-1]),
        ),
        "longitude_spacing_degrees": lon_stats,
        "latitude_spacing_degrees": lat_stats,
        "total_velocity_values": total,
        "valid_u_percent": float(
            100 * valid_u.mean()
        ),
        "valid_v_percent": float(
            100 * valid_v.mean()
        ),
        "valid_u_v_pairs_percent": float(
            100 * valid_pair.mean()
        ),
        "missing_pair_percent": float(
            100 * (1 - valid_pair.mean())
        ),
        "final_ocean_cells": ocean_cells,
        "final_land_or_missing_cells": (
            land_or_missing_cells
        ),
        "final_ocean_percent": float(
            100 * ocean_mask.mean()
        ),
        "u_statistics_m_per_s": velocity_stats(u),
        "v_statistics_m_per_s": velocity_stats(v),
        **time_stats,
    }

    return result


def main():
    OUT.mkdir(
        parents=True,
        exist_ok=True,
    )

    files = discover_files()

    print("\nWMOP V2 RAW DATA AUDIT")
    print("Files selected:", len(files))

    results = []

    for day, url in files:
        result = inspect_file(day, url)
        results.append(result)

        print("\n--- AUDIT RESULTS ---")

        for key, value in result.items():
            print(f"{key}: {value}")

    report = OUT / "wmop_v2_data_audit.txt"

    with open(
        report,
        "w",
        encoding="utf-8",
    ) as file:

        file.write(
            "WMOP V2 RAW DATA AUDIT\n"
            "======================\n\n"
        )

        for result in results:
            file.write(
                f"\nDATE: {result['date']}\n"
            )

            for key, value in result.items():
                file.write(
                    f"{key}: {value}\n"
                )

    print("\n==============================")
    print("AUDIT COMPLETED")
    print("Files inspected:", len(results))
    print("Report:", report)
    print("==============================")


if __name__ == "__main__":
    main()
