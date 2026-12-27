"""WMOP spatial forecast-difference analysis.

Compares consecutive forecast files at identical valid times.
Creates spatial hotspot CSV and lead-time summary CSV.
"""

import re
import csv
import urllib.request
import datetime as dt
from pathlib import Path

import numpy as np
import xarray as xr

BASE = "https://thredds.socib.es/thredds"
PATH = "operational_models/oceanographical/hydrodynamics/wmop_surface"

MAX_FILES = 10
OUT = Path("wmop_spatial_output")

# Approximate study window used for the Algerian Mediterranean region.
ALG_LON_MIN, ALG_LON_MAX = -2.4, 8.8
ALG_LAT_MIN, ALG_LAT_MAX = 35.0, 40.0


def get_files():
    today = dt.datetime.now(dt.timezone.utc).date()
    months = {
        (today - dt.timedelta(days=n)).strftime("%Y/%m")
        for n in range(40)
    }

    files = {}

    for ym in sorted(months):
        url = f"{BASE}/catalog/{PATH}/{ym}/catalog.xml"
        print("Reading catalog:", ym)

        xml = urllib.request.urlopen(url, timeout=90).read().decode()

        for name in set(re.findall(
            r"roms_wmop_surface_(\d{8})\.nc", xml
        )):
            day = dt.datetime.strptime(name, "%Y%m%d").date()

            if day <= today:
                files[day] = (
                    f"{BASE}/dodsC/{PATH}/{ym}/"
                    f"roms_wmop_surface_{name}.nc"
                )

    selected = sorted(files)[-MAX_FILES:]

    if len(selected) < 2:
        raise RuntimeError("Not enough WMOP files")

    return [(day, files[day]) for day in selected]


def stats(values):
    values = np.asarray(values, dtype=np.float64)
    values = values[np.isfinite(values)]

    if values.size == 0:
        return None

    return {
        "n": int(values.size),
        "median": float(np.median(values)),
        "p95": float(np.percentile(values, 95)),
        "p99": float(np.percentile(values, 99)),
        "max": float(np.max(values)),
        "gt_05": int(np.count_nonzero(values > 0.5)),
        "gt_10": int(np.count_nonzero(values > 1.0)),
    }


def print_stats(label, values):
    s = stats(values)

    if s is None:
        print(label, ": NO DATA")
        return

    print(
        f"{label}: N={s['n']} "
        f"MEDIAN={s['median']:.4f} "
        f"P95={s['p95']:.4f} "
        f"P99={s['p99']:.4f} "
        f"MAX={s['max']:.4f} "
        f">0.5={s['gt_05']} "
        f">1.0={s['gt_10']}"
    )


