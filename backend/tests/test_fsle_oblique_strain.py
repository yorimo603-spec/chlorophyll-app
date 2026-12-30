import math
import unittest

import numpy as np

from backend.fsle_core_v2 import compute_fsle


class TestFSLEObliqueStrain(unittest.TestCase):
    """
    Independent analytical test for a linear strain field
    rotated by 45 degrees.

    The test verifies the east/north initial-pair implementation
    against the exact analytical crossing time for those directions.
    It also quantifies the limitation versus the optimal direction.
    """

    def test_rotated_strain_45_degrees(self):
        strain = 1.0e-4
        angle = math.radians(45.0)

        d0 = 100.0
        df = 400.0

        lon = np.array([-0.02, 0.0, 0.02])
        lat = np.array([-0.02, 0.0, 0.02])
        times = np.array([0.0, 22000.0])

        earth_radius = 6371000.0

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        x_m = (
            earth_radius
            * np.cos(math.radians(0.0))
            * np.radians(lon_grid)
        )
        y_m = earth_radius * np.radians(lat_grid)

        cos2 = math.cos(2.0 * angle)
        sin2 = math.sin(2.0 * angle)

        u2d = strain * (cos2 * x_m + sin2 * y_m)
        v2d = strain * (sin2 * x_m - cos2 * y_m)

        u = np.stack([u2d, u2d], axis=0)
        v = np.stack([v2d, v2d], axis=0)

        wet_mask = np.ones((3, 3), dtype=bool)

        def crossing_time(theta):
            """
            Exact distance-growth equation for a unit initial
            separation in direction theta.
            """
            c2 = math.cos(theta) ** 2
            s2 = math.sin(theta) ** 2

            def distance_ratio(t):
                return math.sqrt(
                    c2 * math.exp(2.0 * strain * t)
                    + s2 * math.exp(-2.0 * strain * t)
                )

            low = 0.0
            high = 22000.0

            for _ in range(100):
                mid = 0.5 * (low + high)

                if distance_ratio(mid) < df / d0:
                    low = mid
                else:
                    high = mid

            return 0.5 * (low + high)

        expected_east = crossing_time(0.0)
        expected_north = crossing_time(math.pi / 2.0)

        expected_axis = min(expected_east, expected_north)

        expected_optimal = math.log(df / d0) / strain

        result = compute_fsle(
            lon=lon,
            lat=lat,
            times=times,
            u=u,
            v=v,
            mask=wet_mask,
            D0=d0,
            DF=df,
            direction=1,
            max_step=5.0,
        )

        self.assertIsNotNone(result)

        tau = result["tau"]
        fsle = result["fsle"]

        center_tau = float(tau[1, 1])
        center_fsle = float(fsle[1, 1])

        self.assertTrue(math.isfinite(center_tau))
        self.assertTrue(math.isfinite(center_fsle))

        self.assertAlmostEqual(
            center_tau,
            expected_axis,
            delta=30.0,
        )

        expected_fsle = math.log(df / d0) / expected_axis

        self.assertAlmostEqual(
            center_fsle,
            expected_fsle,
            delta=2.0e-7,
        )

        self.assertGreater(
            expected_axis,
            1.20 * expected_optimal,
        )


if __name__ == "__main__":
    unittest.main()
