"""WMOP FSLE fill sensitivity test.
Independent diagnostic. Does not modify production files.
"""
import csv
from pathlib import Path

import numpy as np
import xarray as xr

from fetch_fsle import compute
from fetch_fsle_wmop import regular_lat, fill
from wmop_fsle_numerical_validation import (
    get_files,
    get_common_window,
)

OUT = Path("wmop_fsle_fill_output")
STEP_HOURS = 3
LAT_MIN, LAT_MAX = 34.89, 41.5
LON_MIN, LON_MAX = -4.5, 9.21


def load_raw(url, timestamps, ref_lat=None, ref_lon=None):
    with xr.open_dataset(url) as ds:
        times = ds.ocean_time.values.astype("datetime64[ns]")
        indices = []

        for t in timestamps:
            found = np.where(times == t)[0]
            if len(found) != 1:
                raise RuntimeError(f"Timestamp missing/duplicated: {t}")
            indices.append(int(found[0]))

        lat = np.asarray(ds.lat_uv.values)
        lon = np.asarray(ds.lon_uv.values)

        j = np.where((lat >= LAT_MIN) & (lat <= LAT_MAX))[0]
        i = np.where((lon >= LON_MIN) & (lon <= LON_MAX))[0]

        sub = ds[["u", "v"]].isel(
            ocean_time=indices,
            lat_uv=j,
            lon_uv=i,
        ).load()

        u = sub.u.transpose(
            "ocean_time", "lat_uv", "lon_uv"
        ).values.astype(np.float32)

        v = sub.v.transpose(
            "ocean_time", "lat_uv", "lon_uv"
        ).values.astype(np.float32)

        source_lat = lat[j]
        source_lon = lon[i]

    if ref_lat is not None:
        if not np.allclose(source_lat, ref_lat, atol=1e-6):
            raise RuntimeError("Latitude grids differ")
        if not np.allclose(source_lon, ref_lon, atol=1e-6):
            raise RuntimeError("Longitude grids differ")

    new_lat = np.arange(source_lat[0], source_lat[-1], 0.018)

    # Regridding only: no fill operation yet.
    ur = regular_lat(u, source_lat, new_lat)
    vr = regular_lat(v, source_lat, new_lat)

    return ur, vr, source_lon, new_lat, source_lat


def coast_and_offshore_masks(sea):
    """Approximate coast = sea cells adjacent to missing cells.
    Offshore = sea cells more than two grid cells from that boundary.
    """
    sea = np.asarray(sea, dtype=bool)
    padded = np.pad(sea, 1, constant_values=False)

    neighbors = (
        padded[:-2, 1:-1],
        padded[2:, 1:-1],
        padded[1:-1, :-2],
        padded[1:-1, 2:],
    )

    coast = sea & ~np.logical_and.reduce(neighbors)

    near = coast.copy()
    for _ in range(2):
        p = np.pad(near, 1, constant_values=False)
        near = near | p[:-2, 1:-1] | p[2:, 1:-1]
        near = near | p[1:-1, :-2] | p[1:-1, 2:]

    offshore = sea & ~near
    return coast, offshore


def stats(a, mask=None):
    a = np.asarray(a, dtype=np.float64)
    valid = np.isfinite(a)

    if mask is not None:
        valid &= mask

    x = a[valid]
    if x.size == 0:
        return {
            "cells": 0,
            "zero_pct": np.nan,
            "positive_pct": np.nan,
            "p90": np.nan,
            "p95": np.nan,
            "p99": np.nan,
            "max": np.nan,
        }

    return {
        "cells": int(x.size),
        "zero_pct": float(100 * np.mean(x == 0)),
        "positive_pct": float(100 * np.mean(x > 0)),
        "p90": float(np.percentile(x, 90)),
        "p95": float(np.percentile(x, 95)),
        "p99": float(np.percentile(x, 99)),
        "max": float(np.max(x)),
    }


def compare(a, b, mask=None):
    a = np.asarray(a, dtype=np.float64)
    b = np.asarray(b, dtype=np.float64)

    valid = np.isfinite(a) & np.isfinite(b)
    if mask is not None:
        valid &= mask

    x, y = a[valid], b[valid]

    if x.size == 0:
        return {
            "common_cells": 0,
            "mae": np.nan,
            "rmse": np.nan,
            "correlation": np.nan,
            "top10_jaccard": np.nan,
            "top10_overlap_pct": np.nan,
        }

    delta = x - y
    threshold_a = np.percentile(x, 90)
    threshold_b = np.percentile(y, 90)

    top_a = x >= threshold_a
    top_b = y >= threshold_b

    intersection = np.count_nonzero(top_a & top_b)
    union = np.count_nonzero(top_a | top_b)

    jaccard = intersection / union if union else np.nan
    overlap = (
        100 * intersection / max(np.count_nonzero(top_a), 1)
    )

    corr = (
        float(np.corrcoef(x, y)[0, 1])
        if np.std(x) > 0 and np.std(y) > 0
        else np.nan
    )

    return {
        "common_cells": int(x.size),
        "mae": float(np.mean(np.abs(delta))),
        "rmse": float(np.sqrt(np.mean(delta ** 2))),
        "correlation": corr,
        "top10_jaccard": float(jaccard),
        "top10_overlap_pct": float(overlap),
    }


