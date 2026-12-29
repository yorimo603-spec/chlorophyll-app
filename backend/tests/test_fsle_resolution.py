
import unittest
import numpy as np

from backend.fsle_core_v2 import (
    EARTH_RADIUS_M,
    compute_fsle,
)


class TestFSLEResolution(unittest.TestCase):

    def setUp(self):
        self.strain_rate = 1.0e-4
        self.times_s = np.array([0.0, 18000.0])

        self.d0_m = 100.0
        self.df_m = 400.0

    def run_resolution(self, number_of_points):

        lon = np.linspace(-0.04, 0.04, number_of_points)
        lat = np.linspace(-0.04, 0.04, number_of_points)

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        x_m = (
            EARTH_RADIUS_M
            * np.cos(np.radians(lat_grid))
            * np.radians(lon_grid)
        )

        y_m = EARTH_RADIUS_M * np.radians(lat_grid)

        u2d = self.strain_rate * x_m
        v2d = -self.strain_rate * y_m

        u = np.stack([u2d, u2d], axis=0)
        v = np.stack([v2d, v2d], axis=0)

        result = compute_fsle(
            lon,
            lat,
            self.times_s,
            u,
            v,
            d0_m=self.d0_m,
            df_m=self.df_m,
            direction=1,
            max_step_s=30.0,
        )

        center = number_of_points // 2

        return {
            "fsle": result["fsle"][center, center],
            "tau_s": result["tau_s"][center, center],
            "crossed_pairs": result["crossed_pairs"][center, center],
        }

    def test_coarse_and_fine_grids_match_analytic_solution(self):

        coarse = self.run_resolution(5)
        fine = self.run_resolution(9)

        expected_fsle = self.strain_rate

        expected_tau = (
            np.log(self.df_m / self.d0_m)
            / self.strain_rate
        )

        for name, result in [
            ("coarse", coarse),
            ("fine", fine),
        ]:
            with self.subTest(resolution=name):

                self.assertTrue(np.isfinite(result["fsle"]))
                self.assertTrue(np.isfinite(result["tau_s"]))

                self.assertAlmostEqual(
                    result["fsle"],
                    expected_fsle,
                    delta=expected_fsle * 0.01,
                )

                self.assertAlmostEqual(
                    result["tau_s"],
                    expected_tau,
                    delta=expected_tau * 0.01,
                )

                self.assertEqual(result["crossed_pairs"], 1)

    def test_resolution_change_does_not_create_large_fsle_difference(self):

        coarse = self.run_resolution(5)
        fine = self.run_resolution(9)

        relative_difference = (
            abs(coarse["fsle"] - fine["fsle"])
            / self.strain_rate
        )

        self.assertLess(relative_difference, 0.005)


if __name__ == "__main__":
    unittest.main()
