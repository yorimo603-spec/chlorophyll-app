
import unittest
import numpy as np

from backend.fsle_core_v2 import compute_fsle, EARTH_RADIUS_M


class TestFSLEAnalyticalCases(unittest.TestCase):

    def setUp(self):
        self.strain_rate = 1.0e-4
        self.d0_m = 100.0
        self.df_m = 400.0

        self.expected_tau_s = (
            np.log(self.df_m / self.d0_m) / self.strain_rate
        )

        self.lon = np.array([-0.02, 0.0, 0.02])
        self.lat = np.array([-0.02, 0.0, 0.02])
        self.times_s = np.array([0.0, 18000.0])

        lon_grid, lat_grid = np.meshgrid(self.lon, self.lat)

        lat_radians = np.radians(lat_grid)
        lon_radians = np.radians(lon_grid)

        u2d = (
            self.strain_rate
            * EARTH_RADIUS_M
            * np.cos(lat_radians)
            * lon_radians
        )

        v2d = (
            -self.strain_rate
            * EARTH_RADIUS_M
            * lat_radians
        )

        self.u = np.stack([u2d, u2d], axis=0)
        self.v = np.stack([v2d, v2d], axis=0)

    def check_analytical_result(self, direction):

        result = compute_fsle(
            self.lon,
            self.lat,
            self.times_s,
            self.u,
            self.v,
            d0_m=self.d0_m,
            df_m=self.df_m,
            direction=direction,
            max_step_s=30.0,
        )

        center_fsle = result["fsle"][1, 1]
        center_tau = result["tau_s"][1, 1]

        self.assertTrue(np.isfinite(center_fsle))
        self.assertTrue(np.isfinite(center_tau))

        self.assertAlmostEqual(
            center_tau,
            self.expected_tau_s,
            delta=self.expected_tau_s * 0.005,
        )

        self.assertAlmostEqual(
            center_fsle,
            self.strain_rate,
            delta=self.strain_rate * 0.005,
        )

        self.assertEqual(
            result["crossed_pairs"][1, 1],
            1,
        )

        self.assertEqual(
            result["direction"],
            direction,
        )

    def test_forward_linear_strain(self):
        self.check_analytical_result(direction=1)

    def test_backward_linear_strain(self):
        self.check_analytical_result(direction=-1)


if __name__ == "__main__":
    unittest.main()
