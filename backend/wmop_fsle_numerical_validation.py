
"""WMOP FSLE Numerical and Spatial Validation.

Independent diagnostic test.
Does not modify production files.

Tests:
1. FSLE value distribution.
2. Zero / missing / non-finite values.
3. Spatial grid consistency.
4. Reproducibility: compute FSLE twice using identical inputs.
5. Input velocity missing-data statistics before and after preprocessing.
"""

import re
import csv
import time
import datetime as dt
import urllib.request
from pathlib import Path

import numpy as np
import xarray as xr

from fetch_fsle import compute
from fetch_fsle_wmop import regular_lat, fill


BASE = "https://thredds.socib.es/thredds"
PATH = "operational_models/oceanographical/hydrodynamics/wmop_surface"

MAX_FILES = 4
WINDOW_HOURS = 48
STEP_HOURS = 3
SAMPLES = WINDOW_HOURS // STEP_HOURS + 1

OUT = Path("wmop_fsle_validation_output")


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


def get_files():
    today = dt.datetime.now(dt.timezone.utc).date()

    months = {
        (today - dt.timedelta(days=n)).strftime("%Y/%m")
        for n in range(15)
    }

    files = {}

    for ym in sorted(months):
        url = f"{BASE}/catalog/{PATH}/{ym}/catalog.xml"
        print("Reading catalog:", ym)

        try:
            xml = retry(
                lambda: urllib.request.urlopen(
                    url, timeout=90
                ).read().decode()
            )
        except Exception as exc:
            print("WARNING: Catalog unavailable:", ym, exc)
            continue

        names = set(
            re.findall(
                r"roms_wmop_surface_(\d{8})\.nc",
                xml
            )
        )

        for name in names:
            day = dt.datetime.strptime(name, "%Y%m%d").date()

            if day <= today:
                files[day] = (
                    f"{BASE}/dodsC/{PATH}/{ym}/"
                    f"roms_wmop_surface_{name}.nc"
                )

    selected = sorted(files)[-MAX_FILES:]

    if len(selected) < 2:
        raise RuntimeError("Not enough WMOP forecast files")

    return [(day, files[day]) for day in selected]


def get_common_window(url_a, url_b):
    def load():
        with xr.open_dataset(url_a) as a, xr.open_dataset(url_b) as b:
            ta = a["ocean_time"].values.astype("datetime64[ns]")
            tb = b["ocean_time"].values.astype("datetime64[ns]")

            common = np.intersect1d(ta, tb)

            if len(common) < SAMPLES:
                raise RuntimeError(
                    f"Only {len(common)} common timestamps"
                )

            for end in range(len(common) - 1, SAMPLES - 2, -1):
                candidate = common[end - SAMPLES + 1:end + 1]

                if np.all(
                    np.diff(candidate)
                    == np.timedelta64(STEP_HOURS, "h")
                ):
                    return candidate

            raise RuntimeError(
                "No continuous 48-hour common window found"
            )

    return retry(load)


