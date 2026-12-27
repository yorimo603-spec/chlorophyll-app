
"""Compare overlapping WMOP forecast cycles at identical valid times."""

import re
import urllib.request
import datetime as dt
import numpy as np
import xarray as xr

BASE = "https://thredds.socib.es/thredds"
PATH = "operational_models/oceanographical/hydrodynamics/wmop_surface"
MAX_FILES = 10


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
        raise RuntimeError("Not enough WMOP files for comparison")

    return [(day, files[day]) for day in selected]


def read_grid(ds):
    return ds.lat_uv.values, ds.lon_uv.values


def main():
    files = get_files()

    print("\n===== WMOP FORECAST OVERLAP VALIDATION =====")
    print("FILES:", len(files))
    print("FIRST:", files[0][0])
    print("LAST:", files[-1][0])

    all_differences = []
    total_common_times = 0
    total_valid_samples = 0
    pairs_tested = 0

    for (day_a, url_a), (day_b, url_b) in zip(
        files[:-1], files[1:]
    ):
        print("\n====================================")
        print("FORECAST A:", day_a)
        print("FORECAST B:", day_b)

        with xr.open_dataset(url_a) as a, xr.open_dataset(url_b) as b:

            ta = a.ocean_time.values.astype("datetime64[ns]")
            tb = b.ocean_time.values.astype("datetime64[ns]")

            common_times = np.intersect1d(ta, tb)

            if len(common_times) == 0:
                print("NO OVERLAPPING VALID TIMES")
                continue

            lata, lona = read_grid(a)
            latb, lonb = read_grid(b)

            if not np.allclose(lata, latb):
                raise RuntimeError("Latitude grids differ")

            if not np.allclose(lona, lonb):
                raise RuntimeError("Longitude grids differ")

            print("COMMON VALID TIMES:", len(common_times))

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

                diff = np.hypot(
                    ua[valid] - ub[valid],
                    va[valid] - vb[valid]
                )

                pair_values.append(diff)
                all_differences.append(diff)

                total_valid_samples += int(valid.sum())
                total_common_times += 1

            if not pair_values:
                print("NO COMMON VALID OCEAN CELLS")
                continue

            values = np.concatenate(pair_values)

            print("VALID COMPARISONS:", len(values))
            print("MEDIAN DIFFERENCE (m/s):", float(np.median(values)))
            print("P95 DIFFERENCE (m/s):", float(np.percentile(values, 95)))
            print("P99 DIFFERENCE (m/s):", float(np.percentile(values, 99)))
            print("MAX DIFFERENCE (m/s):", float(np.max(values)))

            pairs_tested += 1

    print("\n===== FINAL VALIDATION =====")
    print("PAIRS TESTED:", pairs_tested)
    print("COMMON TIME COMPARISONS:", total_common_times)
    print("VALID CELL COMPARISONS:", total_valid_samples)

    if not all_differences:
        raise RuntimeError("No overlapping forecast data could be compared")

    combined = np.concatenate(all_differences)

    print("GLOBAL MEDIAN (m/s):", float(np.median(combined)))
    print("GLOBAL P95 (m/s):", float(np.percentile(combined, 95)))
    print("GLOBAL P99 (m/s):", float(np.percentile(combined, 99)))
    print("GLOBAL MAX (m/s):", float(np.max(combined)))

    print("\nSUCCESS: OVERLAP COMPARISON COMPLETED")


if __name__ == "__main__":
    main()
