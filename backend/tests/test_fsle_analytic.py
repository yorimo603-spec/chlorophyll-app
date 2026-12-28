import unittest
import numpy as np

from backend.fsle_core_v2 import compute_fsle, EARTH_RADIUS_M


class TestFSLEAnalyticalCases(unittest.TestCase):

    def test_linear_strain_matches_analytical_fsle(self):
        strain_rate = 1.0e-4
        d0_m = 100.0
        df_m = 400.0
        expected_tau_s = np.log(df_m / d0_m) / strain_rate

        lon = np.array([-0.02, 0.0, 0.02])
        lat = np.array([-0.02, 0.0, 0.02])
        times_s = np.array([0.0, 18000.0])

        lon_grid, lat_grid = np.meshgrid(lon, lat)
        lat_radians = np.radians(lat_grid)
        lon_radians = np.radians(lon_grid)

        u2d = (
            strain_rate * EARTH_RADIUS_M
            * np.cos(lat_radians) * lon_radians
        )
        v2d = -strain_rate * EARTH_RADIUS_M * lat_radians

        u = np.stack([u2d, u2d], axis=0)
        v = np.stack([v2d, v2d], axis=0)

        result = compute_fsle(
            lon, lat, times_s, u, v,
            d0_m=d0_m,
            df_m=df_m,
            direction=1,
            max_step_s=30.0,
        )

        center_fsle = result["fsle"][1, 1]
        center_tau = result["tau_s"][1, 1]

        self.assertTrue(np.isfinite(center_fsle))
        self.assertTrue(np.isfinite(center_tau))
        self.assertAlmostEqual(
            center_tau, expected_tau_s, delta=expected_tau_s * 0.005
        )
        self.assertAlmostEqual(
            center_fsle, strain_rate, delta=strain_rate * 0.005
        )
        self.assertEqual(result["crossed_pairs"][1, 1], 1)


if __name__ == "__main__":
    unittest.main()
