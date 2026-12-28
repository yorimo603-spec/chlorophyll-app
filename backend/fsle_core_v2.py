
"""
FSLE Core V2
============

Independent research implementation of a two-dimensional FSLE calculation.

Input conventions
-----------------
lon       : 1-D longitude axis in degrees, strictly increasing.
lat       : 1-D latitude axis in degrees, strictly increasing.
times_s   : 1-D time axis in seconds, strictly increasing.
u, v      : velocity arrays with shape (nt, ny, nx), in m/s.
wet_mask  : optional Boolean mask, True = ocean/wet.
            Accepted shapes: (ny, nx) or (nt, ny, nx).

FSLE definition
---------------
FSLE = ln(DF / D0) / tau

D0 and DF are distances in metres.
tau is the first-passage time in seconds.

Forward integration (+1): candidate repelling structures.
Backward integration (-1): candidate attracting structures.

Important
---------
This is a research reference implementation, not a validated
operational oceanographic product. It uses eastward and northward
initial perturbation pairs. Invalid ocean/data samples terminate
the trajectory; missing velocities are never replaced by zero.
"""

from __future__ import annotations

import numpy as np


EARTH_RADIUS_M = 6_371_000.0


def _validate_inputs(lon, lat, times_s, u, v, wet_mask):
    lon = np.asarray(lon, dtype=float)
    lat = np.asarray(lat, dtype=float)
    times_s = np.asarray(times_s, dtype=float)
    u = np.asarray(u, dtype=float)
    v = np.asarray(v, dtype=float)

    if lon.ndim != 1 or lat.ndim != 1 or times_s.ndim != 1:
        raise ValueError("lon, lat and times_s must be 1-D arrays.")

    if len(lon) < 2 or len(lat) < 2 or len(times_s) < 2:
        raise ValueError("Each coordinate axis needs at least 2 values.")

    if not np.all(np.isfinite(lon)):
        raise ValueError("Longitude contains non-finite values.")
    if not np.all(np.isfinite(lat)):
        raise ValueError("Latitude contains non-finite values.")
    if not np.all(np.isfinite(times_s)):
        raise ValueError("Time contains non-finite values.")

    if not np.all(np.diff(lon) > 0):
        raise ValueError("Longitude must be strictly increasing.")
    if not np.all(np.diff(lat) > 0):
        raise ValueError("Latitude must be strictly increasing.")
    if not np.all(np.diff(times_s) > 0):
        raise ValueError("Time must be strictly increasing.")

    expected = (len(times_s), len(lat), len(lon))
    if u.shape != expected or v.shape != expected:
        raise ValueError(
            f"u and v must have shape {expected}; "
            f"received {u.shape} and {v.shape}."
        )

    if wet_mask is None:
        wet = np.ones(expected, dtype=bool)
    else:
        wet = np.asarray(wet_mask, dtype=bool)
        if wet.shape == (len(lat), len(lon)):
            wet = np.broadcast_to(wet, expected)
        elif wet.shape != expected:
            raise ValueError(
                "wet_mask must have shape (ny,nx) or (nt,ny,nx)."
            )

    if np.any(np.abs(lat) >= 90):
        raise ValueError("Latitude values must be between -90 and 90.")

    return lon, lat, times_s, u, v, wet


def _haversine_m(lon1, lat1, lon2, lat2):
    """Great-circle distance in metres."""
    p1 = np.radians(lat1)
    p2 = np.radians(lat2)
    dp = p2 - p1
    dl = np.radians(lon2 - lon1)

    a = (
        np.sin(dp / 2.0) ** 2
        + np.cos(p1) * np.cos(p2) * np.sin(dl / 2.0) ** 2
    )
    a = np.clip(a, 0.0, 1.0)

    return float(
        2.0 * EARTH_RADIUS_M * np.arcsin(np.sqrt(a))
    )


def _offset_position(lon, lat, east_m, north_m):
    """Apply a small local east/north displacement."""
    lat2 = lat + np.degrees(north_m / EARTH_RADIUS_M)

    cos_lat = np.cos(np.radians(lat))
    if abs(cos_lat) < 1e-8:
        raise ValueError("Longitude displacement is unstable near poles.")

    lon2 = lon + np.degrees(
        east_m / (EARTH_RADIUS_M * cos_lat)
    )

    return float(lon2), float(lat2)