def write_csv(path, rows):
    if not rows:
        raise RuntimeError(f"No results for {path}")

    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)


def run_case(u, v, lon, lat):
    glon, glat, result = compute(u.copy(), v.copy(), lon, lat)
    return np.asarray(glon), np.asarray(glat), np.asarray(result)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    files = get_files()

    comparison_rows = []
    statistics_rows = []
    coverage_rows = []

    print("WMOP FSLE FILL SENSITIVITY TEST")
    print("Forecast files:", len(files))

    for (day_a, url_a), (day_b, url_b) in zip(
        files[:-1], files[1:]
    ):
        timestamps = get_common_window(url_a, url_b)

        print("\nPAIR:", day_a, "->", day_b)
        print("WINDOW:", timestamps[0], "to", timestamps[-1])

        ref_lat = None
        ref_lon = None

        for cycle_day, url in [(day_a, url_a), (day_b, url_b)]:
            print("CYCLE:", cycle_day)

            ur, vr, lon, lat, source_lat = load_raw(
                url, timestamps, ref_lat, ref_lon
            )

            if ref_lat is None:
                ref_lat = source_lat.copy()
                ref_lon = lon.copy()

            # Preserve the original sea mask from the unfilled data.
            original_sea = np.isfinite(ur[-1])

            # Case A: no fill.
            u_raw = ur.copy()
            v_raw = vr.copy()

            # Case B: current production preprocessing.
            u_filled = fill(ur.copy())
            v_filled = fill(vr.copy())

            # Case C: fill velocities, but preserve original final sea mask.
            u_fixed_mask = u_filled.copy()
            v_fixed_mask = v_filled.copy()
            u_fixed_mask[-1, ~original_sea] = np.nan

            cases = {
                "no_fill": (u_raw, v_raw),
                "full_fill": (u_filled, v_filled),
                "fill_fixed_sea_mask": (u_fixed_mask, v_fixed_mask),
            }

            # Input coverage diagnostics.
            raw_valid = np.isfinite(ur) & np.isfinite(vr)
            filled_valid = (
                np.isfinite(u_filled) & np.isfinite(v_filled)
            )

            coverage_rows.append({
                "forecast": cycle_day.isoformat(),
                "raw_valid_pct": float(100 * raw_valid.mean()),
                "filled_valid_pct": float(100 * filled_valid.mean()),
                "coverage_gain_percentage_points": float(
                    100 * (filled_valid.mean() - raw_valid.mean())
                ),
                "original_final_sea_cells": int(original_sea.sum()),
                "original_final_land_or_missing_cells": int(
                    (~original_sea).sum()
                ),
            })

            outputs = {}

            for name, (u_case, v_case) in cases.items():
                print("COMPUTING:", name)
                glon, glat, fsle = run_case(
                    u_case, v_case, lon, lat
                )
                outputs[name] = (glon, glat, fsle)

                statistics_rows.append({
                    "forecast": cycle_day.isoformat(),
                    "case": name,
                    **stats(fsle),
                })

            # Confirm all output grids are identical.
            base_lon, base_lat, base = outputs["no_fill"]

            for name, (glon, glat, fsle) in outputs.items():
                if not (
                    np.array_equal(base_lon, glon)
                    and np.array_equal(base_lat, glat)
                    and base.shape == fsle.shape
                ):
                    raise RuntimeError(
                        f"Output grid mismatch in {name}"
                    )

            # Geographic masks are approximations based on original sea mask.
            coast, offshore = coast_and_offshore_masks(original_sea)

            # Output FSLE grid is 0.01 degree and compute() maps the
            # input sea mask onto this grid internally. Build equivalent
            # masks using nearest input-grid indices.
            dx = lon[1] - lon[0]
            dy = lat[1] - lat[0]

            ix = np.clip(
                np.round((base_lon - lon[0]) / dx).astype(int),
                0, len(lon) - 1
            )
            iy = np.clip(
                np.round((base_lat - lat[0]) / dy).astype(int),
                0, len(lat) - 1
            )

            coast_out = coast[iy[:, None], ix[None, :]]
            offshore_out = offshore[iy[:, None], ix[None, :]]
            sea_out = original_sea[iy[:, None], ix[None, :]]

            pairs = [
                ("no_fill", "full_fill"),
                ("no_fill", "fill_fixed_sea_mask"),
                ("fill_fixed_sea_mask", "full_fill"),
            ]

            for name_a, name_b in pairs:
                a = outputs[name_a][2]
                b = outputs[name_b][2]

                for region_name, region_mask in [
                    ("all_original_sea", sea_out),
                    ("coastal_approx", coast_out),
                    ("offshore_approx", offshore_out),
                ]:
                    comparison_rows.append({
                        "forecast": cycle_day.isoformat(),
                        "case_a": name_a,
                        "case_b": name_b,
                        "region": region_name,
                        **compare(a, b, region_mask),
                    })

            del ur, vr, u_filled, v_filled, outputs

    write_csv(
        OUT / "wmop_fsle_fill_comparisons.csv",
        comparison_rows,
    )
    write_csv(
        OUT / "wmop_fsle_fill_statistics.csv",
        statistics_rows,
    )
    write_csv(
        OUT / "wmop_fsle_fill_coverage.csv",
        coverage_rows,
    )

    print("\nTEST COMPLETED")
    print("Output:", OUT.resolve())


if __name__ == "__main__":
    main()
