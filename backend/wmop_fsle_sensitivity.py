
"""WMOP FSLE Sensitivity Analysis.

Compares FSLE maps generated from consecutive WMOP forecast cycles
using identical valid times and the existing production compute() function.

This measures map sensitivity to forecast-cycle updates,
not the true accuracy of FSLE.
"""

import re
import csv
import time
import datetime as dt
import urllib.request
from pathlib import Path

import numpy as np
import xarray as xr

from fetch_fsle import compute, STEP_H
from fetch_fsle_wmop import regular_lat, fill


BASE = "https://thredds.socib.es/thredds"
PATH = "operational_models/oceanographical/hydrodynamics/wmop_surface"

MAX_FILES = 4
WINDOW_HOURS = 48
EXPECTED_STEP = 3
SAMPLES = WINDOW_HOURS // EXPECTED_STEP + 1

OUT = Path("wmop_fsle_sensitivity_output")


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


def list_files():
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
                lambda: urllib.request.urlopen(url, timeout=90)
                .read().decode()
            )
        except Exception as exc:
            print("WARNING: Catalog unavailable:", ym, exc)
            continue

        names = set(
            re.findall(r"roms_wmop_surface_(\d{8})\.nc", xml)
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


def read_common_times(url_a, url_b):
    with xr.open_dataset(url_a) as a, xr.open_dataset(url_b) as b:
        ta = a["ocean_time"].values.astype("datetime64[ns]")
        tb = b["ocean_time"].values.astype("datetime64[ns]")

        common = np.intersect1d(ta, tb)

        if len(common) < SAMPLES:
            raise RuntimeError(
                f"Only {len(common)} common timestamps; "
                f"{SAMPLES} required"
            )

        # Find the latest contiguous 48-hour window.
        chosen = None

        for end in range(len(common) - 1, SAMPLES - 2, -1):
            candidate = common[end - SAMPLES + 1:end + 1]

            intervals = np.diff(candidate)

            if np.all(
                intervals == np.timedelta64(EXPECTED_STEP, "h")
            ):
                chosen = candidate
                break

        if chosen is None:
            raise RuntimeError(
                "No continuous 48-hour common time window found"
            )

        return chosen


def prepare_cycle(url, timestamps, reference_lat=None, reference_lon=None):
    def load():
        with xr.open_dataset(url) as ds:
            all_times = ds["ocean_time"].values.astype("datetime64[ns]")

            indices = []

            for timestamp in timestamps:
                found = np.where(all_times == timestamp)[0]

                if len(found) != 1:
                    raise RuntimeError(
                        f"Timestamp missing or duplicated: {timestamp}"
                    )

                indices.append(int(found[0]))

            lat = np.asarray(ds["lat_uv"].values)
            lon = np.asarray(ds["lon_uv"].values)

            if lat.ndim != 1 or lon.ndim != 1:
                raise RuntimeError(
                    "Expected one-dimensional WMOP coordinates"
                )

            # Keep the same geographical input range as current WMOP code.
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
            ).values

            v = sub["v"].transpose(
                "ocean_time", "lat_uv", "lon_uv"
            ).values

            source_lat = lat[j]
            source_lon = lon[i]

        if len(u) != SAMPLES or len(v) != SAMPLES:
            raise RuntimeError("Incorrect number of velocity samples")

        if reference_lat is not None:
            if not np.allclose(
                source_lat, reference_lat, atol=1e-6
            ):
                raise RuntimeError("WMOP latitude grids differ")

            if not np.allclose(
                source_lon, reference_lon, atol=1e-6
            ):
                raise RuntimeError("WMOP longitude grids differ")

        new_lat = np.arange(
            source_lat[0], source_lat[-1], 0.018
        )

        # Same preprocessing as the existing WMOP pipeline.
        u = fill(regular_lat(u, source_lat, new_lat))
        v = fill(regular_lat(v, source_lat, new_lat))

        if not np.isfinite(u).any() or not np.isfinite(v).any():
            raise RuntimeError("No valid velocity data after preprocessing")

        return u, v, source_lon, new_lat, source_lat

    return retry(load)