def _spatial_sample(
    lon_axis, lat_axis, u2d, v2d, wet2d, x, y
):
    """
    Conservative bilinear sampling.

    All four cell corners must be wet and have finite u and v.
    No extrapolation outside the supplied grid is allowed.
    """
    if not (
        lon_axis[0] <= x <= lon_axis[-1]
        and lat_axis[0] <= y <= lat_axis[-1]
    ):
        return None

    ix = int(np.searchsorted(lon_axis, x, side="right") - 1)
    iy = int(np.searchsorted(lat_axis, y, side="right") - 1)

    ix = min(max(ix, 0), len(lon_axis) - 2)
    iy = min(max(iy, 0), len(lat_axis) - 2)

    x0, x1 = lon_axis[ix], lon_axis[ix + 1]
    y0, y1 = lat_axis[iy], lat_axis[iy + 1]

    fx = (x - x0) / (x1 - x0)
    fy = (y - y0) / (y1 - y0)

    corners = (
        (iy, ix),
        (iy, ix + 1),
        (iy + 1, ix),
        (iy + 1, ix + 1),
    )

    for j, i in corners:
        if not wet2d[j, i]:
            return None
        if not np.isfinite(u2d[j, i]) or not np.isfinite(v2d[j, i]):
            return None

    u00 = u2d[iy, ix]
    u10 = u2d[iy, ix + 1]
    u01 = u2d[iy + 1, ix]
    u11 = u2d[iy + 1, ix + 1]

    v00 = v2d[iy, ix]
    v10 = v2d[iy, ix + 1]
    v01 = v2d[iy + 1, ix]
    v11 = v2d[iy + 1, ix + 1]

    uu = (
        (1 - fx) * (1 - fy) * u00
        + fx * (1 - fy) * u10
        + (1 - fx) * fy * u01
        + fx * fy * u11
    )

    vv = (
        (1 - fx) * (1 - fy) * v00
        + fx * (1 - fy) * v10
        + (1 - fx) * fy * v01
        + fx * fy * v11
    )

    return float(uu), float(vv)


def _velocity_at(
    lon_axis, lat_axis, times_s,
    u, v, wet, t, x, y
):
    """Interpolate velocity in time and space."""
    if t < times_s[0] or t > times_s[-1]:
        return None

    k = int(np.searchsorted(times_s, t, side="right") - 1)
    k = min(max(k, 0), len(times_s) - 2)

    t0, t1 = times_s[k], times_s[k + 1]
    alpha = (t - t0) / (t1 - t0)

    a = _spatial_sample(
        lon_axis, lat_axis,
        u[k], v[k], wet[k], x, y
    )
    b = _spatial_sample(
        lon_axis, lat_axis,
        u[k + 1], v[k + 1], wet[k + 1], x, y
    )

    if a is None or b is None:
        return None

    east = (1.0 - alpha) * a[0] + alpha * b[0]
    north = (1.0 - alpha) * a[1] + alpha * b[1]

    return east, north


def _derivative(
    lon_axis, lat_axis, times_s,
    u, v, wet, t, position
):
    """Return d(lon,lat)/dt in degrees per second."""
    x, y = position

    velocity = _velocity_at(
        lon_axis, lat_axis, times_s,
        u, v, wet, t, x, y
    )
    if velocity is None:
        return None

    east, north = velocity
    cos_lat = np.cos(np.radians(y))

    if abs(cos_lat) < 1e-8:
        return None

    dx = np.degrees(east / (EARTH_RADIUS_M * cos_lat))
    dy = np.degrees(north / EARTH_RADIUS_M)

    return np.array([dx, dy], dtype=float)


def _rk4_step(
    lon_axis, lat_axis, times_s,
    u, v, wet, t, position, dt
):
    """One RK4 step. Returns None if any stage is invalid."""
    p = np.asarray(position, dtype=float)

    k1 = _derivative(
        lon_axis, lat_axis, times_s, u, v, wet,
        t, p
    )
    if k1 is None:
        return None

    k2 = _derivative(
        lon_axis, lat_axis, times_s, u, v, wet,
        t + dt / 2.0, p + dt * k1 / 2.0
    )
    if k2 is None:
        return None

    k3 = _derivative(
        lon_axis, lat_axis, times_s, u, v, wet,
        t + dt / 2.0, p + dt * k2 / 2.0
    )
    if k3 is None:
        return None

    k4 = _derivative(
        lon_axis, lat_axis, times_s, u, v, wet,
        t + dt, p + dt * k3
    )
    if k4 is None:
        return None

    result = p + (dt / 6.0) * (
        k1 + 2.0 * k2 + 2.0 * k3 + k4
    )

    if not np.all(np.isfinite(result)):
        return None

    return result


def _integrate_pair(
    lon_axis, lat_axis, times_s,
    u, v, wet,
    p1, p2, start_t, stop_t,
    direction, d0, df, max_step_s
):
    """
    Integrate two particles until first DF crossing or invalidity.

    Returns:
        (tau, status)
        status is "crossed", "invalid", or "no_crossing".
    """
    a = np.asarray(p1, dtype=float)
    b = np.asarray(p2, dtype=float)

    t = float(start_t)
    initial_distance = _haversine_m(
        a[0], a[1], b[0], b[1]
    )

    if not np.isfinite(initial_distance) or initial_distance <= 0:
        return np.nan, "invalid"

    if abs(initial_distance - d0) > max(1.0, d0 * 0.02):
        return np.nan, "invalid"

    previous_distance = initial_distance

    while direction * (stop_t - t) > 1e-8:
        remaining = abs(stop_t - t)
        step = min(max_step_s, remaining)
        dt = direction * step

        next_a = _rk4_step(
            lon_axis, lat_axis, times_s,
            u, v, wet, t, a, dt
        )
        if next_a is None:
            return np.nan, "invalid"

        next_b = _rk4_step(
            lon_axis, lat_axis, times_s,
            u, v, wet, t, b, dt
        )
        if next_b is None:
            return np.nan, "invalid"

        next_distance = _haversine_m(
            next_a[0], next_a[1],
            next_b[0], next_b[1]
        )

        if not np.isfinite(next_distance):
            return np.nan, "invalid"

        if next_distance >= df:
            growth = next_distance - previous_distance

            if growth <= 0:
                return np.nan, "invalid"

            fraction = (df - previous_distance) / growth
            fraction = float(np.clip(fraction, 0.0, 1.0))

            elapsed = abs(t - start_t) + fraction * step
            return elapsed, "crossed"

        a = next_a
        b = next_b
        t += dt
        previous_distance = next_distance

    return np.nan, "no_crossing"


