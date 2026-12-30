import unittest
import numpy as np

from backend.fsle_core_v2 import (
    _integrate_pair,
    _offset_position,
    EARTH_RADIUS_M,
)


class TestFSLENonuniformTime(unittest.TestCase):

    def test_integration_with_nonuniform_time_intervals(self):

        d0 = 100.0
        df = 200.0

        # Time-dependent linear strain:
        # a(t) = a0 + b*t
        a0 = 0.02
        b = 0.001

        times = np.array([
            0.0, 1.0, 4.0, 9.0, 16.0, 25.0
        ])

        lon = np.linspace(-0.01, 0.01, 5)
        lat = np.linspace(-0.01, 0.01, 5)

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        x_m = (
            EARTH_RADIUS_M
            * np.cos(np.radians(lat_grid))
            * np.radians(lon_grid)
        )

        u_frames = []

        for t in times:
            strain = a0 + b * t
            u_frames.append(strain * x_m)

        u = np.stack(u_frames, axis=0)
        v = np.zeros_like(u)

        wet = np.ones(u.shape, dtype=bool)

        p1 = np.array([0.0, 0.0])
        p2 = np.array(
            _offset_position(0.0, 0.0, d0, 0.0)
        )

        # Analytical solution:
        # ln(DF/D0) = a0*t + 0.5*b*t^2
        expected_tau = (
            -a0
            + np.sqrt(
                a0**2 + 2.0 * b * np.log(df / d0)
            )
        ) / b

        tau, status = _integrate_pair(
            lon,
            lat,
            times,
            u,
            v,
            wet,
            p1,
            p2,
            0.0,
            25.0,
            1,
            d0,
            df,
            0.1,
        )

        self.assertEqual(status, "crossed")
        self.assertTrue(np.isfinite(tau))

        self.assertAlmostEqual(
            tau,
            expected_tau,
            delta=0.02,
        )


if __name__ == "__main__":
    unittest.main()
