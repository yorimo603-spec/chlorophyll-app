
"""WMOP spatial forecast-difference analysis.

Compares consecutive forecast files at identical valid timestamps.
Produces spatial hotspot and forecast lead-time CSV files.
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

# Approximate Algerian Mediterranean study window.
ALG_LON_MIN = -2.4
ALG_LON_MAX = 8.8
ALG_LAT_MIN = 35.0
ALG_LAT_MAX = 40.0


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

        try:
            request = urllib.request.urlopen(url, timeout=90)
            xml = request.read().decode()
        except Exception as exc:
            print("WARNING: Could not read catalog:", ym, exc)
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
                    f"{BASE}/dodsC/{PATH}/{ym}/"
                    f"roms_wmop_surface_{name}.nc"
                )

    selected = sorted(files)[-MAX_FILES:]

    if len(selected) < 2:
        raise RuntimeError(
            "Not enough WMOP forecast files were found"
        )

    return [(day, files[day]) for day in selected]


def coordinate_grids(ds):
    """Return latitude and longitude as matching 2D arrays."""

    lat = np.asarray(ds["lat_uv"].values)
    lon = np.asarray(ds["lon_uv"].values)

    if lat.ndim == 1 and lon.ndim == 1:
        lat, lon = np.meshgrid(
            lat,
            lon,
            indexing="ij"
        )

    elif lat.ndim == 2 and lon.ndim == 2:
        pass

    elif lat.ndim == 2 and lon.ndim == 1:
        if lat.shape[1] != lon.size:
            raise RuntimeError(
                "Longitude dimension does not match latitude grid"
            )

        lon = np.broadcast_to(
            lon[np.newaxis, :],
            lat.shape
        )

    elif lat.ndim == 1 and lon.ndim == 2:
        if lat.size != lon.shape[0]:
            raise RuntimeError(
                "Latitude dimension does not match longitude grid"
            )

        lat = np.broadcast_to(
            lat[:, np.newaxis],
            lon.shape
        )

    else:
        raise RuntimeError(
            f"Unsupported coordinate dimensions: "
            f"lat={lat.shape}, lon={lon.shape}"
        )

    if lat.shape != lon.shape:
        raise RuntimeError(
            f"Coordinate shapes differ: {lat.shape} vs {lon.shape}"
        )

    return (
        np.asarray(lat, dtype=np.float64),
        np.asarray(lon, dtype=np.float64)
    )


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
    result = stats(values)

    if result is None:
        print(label, ": NO DATA")
        return

    print(
        f"{label}: "
        f"N={result['n']} "
        f"MEDIAN={result['median']:.4f} "
        f"P95={result['p95']:.4f} "
        f"P99={result['p99']:.4f} "
        f"MAX={result['max']:.4f} "
        f">0.5={result['gt_05']} "
        f">1.0={result['gt_10']}"
    )


def lead_bucket(hours):
    if hours < 0:
        return None

    if hours <= 24:
        return "0-24h"

    if hours <= 48:
        return "24-48h"

    if hours <= 72:
        return "48-72h"

    return "over-72h"


def write_csv(path, fields, rows):
    with open(
        path,
        "w",
        newline="",
        encoding="utf-8"
    ) as file:
        writer = csv.DictWriter(
            file,
            fieldnames=fields
        )

        writer.writeheader()
        writer.writerows(rows)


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

    lat_grid = None
    lon_grid = None

    grid_sum = None
    grid_max = None
    grid_count = None
    grid_gt05 = None
    grid_gt10 = None

    pairs_tested = 0
    comparisons = 0
    common_time_count = 0

    for (day_a, url_a), (day_b, url_b) in zip(
        files[:-1],
        files[1:]
    ):

        gap = (day_b - day_a).days

        print("\n====================================")
        print("FORECAST A:", day_a)
        print("FORECAST B:", day_b)
        print("FILE DATE GAP:", gap, "days")

        if gap > 1:
            print(
                "WARNING: Missing daily file between these cycles"
            )

        try:
            with xr.open_dataset(url_a) as a, \
                 xr.open_dataset(url_b) as b:

                ta = a["ocean_time"].values.astype(
                    "datetime64[ns]"
                )

                tb = b["ocean_time"].values.astype(
                    "datetime64[ns]"
                )

                common_times = np.intersect1d(ta, tb)

                if len(common_times) == 0:
                    print("NO COMMON VALID TIMES")
                    continue

                lata, lona = coordinate_grids(a)
                latb, lonb = coordinate_grids(b)

                if lata.shape != latb.shape:
                    raise RuntimeError(
                        "Latitude grid shapes differ"
                    )

                if lona.shape != lonb.shape:
                    raise RuntimeError(
                        "Longitude grid shapes differ"
                    )

                if not np.allclose(
                    lata, latb,
                    equal_nan=True,
                    atol=1e-6
                ):
                    raise RuntimeError(
                        "Latitude grids differ"
                    )

                if not np.allclose(
                    lona, lonb,
                    equal_nan=True,
                    atol=1e-6
                ):
                    raise RuntimeError(
                        "Longitude grids differ"
                    )

                if grid_sum is None:
                    lat_grid = lata.copy()
                    lon_grid = lona.copy()

                    shape = lata.shape

                    grid_sum = np.zeros(
                        shape,
                        dtype=np.float64
                    )

                    grid_max = np.zeros(
                        shape,
                        dtype=np.float32
                    )

                    grid_count = np.zeros(
                        shape,
                        dtype=np.uint32
                    )

                    grid_gt05 = np.zeros(
                        shape,
                        dtype=np.uint32
                    )

                    grid_gt10 = np.zeros(
                        shape,
                        dtype=np.uint32
                    )

                pair_values = []
                pair_time_count = 0

                for timestamp in common_times:

                    ia = int(np.where(ta == timestamp)[0][0])
                    ib = int(np.where(tb == timestamp)[0][0])

                    ua = a["u"].isel(
                        ocean_time=ia
                    ).values

                    va = a["v"].isel(
                        ocean_time=ia
                    ).values

                    ub = b["u"].isel(
                        ocean_time=ib
                    ).values

                    vb = b["v"].isel(
                        ocean_time=ib
                    ).values

                    if not (
                        ua.shape == va.shape ==
                        ub.shape == vb.shape ==
                        lata.shape
                    ):
                        raise RuntimeError(
                            "Velocity and coordinate dimensions differ: "
                            f"u={ua.shape}, v={va.shape}, "
                            f"grid={lata.shape}"
                        )

                    valid = (
                        np.isfinite(ua) &
                        np.isfinite(va) &
                        np.isfinite(ub) &
                        np.isfinite(vb) &
                        np.isfinite(lata) &
                        np.isfinite(lona)
                    )

                    if not valid.any():
                        continue

                    diff = np.full(
                        ua.shape,
                        np.nan,
                        dtype=np.float32
                    )

                    diff[valid] = np.hypot(
                        ua[valid] - ub[valid],
                        va[valid] - vb[valid]
                    )

                    values = diff[valid]

                    pair_values.append(values)
                    global_values.append(values)

                    pair_time_count += 1
                    common_time_count += 1

                    # Approximate geographic study window.
                    alg_mask = (
                        valid &
                        (lata >= ALG_LAT_MIN) &
                        (lata <= ALG_LAT_MAX) &
                        (lona >= ALG_LON_MIN) &
                        (lona <= ALG_LON_MAX)
                    )

                    if alg_mask.any():
                        algeria_values.append(
                            diff[alg_mask]
                        )

                    # Approximate lead time from filename date.
                    valid_hour = timestamp.astype(
                        "datetime64[h]"
                    )

                    reference_hour = np.datetime64(
                        f"{day_a.isoformat()}T00",
                        "h"
                    )

                    lead_hours = int(
                        (
                            valid_hour - reference_hour
                        ) / np.timedelta64(1, "h")
                    )

                    bucket = lead_bucket(lead_hours)

                    if bucket is not None:
                        lead_values[bucket].append(values)

                    # Aggregate spatial statistics.
                    grid_sum[valid] += diff[valid]

                    grid_max[valid] = np.maximum(
                        grid_max[valid],
                        diff[valid]
                    )

                    grid_count[valid] += 1

                    grid_gt05[valid] += (
                        diff[valid] > 0.5
                    )

                    grid_gt10[valid] += (
                        diff[valid] > 1.0
                    )

                    comparisons += int(valid.sum())

                if pair_values:
                    pair_data = np.concatenate(
                        pair_values
                    )

                    print(
                        "COMMON VALID TIMES:",
                        pair_time_count
                    )

                    print_stats(
                        "PAIR",
                        pair_data
                    )

                    pairs_tested += 1

        except Exception as exc:
            raise RuntimeError(
                f"Failed processing pair {day_a} / {day_b}: {exc}"
            ) from exc

    if not global_values:
        raise RuntimeError(
            "No valid forecast comparisons were produced"
        )

    all_values = np.concatenate(global_values)

    print("\n===== GLOBAL RESULTS =====")
    print("PAIRS TESTED:", pairs_tested)
    print("COMMON TIME COMPARISONS:", common_time_count)
    print("VALID CELL COMPARISONS:", comparisons)

    print_stats(
        "GLOBAL",
        all_values
    )

    print("\n===== ALGERIAN STUDY WINDOW =====")

    if algeria_values:
        print_stats(
            "ALGERIA WINDOW",
            np.concatenate(algeria_values)
        )
    else:
        print("NO DATA IN STUDY WINDOW")

    print("\n===== DIFFERENCE BY FORECAST LEAD =====")

    lead_rows = []

    for label, chunks in lead_values.items():

        if not chunks:
            print(label, ": NO DATA")
            continue

        values = np.concatenate(chunks)
        result = stats(values)

        print_stats(label, values)

        lead_rows.append({
            "lead_time": label,
            **result
        })

    write_csv(
        OUT / "wmop_lead_time_summary.csv",
        [
            "lead_time",
            "n",
            "median",
            "p95",
            "p99",
            "max",
            "gt_05",
            "gt_10",
        ],
        lead_rows
    )

    print("\n===== SPATIAL HOTSPOTS =====")

    mean_grid = np.divide(
        grid_sum,
        grid_count,
        out=np.full(
            grid_sum.shape,
            np.nan,
            dtype=np.float64
        ),
        where=grid_count > 0
    )

    rows = []

    valid_cells = np.where(
        grid_count > 0
    )

    for iy, ix in zip(
        valid_cells[0],
        valid_cells[1]
    ):

        rows.append({
            "latitude": float(lat_grid[iy, ix]),
            "longitude": float(lon_grid[iy, ix]),
            "mean_difference_ms": float(
                mean_grid[iy, ix]
            ),
            "max_difference_ms": float(
                grid_max[iy, ix]
            ),
            "samples": int(
                grid_count[iy, ix]
            ),
            "count_over_0_5_ms": int(
                grid_gt05[iy, ix]
            ),
            "count_over_1_0_ms": int(
                grid_gt10[iy, ix]
            ),
        })

    rows.sort(
        key=lambda row: row["mean_difference_ms"],
        reverse=True
    )

    write_csv(
        OUT / "wmop_spatial_hotspots.csv",
        [
            "latitude",
            "longitude",
            "mean_difference_ms",
            "max_difference_ms",
            "samples",
            "count_over_0_5_ms",
            "count_over_1_0_ms",
        ],
        rows
    )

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
    print(
        OUT / "wmop_spatial_hotspots.csv"
    )
    print(
        OUT / "wmop_lead_time_summary.csv"
    )

    print(
        "\nSUCCESS: WMOP SPATIAL ANALYSIS COMPLETED"
    )


if __name__ == "__main__":
    main()