def load_velocity(url, timestamps, reference_lat=None, reference_lon=None):
    def load():
        with xr.open_dataset(url) as ds:
            all_times = ds["ocean_time"].values.astype("datetime64[ns]")

            indices = []

            for timestamp in timestamps:
                found = np.where(all_times == timestamp)[0]

                if len(found) != 1:
                    raise RuntimeError(
                        f"Missing or duplicated timestamp: {timestamp}"
                    )

                indices.append(int(found[0]))

            lat = np.asarray(ds["lat_uv"].values)
            lon = np.asarray(ds["lon_uv"].values)

            if lat.ndim != 1 or lon.ndim != 1:
                raise RuntimeError(
                    "Expected 1D lat_uv and lon_uv coordinates"
                )

            j = np.where((lat >= 34.89) & (lat <= 41.5))[0]
            i = np.where((lon >= -4.5) & (lon <= 9.21))[0]

            if len(j) < 2 or len(i) < 2:
                raise RuntimeError("Insufficient spatial grid")

            sub = ds[["u", "v"]].isel(
                ocean_time=indices,
                lat_uv=j,
                lon_uv=i
            ).load()

            u = sub["u"].transpose(
                "ocean_time", "lat_uv", "lon_uv"
            ).values.astype(np.float32)

            v = sub["v"].transpose(
                "ocean_time", "lat_uv", "lon_uv"
            ).values.astype(np.float32)

            source_lat = lat[j]
            source_lon = lon[i]

        if reference_lat is not None:
            if not np.allclose(
                source_lat, reference_lat, atol=1e-6
            ):
                raise RuntimeError("Source latitude grids differ")

            if not np.allclose(
                source_lon, reference_lon, atol=1e-6
            ):
                raise RuntimeError("Source longitude grids differ")

        raw_valid = np.isfinite(u) & np.isfinite(v)

        raw_total = raw_valid.size
        raw_valid_count = int(raw_valid.sum())

        new_lat = np.arange(
            source_lat[0], source_lat[-1], 0.018
        )

        # Same preprocessing used by the existing WMOP pipeline.
        u_regridded = regular_lat(u, source_lat, new_lat)
        v_regridded = regular_lat(v, source_lat, new_lat)

        before_fill = (
            np.isfinite(u_regridded)
            & np.isfinite(v_regridded)
        )

        u_processed = fill(u_regridded)
        v_processed = fill(v_regridded)

        after_fill = (
            np.isfinite(u_processed)
            & np.isfinite(v_processed)
        )

        input_stats = {
            "raw_cells": int(raw_total),
            "raw_valid": raw_valid_count,
            "raw_missing_percent": float(
                100 * (1 - raw_valid_count / raw_total)
            ),
            "regridded_valid_percent": float(
                100 * before_fill.mean()
            ),
            "post_fill_valid_percent": float(
                100 * after_fill.mean()
            ),
            "post_fill_shape": str(u_processed.shape),
        }

        if not after_fill.any():
            raise RuntimeError("No valid velocity cells after preprocessing")

        return (
            u_processed,
            v_processed,
            source_lon,
            new_lat,
            source_lat,
            input_stats,
        )

    return retry(load)


def run_compute(u, v, lon, lat):
    result = compute(u, v, lon, lat)

    if not isinstance(result, tuple) or len(result) != 3:
        raise RuntimeError(
            "Unexpected compute() output; expected (lon, lat, fsle)"
        )

    glon, glat, fsle = result

    return (
        np.asarray(glon),
        np.asarray(glat),
        np.asarray(fsle),
    )


def grid_check(lon_a, lat_a, lon_b, lat_b):
    if lon_a.shape != lon_b.shape:
        return False, "Longitude shapes differ"

    if lat_a.shape != lat_b.shape:
        return False, "Latitude shapes differ"

    if not np.allclose(lon_a, lon_b, equal_nan=True):
        return False, "Longitude coordinates differ"

    if not np.allclose(lat_a, lat_b, equal_nan=True):
        return False, "Latitude coordinates differ"

    return True, "Grid coordinates match"


def fsle_stats(values):
    values = np.asarray(values)
    flat = values.ravel()

    finite = np.isfinite(flat)
    valid = flat[finite]

    if valid.size == 0:
        raise RuntimeError("FSLE map has no finite values")

    positive = valid > 0
    zero = valid == 0
    negative = valid < 0

    percentiles = np.percentile(
        valid.astype(np.float64),
        [1, 50, 90, 95, 99]
    )

    unique_count = len(np.unique(valid))

    return {
        "shape": str(values.shape),
        "dtype": str(values.dtype),
        "total_cells": int(flat.size),
        "finite_cells": int(finite.sum()),
        "nan_cells": int(np.isnan(flat).sum()),
        "infinite_cells": int(np.isinf(flat).sum()),
        "zero_cells": int(zero.sum()),
        "positive_cells": int(positive.sum()),
        "negative_cells": int(negative.sum()),
        "zero_percent": float(100 * zero.mean()),
        "positive_percent": float(100 * positive.mean()),
        "negative_percent": float(100 * negative.mean()),
        "unique_finite_values": int(unique_count),
        "min": float(np.min(valid)),
        "p01": float(percentiles[0]),
        "median": float(percentiles[1]),
        "p90": float(percentiles[2]),
        "p95": float(percentiles[3]),
        "p99": float(percentiles[4]),
        "max": float(np.max(valid)),
    }


def repeat_metrics(a, b):
    if a.shape != b.shape:
        raise RuntimeError("Repeated FSLE output shapes differ")

    valid = np.isfinite(a) & np.isfinite(b)

    if not valid.any():
        raise RuntimeError("No common finite cells in repeated outputs")

    x = a[valid].astype(np.float64)
    y = b[valid].astype(np.float64)

    delta = np.abs(x - y)

    exact_equal = np.array_equal(a, b, equal_nan=True)

    return {
        "exact_equal": bool(exact_equal),
        "common_finite_cells": int(valid.sum()),
        "different_cells": int(np.count_nonzero(delta > 0)),
        "different_cells_percent": float(
            100 * np.mean(delta > 0)
        ),
        "mean_absolute_difference": float(np.mean(delta)),
        "max_absolute_difference": float(np.max(delta)),
    }


