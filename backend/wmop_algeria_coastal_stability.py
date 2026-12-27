
"""WMOP Algeria Coastal Stability Analysis.

Compares consecutive WMOP forecast cycles at identical valid times.
Restricts all spatial rankings and regional statistics to the approximate
Algerian study window. This measures forecast-cycle disagreement,
NOT forecast error against observations.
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

OUT = Path("wmop_algeria_stability_output")

# Approximate Algerian Mediterranean study window.
# This is a bounding box, not an exact coastline polygon.
ALG_LON_MIN = -2.4
ALG_LON_MAX = 8.8
ALG_LAT_MIN = 35.0
ALG_LAT_MAX = 40.0

# Approximate longitude bands for regional comparison.
# These are analytical bands, not official administrative boundaries.
REGIONS = {
    "WEST": (-2.4, 1.0),
    "CENTRAL": (1.0, 4.5),
    "EAST": (4.5, 8.8),
}

THRESHOLD_1 = 0.5
THRESHOLD_2 = 1.0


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
            with urllib.request.urlopen(url, timeout=90) as response:
                xml = response.read().decode()
        except Exception as exc:
            print("WARNING: Could not read catalog:", ym, exc)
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
        raise RuntimeError("Not enough WMOP forecast files were found")

    return [(day, files[day]) for day in selected]


def coordinate_grids(ds):
    lat = np.asarray(ds["lat_uv"].values)
    lon = np.asarray(ds["lon_uv"].values)

    if lat.ndim == 1 and lon.ndim == 1:
        lat, lon = np.meshgrid(lat, lon, indexing="ij")

    elif lat.ndim == 2 and lon.ndim == 2:
        pass

    elif lat.ndim == 2 and lon.ndim == 1:
        if lat.shape[1] != lon.size:
            raise RuntimeError("Longitude dimension does not match latitude")
        lon = np.broadcast_to(lon[np.newaxis, :], lat.shape)

    elif lat.ndim == 1 and lon.ndim == 2:
        if lat.size != lon.shape[0]:
            raise RuntimeError("Latitude dimension does not match longitude")
        lat = np.broadcast_to(lat[:, np.newaxis], lon.shape)

    else:
        raise RuntimeError(
            f"Unsupported coordinate dimensions: lat={lat.shape}, lon={lon.shape}"
        )

    if lat.shape != lon.shape:
        raise RuntimeError("Latitude and longitude shapes differ")

    return (
        np.asarray(lat, dtype=np.float64),
        np.asarray(lon, dtype=np.float64),
    )


def calculate_stats(values):
    values = np.asarray(values, dtype=np.float64)
    values = values[np.isfinite(values)]

    if values.size == 0:
        return None

    return {
        "comparisons": int(values.size),
        "median_ms": float(np.median(values)),
        "p95_ms": float(np.percentile(values, 95)),
        "p99_ms": float(np.percentile(values, 99)),
        "max_ms": float(np.max(values)),
        "count_over_0_5_ms": int(np.count_nonzero(values > THRESHOLD_1)),
        "count_over_1_0_ms": int(np.count_nonzero(values > THRESHOLD_2)),
        "percent_over_0_5": float(100 * np.mean(values > THRESHOLD_1)),
        "percent_over_1_0": float(100 * np.mean(values > THRESHOLD_2)),
    }


def write_csv(path, fields, rows):
    with open(path, "w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def main():
    OUT.mkdir(parents=True, exist_ok=True)

    files = get_files()

    print("\n===== WMOP ALGERIA COASTAL STABILITY =====")
    print("FILES:", len(files))
    print("FIRST:", files[0][0])
    print("LAST:", files[-1][0])
    print(
        "STUDY WINDOW:",
        ALG_LON_MIN, "to", ALG_LON_MAX,
        "longitude;",
        ALG_LAT_MIN, "to", ALG_LAT_MAX, "latitude"
    )

    lat_grid = None
    lon_grid = None
    algeria_mask = None

    grid_sum = None
    grid_max = None
    grid_count = None
    grid_gt05 = None
    grid_gt10 = None

    all_algeria_values = []
    regional_values = {name: [] for name in REGIONS}

    pairs_tested = 0
    common_time_count = 0
    valid_comparisons = 0

    for (day_a, url_a), (day_b, url_b) in zip(files[:-1], files[1:]):
        print("\n----------------------------------------")
        print("FORECAST A:", day_a)
        print("FORECAST B:", day_b)

        if (day_b - day_a).days > 1:
            print("WARNING: There is a gap between catalog file dates.")

        try:
            with xr.open_dataset(url_a) as a, xr.open_dataset(url_b) as b:
                ta = a["ocean_time"].values.astype("datetime64[ns]")
                tb = b["ocean_time"].values.astype("datetime64[ns]")
                common_times = np.intersect1d(ta, tb)

                if len(common_times) == 0:
                    print("NO COMMON VALID TIMES")
                    continue

                lata, lona = coordinate_grids(a)
                latb, lonb = coordinate_grids(b)

                if lata.shape != latb.shape or lona.shape != lonb.shape:
                    raise RuntimeError("Forecast grid shapes differ")

                if not np.allclose(lata, latb, equal_nan=True, atol=1e-6):
                    raise RuntimeError("Forecast latitude grids differ")

                if not np.allclose(lona, lonb, equal_nan=True, atol=1e-6):
                    raise RuntimeError("Forecast longitude grids differ")

                if grid_sum is None:
                    lat_grid = lata.copy()
                    lon_grid = lona.copy()

                    algeria_mask = (
                        np.isfinite(lata)
                        & np.isfinite(lona)
                        & (lata >= ALG_LAT_MIN)
                        & (lata <= ALG_LAT_MAX)
                        & (lona >= ALG_LON_MIN)
                        & (lona <= ALG_LON_MAX)
                    )

                    shape = lata.shape
                    grid_sum = np.zeros(shape, dtype=np.float64)
                    grid_max = np.zeros(shape, dtype=np.float32)
                    grid_count = np.zeros(shape, dtype=np.uint32)
                    grid_gt05 = np.zeros(shape, dtype=np.uint32)
                    grid_gt10 = np.zeros(shape, dtype=np.uint32)

                    if not algeria_mask.any():
                        raise RuntimeError("No grid cells found in Algeria window")

                pair_values = []
                pair_time_count = 0

                for timestamp in common_times:
                    ia = int(np.where(ta == timestamp)[0][0])
                    ib = int(np.where(tb == timestamp)[0][0])

                    ua = a["u"].isel(ocean_time=ia).values
                    va = a["v"].isel(ocean_time=ia).values
                    ub = b["u"].isel(ocean_time=ib).values
                    vb = b["v"].isel(ocean_time=ib).values

                    if not (
                        ua.shape == va.shape == ub.shape == vb.shape == lat_grid.shape
                    ):
                        raise RuntimeError("Velocity and coordinate dimensions differ")

                    valid = (
                        algeria_mask
                        & np.isfinite(ua)
                        & np.isfinite(va)
                        & np.isfinite(ub)
                        & np.isfinite(vb)
                    )

                    if not valid.any():
                        continue

                    diff = np.full(ua.shape, np.nan, dtype=np.float32)
                    diff[valid] = np.hypot(
                        ua[valid] - ub[valid],
                        va[valid] - vb[valid],
                    )

                    values = diff[valid]
                    pair_values.append(values)
                    all_algeria_values.append(values)

                    pair_time_count += 1
                    common_time_count += 1
                    valid_comparisons += int(valid.sum())

                    # Per-cell accumulation, restricted to Algeria.
                    grid_sum[valid] += diff[valid]
                    grid_max[valid] = np.maximum(grid_max[valid], diff[valid])
                    grid_count[valid] += 1
                    grid_gt05[valid] += (diff[valid] > THRESHOLD_1)
                    grid_gt10[valid] += (diff[valid] > THRESHOLD_2)

                    # Regional summaries.
                    for region_name, (west, east) in REGIONS.items():
                        region_mask = (
                            valid
                            & (lon_grid >= west)
                            & (
                                (lon_grid <= east)
                                if region_name == "EAST"
                                else (lon_grid < east)
                            )
                        )

                        if region_mask.any():
                            regional_values[region_name].append(
                                diff[region_mask]
                            )

                if pair_values:
                    pair_data = np.concatenate(pair_values)
                    pair_stats = calculate_stats(pair_data)

                    print("COMMON VALID TIMES:", pair_time_count)
                    print(
                        "ALGERIA PAIR:",
                        "N=", pair_stats["comparisons"],
                        "MEDIAN=", f'{pair_stats["median_ms"]:.4f}',
                        "P95=", f'{pair_stats["p95_ms"]:.4f}',
                        "P99=", f'{pair_stats["p99_ms"]:.4f}',
                        "MAX=", f'{pair_stats["max_ms"]:.4f}',
                        "OVER 0.5%=", f'{pair_stats["percent_over_0_5"]:.3f}',
                    )

                    pairs_tested += 1

        except Exception as exc:
            raise RuntimeError(
                f"Failed processing pair {day_a} / {day_b}: {exc}"
            ) from exc

    if not all_algeria_values:
        raise RuntimeError("No valid comparisons inside Algeria study window")

    all_values = np.concatenate(all_algeria_values)
    overall = calculate_stats(all_values)

    print("\n===== ALGERIA OVERALL RESULTS =====")
    print("PAIRS TESTED:", pairs_tested)
    print("COMMON TIME COMPARISONS:", common_time_count)
    print("VALID CELL COMPARISONS:", valid_comparisons)

    for key, value in overall.items():
        print(f"{key}: {value}")

    # Regional summary.
    print("\n===== REGIONAL STABILITY =====")
    regional_rows = []

    for region_name in REGIONS:
        chunks = regional_values[region_name]

        if not chunks:
            print(region_name, ": NO DATA")
            continue

        result = calculate_stats(np.concatenate(chunks))
        row = {"region": region_name, **result}
        regional_rows.append(row)

        print(
            region_name,
            "COMPARISONS=", result["comparisons"],
            "MEDIAN=", f'{result["median_ms"]:.4f}',
            "P95=", f'{result["p95_ms"]:.4f}',
            "OVER_0.5%=", f'{result["percent_over_0_5"]:.3f}',
            "OVER_1.0%=", f'{result["percent_over_1_0"]:.3f}',
        )

    write_csv(
        OUT / "wmop_algeria_regional_summary.csv",
        ["region"] + list(overall.keys()),
        regional_rows,
    )

    # Cell-by-cell stability table, Algeria window only.
    mean_grid = np.divide(
        grid_sum,
        grid_count,
        out=np.full(grid_sum.shape, np.nan, dtype=np.float64),
        where=grid_count > 0,
    )

    cell_rows = []
    ys, xs = np.where(algeria_mask & (grid_count > 0))

    for iy, ix in zip(ys, xs):
        samples = int(grid_count[iy, ix])
        over05 = int(grid_gt05[iy, ix])
        over10 = int(grid_gt10[iy, ix])

        cell_rows.append({
            "latitude": float(lat_grid[iy, ix]),
            "longitude": float(lon_grid[iy, ix]),
            "mean_difference_ms": float(mean_grid[iy, ix]),
            "max_difference_ms": float(grid_max[iy, ix]),
            "samples": samples,
            "count_over_0_5_ms": over05,
            "count_over_1_0_ms": over10,
            "percent_over_0_5": 100.0 * over05 / samples,
            "percent_over_1_0": 100.0 * over10 / samples,
        })

    # Sort by frequency of large differences first, then mean difference.
    cell_rows.sort(
        key=lambda row: (
            row["percent_over_0_5"],
            row["mean_difference_ms"],
        ),
        reverse=True,
    )

    cell_fields = [
        "latitude",
        "longitude",
        "mean_difference_ms",
        "max_difference_ms",
        "samples",
        "count_over_0_5_ms",
        "count_over_1_0_ms",
        "percent_over_0_5",
        "percent_over_1_0",
    ]

    write_csv(
        OUT / "wmop_algeria_cell_stability.csv",
        cell_fields,
        cell_rows,
    )

    # Hotspots ranked by average disagreement, Algeria only.
    hotspot_rows = sorted(
        cell_rows,
        key=lambda row: row["mean_difference_ms"],
        reverse=True,
    )

    write_csv(
        OUT / "wmop_algeria_hotspots.csv",
        cell_fields,
        hotspot_rows,
    )

    print("\n===== ALGERIA GRID RESULTS =====")
    print("ALGERIA GRID CELLS WITH DATA:", len(cell_rows))

    print("\nTOP 15 CELLS BY FREQUENCY OVER 0.5 m/s:")
    for row in cell_rows[:15]:
        print(
            f"LAT={row['latitude']:.4f} "
            f"LON={row['longitude']:.4f} "
            f"MEAN={row['mean_difference_ms']:.4f} "
            f"FREQUENCY={row['percent_over_0_5']:.2f}% "
            f"SAMPLES={row['samples']}"
        )

    print("\nTOP 15 CELLS BY MEAN DIFFERENCE:")
    for row in hotspot_rows[:15]:
        print(
            f"LAT={row['latitude']:.4f} "
            f"LON={row['longitude']:.4f} "
            f"MEAN={row['mean_difference_ms']:.4f} "
            f"OVER_0.5={row['percent_over_0_5']:.2f}% "
            f"SAMPLES={row['samples']}"
        )

    print("\nOUTPUT FILES:")
    print(OUT / "wmop_algeria_regional_summary.csv")
    print(OUT / "wmop_algeria_cell_stability.csv")
    print(OUT / "wmop_algeria_hotspots.csv")

    print("\nSUCCESS: WMOP ALGERIA COASTAL STABILITY COMPLETED")


if __name__ == "__main__":
    main()