def main():
    OUT.mkdir(exist_ok=True)

    files = get_files()

    print("\n===== WMOP SPATIAL ERROR ANALYSIS =====")
    print("FILES:", len(files))
    print("FIRST:", files[0][0])
    print("LAST:", files[-1][0])

    global_values = []
    algeria_values = []
    lead_values = {
        "0-24h": [],
        "24-48h": [],
        "48-72h": [],
        "over-72h": [],
    }

    grid_sum = None
    grid_max = None
    grid_count = None
    grid_gt05 = None
    grid_gt10 = None
    lat_grid = None
    lon_grid = None

    pairs_tested = 0
    comparisons = 0

    for (day_a, url_a), (day_b, url_b) in zip(
        files[:-1], files[1:]
    ):
        gap = (day_b - day_a).days

        print("\n====================================")
        print("FORECAST A:", day_a)
        print("FORECAST B:", day_b)
        print("FILE DATE GAP:", gap, "days")

        if gap > 1:
            print("WARNING: Missing daily file between these cycles")

        with xr.open_dataset(url_a) as a, xr.open_dataset(url_b) as b:

            ta = a.ocean_time.values.astype("datetime64[ns]")
            tb = b.ocean_time.values.astype("datetime64[ns]")

            common_times = np.intersect1d(ta, tb)

            if len(common_times) == 0:
                print("NO COMMON VALID TIMES")
                continue

            lata = np.asarray(a.lat_uv.values)
            lona = np.asarray(a.lon_uv.values)
            latb = np.asarray(b.lat_uv.values)
            lonb = np.asarray(b.lon_uv.values)

            if not np.allclose(lata, latb, equal_nan=True):
                raise RuntimeError("Latitude grids differ")

            if not np.allclose(lona, lonb, equal_nan=True):
                raise RuntimeError("Longitude grids differ")

            if grid_sum is None:
                lat_grid = lata.copy()
                lon_grid = lona.copy()
                shape = lata.shape

                grid_sum = np.zeros(shape, dtype=np.float64)
                grid_max = np.zeros(shape, dtype=np.float32)
                grid_count = np.zeros(shape, dtype=np.uint32)
                grid_gt05 = np.zeros(shape, dtype=np.uint32)
                grid_gt10 = np.zeros(shape, dtype=np.uint32)

            pair_values = []

            for timestamp in common_times:
                ia = int(np.where(ta == timestamp)[0][0])
                ib = int(np.where(tb == timestamp)[0][0])

                ua = a.u.isel(ocean_time=ia).values
                va = a.v.isel(ocean_time=ia).values
                ub = b.u.isel(ocean_time=ib).values
                vb = b.v.isel(ocean_time=ib).values

                valid = (
                    np.isfinite(ua) & np.isfinite(va) &
                    np.isfinite(ub) & np.isfinite(vb)
                )

                if not valid.any():
                    continue

                diff = np.full(ua.shape, np.nan, dtype=np.float32)
                diff[valid] = np.hypot(
                    ua[valid] - ub[valid],
                    va[valid] - vb[valid]
                )

                values = diff[valid]
                pair_values.append(values)
                global_values.append(values)

                # Approximate Algerian study-area statistics.
                alg_mask = (
                    valid &
                    (lata >= ALG_LAT_MIN) &
                    (lata <= ALG_LAT_MAX) &
                    (lona >= ALG_LON_MIN) &
                    (lona <= ALG_LON_MAX)
                )

                if alg_mask.any():
                    algeria_values.append(diff[alg_mask])

                # Forecast lead time measured from filename date.
                valid_time = timestamp.astype("datetime64[h]")
                init_time = np.datetime64(
                    f"{day_a.isoformat()}T00", "h"
                )
                lead_hours = int((valid_time - init_time) / np.timedelta64(1, "h"))

                if lead_hours <= 24:
                    lead_values["0-24h"].append(values)
                elif lead_hours <= 48:
                    lead_values["24-48h"].append(values)
                elif lead_hours <= 72:
                    lead_values["48-72h"].append(values)
                else:
                    lead_values["over-72h"].append(values)

                # Spatial aggregation across all compared times.
                grid_sum[valid] += diff[valid]
                grid_max[valid] = np.maximum(
                    grid_max[valid], diff[valid]
                )
                grid_count[valid] += 1
                grid_gt05[valid] += (diff[valid] > 0.5)
                grid_gt10[valid] += (diff[valid] > 1.0)

                comparisons += int(valid.sum())

            if pair_values:
                pair = np.concatenate(pair_values)
                print("COMMON VALID TIMES:", len(common_times))
                print_stats("PAIR", pair)
                pairs_tested += 1

    if not global_values:
        raise RuntimeError("No valid forecast comparisons")

    all_values = np.concatenate(global_values)

    print("\n===== GLOBAL RESULTS =====")
    print("PAIRS TESTED:", pairs_tested)
    print("VALID CELL COMPARISONS:", comparisons)
    print_stats("GLOBAL", all_values)

    print("\n===== ALGERIAN STUDY WINDOW =====")
    if algeria_values:
        print_stats("ALGERIA WINDOW", np.concatenate(algeria_values))
    else:
        print("NO DATA IN STUDY WINDOW")

    print("\n===== DIFFERENCE BY FORECAST LEAD =====")

    lead_rows = []

    for label, chunks in lead_values.items():
        if not chunks:
            print(label, ": NO DATA")
            continue

        values = np.concatenate(chunks)
        s = stats(values)
        print_stats(label, values)

        lead_rows.append({
            "lead_time": label,
            **s,
        })

    with open(
        OUT / "wmop_lead_time_summary.csv",
        "w",
        newline="",
        encoding="utf-8"
    ) as f:
        fields = [
            "lead_time", "n", "median", "p95",
            "p99", "max", "gt_05", "gt_10"
        ]
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(lead_rows)

    print("\n===== SPATIAL HOTSPOTS =====")

    mean_grid = np.divide(
        grid_sum,
        grid_count,
        out=np.full(grid_sum.shape, np.nan),
        where=grid_count > 0
    )

    rows = []

    for iy, ix in zip(*np.where(grid_count > 0)):
        rows.append({
            "latitude": float(lat_grid[iy, ix]),
            "longitude": float(lon_grid[iy, ix]),
            "mean_difference_ms": float(mean_grid[iy, ix]),
            "max_difference_ms": float(grid_max[iy, ix]),
            "samples": int(grid_count[iy, ix]),
            "count_over_0_5_ms": int(grid_gt05[iy, ix]),
            "count_over_1_0_ms": int(grid_gt10[iy, ix]),
        })

    rows.sort(
        key=lambda row: row["mean_difference_ms"],
        reverse=True
    )

    hotspot_path = OUT / "wmop_spatial_hotspots.csv"

    with open(
        hotspot_path,
        "w",
        newline="",
        encoding="utf-8"
    ) as f:
        fields = [
            "latitude", "longitude",
            "mean_difference_ms", "max_difference_ms",
            "samples", "count_over_0_5_ms",
            "count_over_1_0_ms"
        ]
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)

    print("GRID CELLS ANALYZED:", len(rows))
    print("TOP 15 CELLS BY MEAN DIFFERENCE:")

    for row in rows[:15]:
        print(
            f"LAT={row['latitude']:.4f} "
            f"LON={row['longitude']:.4f} "
            f"MEAN={row['mean_difference_ms']:.4f} "
            f"MAX={row['max_difference_ms']:.4f} "
            f"SAMPLES={row['samples']}"
        )

    print("\nOUTPUT FILES:")
    print(OUT / "wmop_spatial_hotspots.csv")
    print(OUT / "wmop_lead_time_summary.csv")
    print("\nSUCCESS: WMOP SPATIAL ANALYSIS COMPLETED")


if __name__ == "__main__":
    main()
