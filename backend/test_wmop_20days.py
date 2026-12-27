
import re
import urllib.request
import datetime as dt
import numpy as np
import xarray as xr

BASE = "https://thredds.socib.es/thredds"
PATH = "operational_models/oceanographical/hydrodynamics/wmop_surface"

STEP_H = 3
DAYS = 20


def get_files():
    today = dt.datetime.now(dt.timezone.utc).date()
    files = {}

    months = {
        (today - dt.timedelta(days=n)).strftime("%Y/%m")
        for n in range(35)
    }

    for ym in sorted(months):
        url = f"{BASE}/catalog/{PATH}/{ym}/catalog.xml"
        print("Reading catalog:", ym)

        xml = urllib.request.urlopen(
            url, timeout=90
        ).read().decode()

        for name in set(re.findall(
            r"roms_wmop_surface_(\d{8})\.nc", xml
        )):
            day = dt.datetime.strptime(name, "%Y%m%d").date()
            files[day] = (
                f"{BASE}/dodsC/{PATH}/{ym}/"
                f"roms_wmop_surface_{name}.nc"
            )

    available = sorted(d for d in files if d <= today)

    if not available:
        raise RuntimeError("No WMOP files found")

    end = available[-1]

    days = [
        end - dt.timedelta(days=n)
        for n in range(DAYS - 1, -1, -1)
    ]

    return days, files


def main():
    days, files = get_files()

    print("\n===== 20-DAY CONTINUITY TEST =====")
    print("START:", days[0])
    print("END:", days[-1])
    print("AVAILABLE FILES:", len(files))

    all_times = []
    previous = None
    reference_lat = None
    reference_lon = None

    for day in days:

        candidates = [d for d in files if d <= day]

        if not candidates:
            raise RuntimeError(
                f"No source file available before {day}"
            )

        source = max(candidates)

        print("\nTARGET DAY:", day)
        print("SOURCE FILE:", source)

        with xr.open_dataset(files[source]) as ds:

            times = ds.ocean_time.values.astype(
                "datetime64[ns]"
            )

            start = np.datetime64(day.isoformat(), "ns")

            expected = start + np.arange(8) * np.timedelta64(
                STEP_H, "h"
            )

            idx = np.where(
                (times >= start) &
                (times < start + np.timedelta64(24, "h"))
            )[0]

            day_times = times[idx]

            print("SAMPLES:", len(idx))

            if not np.array_equal(day_times, expected):
                raise RuntimeError(
                    f"Missing or invalid forecast times on {day}"
                )

            lat = ds.lat_uv.values
            lon = ds.lon_uv.values

            if reference_lat is None:
                reference_lat = lat.copy()
                reference_lon = lon.copy()
            else:
                if not np.allclose(lat, reference_lat):
                    raise RuntimeError("Latitude grid changed")

                if not np.allclose(lon, reference_lon):
                    raise RuntimeError("Longitude grid changed")

            u_first = ds.u.isel(
                ocean_time=idx[0]
            ).values

            v_first = ds.v.isel(
                ocean_time=idx[0]
            ).values

            u_last = ds.u.isel(
                ocean_time=idx[-1]
            ).values

            v_last = ds.v.isel(
                ocean_time=idx[-1]
            ).values

        valid = np.isfinite(u_first) & np.isfinite(v_first)

        print("VALID OCEAN CELLS:", int(valid.sum()))

        if valid.sum() == 0:
            raise RuntimeError(
                f"No valid ocean cells on {day}"
            )

        if previous is not None:

            pu, pv = previous

            common = (
                np.isfinite(pu) & np.isfinite(pv) &
                np.isfinite(u_first) & np.isfinite(v_first)
            )

            if common.any():

                diff = np.hypot(
                    u_first[common] - pu[common],
                    v_first[common] - pv[common]
                )

                print(
                    "BOUNDARY CHANGE (m/s):",
                    "median =", float(np.median(diff)),
                    "p95 =", float(np.percentile(diff, 95))
                )

        previous = (u_last, v_last)
        all_times.extend(day_times.tolist())

        print("DAY OK")

    hours = np.diff(
        np.array(all_times, dtype="datetime64[ns]")
    ) / np.timedelta64(1, "h")

    print("\n===== FINAL VALIDATION =====")
    print("TOTAL SAMPLES:", len(all_times))
    print("TIME STEP COUNTS:", np.unique(hours, return_counts=True))
    print("GRID:", len(reference_lat), "x", len(reference_lon))

    if not np.all(hours == STEP_H):
        raise RuntimeError("Temporal gaps or duplicates detected")

    print("\nSUCCESS: 20 DAYS CONTINUOUS")


if __name__ == "__main__":
    main()
