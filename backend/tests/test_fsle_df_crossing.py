import unittest
import numpy as np

from backend.fsle_core_v2 import (
    _integrate_pair,
    _offset_position,
    _haversine_m,
    EARTH_RADIUS_M,
)


class TestFSLEDFCrossing(unittest.TestCase):

    def test_temporary_df_crossing_inside_one_step(self):

        d0 = 100.0
        df = 200.0
        strain = 0.28
        duration = 10.0

        lon = np.linspace(-0.01, 0.01, 5)
        lat = np.linspace(-0.01, 0.01, 5)

        times = np.array([0.0, duration])

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        x_m = (
            EARTH_RADIUS_M
            * np.cos(np.radians(lat_grid))
            * np.radians(lon_grid)
        )

        # Strain changes linearly from positive to negative.
        a0 = strain
        a1 = -strain

        u0 = a0 * x_m
        u1 = a1 * x_m

        u = np.stack([u0, u1], axis=0)
        v = np.zeros_like(u)

        wet = np.ones(u.shape, dtype=bool)

        p1 = np.array([0.0, 0.0])
        p2 = np.array(
            _offset_position(0.0, 0.0, d0, 0.0)
        )

        initial_distance = _haversine_m(
            p1[0], p1[1],
            p2[0], p2[1]
        )

        self.assertAlmostEqual(
            initial_distance,
            d0,
            delta=0.01,
        )

        # Analytical maximum separation occurs at t = 5 s.
        maximum_distance = d0 * np.exp(
            strain * duration / 4.0
        )

        self.assertGreater(maximum_distance, df)

        # At t = 10 s, the net accumulated strain is zero.
        final_distance = d0

        self.assertLess(final_distance, df)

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
            duration,
            1,
            d0,
            df,
            duration,
        )

        # Diagnostic: current implementation checks only
        # the distance at the end of the integration step.
        self.assertEqual(status, "no_crossing")
        self.assertTrue(np.isnan(tau))


if __name__ == "__main__":
    unittest.main()