def compute_fsle(
    lon,
    lat,
    times_s,
    u,
    v,
    wet_mask=None,
    d0_m=1000.0,
    df_m=10000.0,
    direction=1,
    max_step_s=900.0,
):
    """
    Compute a two-orientation FSLE field.

    Parameters
    ----------
    lon, lat : 1-D coordinate arrays in degrees.
    times_s : 1-D time array in seconds, strictly increasing.
    u, v : arrays (nt, ny, nx), eastward/northward velocity in m/s.
    wet_mask : optional Boolean wet mask; True means ocean.
    d0_m : initial particle separation in metres.
    df_m : target particle separation in metres.
    direction : +1 forward or -1 backward.
    max_step_s : maximum absolute RK4 integration step in seconds.

    Returns
    -------
    Dictionary containing:
        fsle       : FSLE in s^-1; NaN where unavailable.
        tau_s      : first-passage time in seconds.
        valid_pairs: number of valid initial pairs.
        crossed_pairs: number of pairs reaching DF.
        direction  : integration direction.
        d0_m, df_m : distances used.
    """
    lon, lat, times_s, u, v, wet = _validate_inputs(
        lon, lat, times_s, u, v, wet_mask
    )

    if direction not in (-1, 1):
        raise ValueError("direction must be +1 or -1.")

    if not np.isfinite(d0_m) or not np.isfinite(df_m):
        raise ValueError("D0 and DF must be finite.")

    if d0_m <= 0 or df_m <= d0_m:
        raise ValueError("Require 0 < D0 < DF.")

    if not np.isfinite(max_step_s) or max_step_s <= 0:
        raise ValueError("max_step_s must be positive.")

    nt, ny, nx = u.shape

    start_index = 0 if direction == 1 else nt - 1
    start_t = float(times_s[start_index])
    stop_t = float(times_s[-1] if direction == 1 else times_s[0])

    fsle = np.full((ny, nx), np.nan, dtype=float)
    tau_field = np.full((ny, nx), np.nan, dtype=float)
    valid_pairs = np.zeros((ny, nx), dtype=np.int16)
    crossed_pairs = np.zeros((ny, nx), dtype=np.int16)

    seed_wet = wet[start_index]

    for j in range(ny):
        for i in range(nx):
            if not seed_wet[j, i]:
                continue

            center_lon = float(lon[i])
            center_lat = float(lat[j])

            pair_times = []

            # Eastward initial separation
            try:
                east_lon, east_lat = _offset_position(
                    center_lon, center_lat, d0_m, 0.0
                )
            except ValueError:
                east_lon = east_lat = np.nan

            if np.isfinite(east_lon) and np.isfinite(east_lat):
                tau, status = _integrate_pair(
                    lon, lat, times_s, u, v, wet,
                    (center_lon, center_lat),
                    (east_lon, east_lat),
                    start_t, stop_t, direction,
                    d0_m, df_m, max_step_s
                )

                if status != "invalid":
                    valid_pairs[j, i] += 1
                if status == "crossed":
                    crossed_pairs[j, i] += 1
                    pair_times.append(tau)

            # Northward initial separation
            try:
                north_lon, north_lat = _offset_position(
                    center_lon, center_lat, 0.0, d0_m
                )
            except ValueError:
                north_lon = north_lat = np.nan

            if np.isfinite(north_lon) and np.isfinite(north_lat):
                tau, status = _integrate_pair(
                    lon, lat, times_s, u, v, wet,
                    (center_lon, center_lat),
                    (north_lon, north_lat),
                    start_t, stop_t, direction,
                    d0_m, df_m, max_step_s
                )

                if status != "invalid":
                    valid_pairs[j, i] += 1
                if status == "crossed":
                    crossed_pairs[j, i] += 1
                    pair_times.append(tau)

            if pair_times:
                # Earliest valid first-passage time among the two orientations.
                tau_min = min(pair_times)

                if tau_min > 0:
                    tau_field[j, i] = tau_min
                    fsle[j, i] = np.log(df_m / d0_m) / tau_min

    return {
        "fsle": fsle,
        "tau_s": tau_field,
        "valid_pairs": valid_pairs,
        "crossed_pairs": crossed_pairs,
        "direction": direction,
        "d0_m": float(d0_m),
        "df_m": float(df_m),
    }