def write_csv(path, rows):
    if not rows:
        raise RuntimeError(f"No rows to write: {path}")

    fields = list(rows[0].keys())

    with open(path, "w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def main():
    OUT.mkdir(parents=True, exist_ok=True)

    files = get_files()

    print("\n===== WMOP FSLE NUMERICAL VALIDATION =====")
    print("FILES:", len(files))
    print("WINDOW:", WINDOW_HOURS, "hours")
    print("SAMPLES:", SAMPLES)

    map_rows = []
    repeat_rows = []
    input_rows = []

    for (day_a, url_a), (day_b, url_b) in zip(
        files[:-1], files[1:]
    ):
        print("\n========================================")
        print("PAIR:", day_a, "->", day_b)

        timestamps = get_common_window(url_a, url_b)

        print("WINDOW START:", timestamps[0])
        print("WINDOW END:", timestamps[-1])

        reference_lat = None
        reference_lon = None

        for cycle_name, cycle_day, url in [
            ("A", day_a, url_a),
            ("B", day_b, url_b),
        ]:
            print("\nCYCLE:", cycle_name, cycle_day)

            (
                u, v, lon, lat, source_lat, input_stats
            ) = load_velocity(
                url,
                timestamps,
                reference_lat,
                reference_lon,
            )

            if reference_lat is None:
                reference_lat = source_lat.copy()
                reference_lon = lon.copy()

            input_row = {
                "forecast": cycle_day.isoformat(),
                "pair": f"{day_a}_{day_b}",
                **input_stats,
            }

            input_rows.append(input_row)

            print("INPUT DATA:")
            for key, value in input_stats.items():
                print(f"  {key}: {value}")

            print("FSLE COMPUTE - FIRST RUN")
            lon1, lat1, fsle1 = run_compute(u, v, lon, lat)

            print("FSLE COMPUTE - SECOND RUN")
            lon2, lat2, fsle2 = run_compute(u, v, lon, lat)

            same_grid, grid_message = grid_check(
                lon1, lat1, lon2, lat2
            )

            if not same_grid:
                raise RuntimeError(
                    f"Repeated run spatial grid failure: {grid_message}"
                )

            metrics = repeat_metrics(fsle1, fsle2)
            stats = fsle_stats(fsle1)

            repeat_row = {
                "forecast": cycle_day.isoformat(),
                "pair": f"{day_a}_{day_b}",
                "grid_check": grid_message,
                **metrics,
            }

            repeat_rows.append(repeat_row)

            map_row = {
                "forecast": cycle_day.isoformat(),
                "pair": f"{day_a}_{day_b}",
                **stats,
            }

            map_rows.append(map_row)

            print("\nFSLE MAP STATISTICS:")
            for key, value in stats.items():
                print(f"  {key}: {value}")

            print("\nREPEATABILITY:")
            for key, value in metrics.items():
                print(f"  {key}: {value}")

            if not metrics["exact_equal"]:
                print(
                    "WARNING: Repeated FSLE calculations are not identical"
                )
            else:
                print("REPEATABILITY: EXACT MATCH")

            del u, v, fsle1, fsle2

    write_csv(
        OUT / "wmop_fsle_map_statistics.csv",
        map_rows,
    )

    write_csv(
        OUT / "wmop_fsle_repeatability.csv",
        repeat_rows,
    )

    write_csv(
        OUT / "wmop_fsle_input_quality.csv",
        input_rows,
    )

    print("\n===== FINAL VALIDATION SUMMARY =====")
    print("MAPS ANALYZED:", len(map_rows))
    print("REPEATED COMPUTATIONS:", len(repeat_rows))

    exact_count = sum(
        row["exact_equal"] for row in repeat_rows
    )

    print("EXACT REPEAT MATCHES:", exact_count)
    print("NON-IDENTICAL REPEATS:", len(repeat_rows) - exact_count)

    print("\nOUTPUT FILES:")
    print(OUT / "wmop_fsle_map_statistics.csv")
    print(OUT / "wmop_fsle_repeatability.csv")
    print(OUT / "wmop_fsle_input_quality.csv")

    print("\nSUCCESS: WMOP FSLE NUMERICAL VALIDATION COMPLETED")


if __name__ == "__main__":
    main()