def map_metrics(a, b):
    valid = np.isfinite(a) & np.isfinite(b)

    if valid.sum() < 100:
        raise RuntimeError("Too few common valid FSLE cells")

    x = a[valid].astype(np.float64)
    y = b[valid].astype(np.float64)

    delta = np.abs(x - y)

    rmse = float(np.sqrt(np.mean((x - y) ** 2)))
    mae = float(np.mean(delta))

    if np.std(x) > 0 and np.std(y) > 0:
        correlation = float(np.corrcoef(x, y)[0, 1])
    else:
        correlation = float("nan")

    # Compare the highest 10% of positive FSLE values.
    positive_a = x[x > 0]
    positive_b = y[y > 0]

    if len(positive_a) and len(positive_b):
        threshold_a = np.percentile(positive_a, 90)
        threshold_b = np.percentile(positive_b, 90)

        hot_a = valid & (a > 0) & (a >= threshold_a)
        hot_b = valid & (b > 0) & (b >= threshold_b)

        intersection = np.count_nonzero(hot_a & hot_b)
        union = np.count_nonzero(hot_a | hot_b)

        jaccard = intersection / union if union else float("nan")
    else:
        jaccard = float("nan")

    return {
        "valid_cells": int(valid.sum()),
        "mean_absolute_difference": mae,
        "rmse": rmse,
        "correlation": correlation,
        "hotspot_jaccard": float(jaccard),
        "median_fsle_a": float(np.median(x)),
        "median_fsle_b": float(np.median(y)),
        "p95_fsle_a": float(np.percentile(x, 95)),
        "p95_fsle_b": float(np.percentile(y, 95)),
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)

    files = list_files()

    print("\n===== WMOP FSLE SENSITIVITY ANALYSIS =====")
    print("FILES:", len(files))
    print("SAMPLES PER WINDOW:", SAMPLES)
    print("WINDOW HOURS:", WINDOW_HOURS)

    rows = []

    reference_lat = None
    reference_lon = None

    for (day_a, url_a), (day_b, url_b) in zip(
        files[:-1], files[1:]
    ):
        print("\n----------------------------------------")
        print("FORECAST A:", day_a)
        print("FORECAST B:", day_b)

        timestamps = read_common_times(url_a, url_b)

        print("COMMON WINDOW:")
        print("START:", timestamps[0])
        print("END:", timestamps[-1])
        print("SAMPLES:", len(timestamps))

        ua, va, lon_a, lat_a, source_lat_a = prepare_cycle(
            url_a, timestamps, reference_lat, reference_lon
        )

        if reference_lat is None:
            reference_lat = source_lat_a.copy()
            reference_lon = lon_a.copy()

        ub, vb, lon_b, lat_b, _ = prepare_cycle(
            url_b, timestamps, reference_lat, reference_lon
        )

        if not np.allclose(lon_a, lon_b, atol=1e-8):
            raise RuntimeError("Longitude grids differ")

        if not np.allclose(lat_a, lat_b, atol=1e-8):
            raise RuntimeError("FSLE latitude grids differ")

        print("Computing FSLE for forecast A...")
        glon_a, glat_a, fsle_a = compute(
            ua, va, lon_a, lat_a
        )

        print("Computing FSLE for forecast B...")
        glon_b, glat_b, fsle_b = compute(
            ub, vb, lon_b, lat_b
        )

        if not np.allclose(glon_a, glon_b):
            raise RuntimeError("FSLE longitude output grids differ")

        if not np.allclose(glat_a, glat_b):
            raise RuntimeError("FSLE latitude output grids differ")

        metrics = map_metrics(fsle_a, fsle_b)

        row = {
            "forecast_a": day_a.isoformat(),
            "forecast_b": day_b.isoformat(),
            "window_start": str(timestamps[0]),
            "window_end": str(timestamps[-1]),
            "samples": len(timestamps),
            **metrics,
        }

        rows.append(row)

        print("\nPAIR RESULTS")

        for key, value in metrics.items():
            print(f"{key}: {value}")

        print("PAIR SUCCESS")

    if not rows:
        raise RuntimeError("No FSLE comparisons were completed")

    output = OUT / "wmop_fsle_sensitivity.csv"

    with open(output, "w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(
            file,
            fieldnames=list(rows[0].keys())
        )
        writer.writeheader()
        writer.writerows(rows)

    print("\n===== FINAL SUMMARY =====")
    print("PAIRS TESTED:", len(rows))

    for row in rows:
        print(
            row["forecast_a"],
            "->",
            row["forecast_b"],
            "CORRELATION=",
            f'{row["correlation"]:.4f}',
            "HOTSPOT JACCARD=",
            f'{row["hotspot_jaccard"]:.4f}',
            "RMSE=",
            f'{row["rmse"]:.6f}',
        )

    print("\nOUTPUT:")
    print(output)
    print("\nSUCCESS: WMOP FSLE SENSITIVITY COMPLETED")


if __name__ == "__main__":
    main()
