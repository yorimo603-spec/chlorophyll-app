import math
import unittest

import numpy as np

from backend.fsle_core_v2 import compute_fsle


class TestFSLEObliqueStrain(unittest.TestCase):

    def test_rotated_strain_45_degrees(self):
        strain = 1.0e-4
        angle = math.radians(45.0)

        d0 = 100.0
        df = 400.0

        lon = np.array([-0.02, 0.0, 0.02])
        lat = np.array([-0.02, 0.0, 0.02])
        times_s = np.array([0.0, 22000.0])

        earth_radius = 6371000.0

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        x_m = earth_radius * np.radians(lon_grid)
        y_m = earth_radius * np.radians(lat_grid)

        cos2 = math.cos(2.0 * angle)
        sin2 = math.sin(2.0 * angle)

        u2d = strain * (cos2 * x_m + sin2 * y_m)
        v2d = strain * (sin2 * x_m - cos2 * y_m)

        u = np.stack([u2d, u2d])
        v = np.stack([v2d, v2d])

        wet_mask = np.ones((3, 3), dtype=bool)

        def crossing_time(theta):
            c2 = math.cos(theta) ** 2
            s2 = math.sin(theta) ** 2

            def ratio(t):
                return math.sqrt(
                    c2 * math.exp(2.0 * strain * t)
                    + s2 * math.exp(-2.0 * strain * t)
                )

            low, high = 0.0, 22000.0

            for _ in range(100):
                mid = (low + high) / 2.0

                if ratio(mid) < df / d0:
                    low = mid
                else:
                    high = mid

            return (low + high) / 2.0

        # East and north are both 45 degrees from
        # the expanding eigenvector of this strain field.
        expected_east = crossing_time(math.pi / 4.0)
        expected_north = crossing_time(math.pi / 4.0)

        expected_axis = min(expected_east, expected_north)
        expected_optimal = math.log(df / d0) / strain

        result = compute_fsle(
            lon=lon,
            lat=lat,
            times_s=times_s,
            u=u,
            v=v,
            wet_mask=wet_mask,
            d0_m=d0,
            df_m=df,
            direction=1,
            max_step_s=5.0,
        )

        center_tau = result["tau_s"][1, 1]
        center_fsle = result["fsle"][1, 1]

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

        self.assertEqual(result["valid_pairs"][1, 1], 2)
        self.assertEqual(result["crossed_pairs"][1, 1], 2)

        self.assertGreater(
            expected_axis,
            1.20 * expected_optimal,
        )


if __name__ == "__main__":
    unittest.main()
