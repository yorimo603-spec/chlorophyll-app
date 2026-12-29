
import unittest
import numpy as np

from backend.fsle_core_v2 import compute_fsle, EARTH_RADIUS_M


class TestFSLESensitivity(unittest.TestCase):

    def setUp(self):
        self.strain_rate = 1.0e-4

        self.lon = np.array([-0.02, 0.0, 0.02])
        self.lat = np.array([-0.02, 0.0, 0.02])
        self.times_s = np.array([0.0, 18000.0])

        lon_grid, lat_grid = np.meshgrid(self.lon, self.lat)

        x_m = (
            EARTH_RADIUS_M
            * np.cos(np.radians(lat_grid))
            * np.radians(lon_grid)
        )
        y_m = EARTH_RADIUS_M * np.radians(lat_grid)

        u2d = self.strain_rate * x_m
        v2d = -self.strain_rate * y_m

        self.u = np.stack([u2d, u2d], axis=0)
        self.v = np.stack([v2d, v2d], axis=0)

    def calculate_center(self, d0_m, df_m):

        return compute_fsle(
            self.lon,
            self.lat,
            self.times_s,
            self.u,
            self.v,
            d0_m=d0_m,
            df_m=df_m,
            direction=1,
            max_step_s=30.0,
        )

    def test_fsle_stability_when_distances_scale_together(self):

        distance_cases = [
            (50.0, 200.0),
            (100.0, 400.0),
            (200.0, 800.0),
        ]

        for d0_m, df_m in distance_cases:

            with self.subTest(d0_m=d0_m, df_m=df_m):

                result = self.calculate_center(d0_m, df_m)

                fsle = result["fsle"][1, 1]
                tau = result["tau_s"][1, 1]

                expected_tau = (
                    np.log(df_m / d0_m)
                    / self.strain_rate
                )

                self.assertTrue(np.isfinite(fsle))
                self.assertTrue(np.isfinite(tau))

                self.assertAlmostEqual(
                    fsle,
                    self.strain_rate,
                    delta=self.strain_rate * 0.01,
                )

                self.assertAlmostEqual(
                    tau,
                    expected_tau,
                    delta=expected_tau * 0.01,
                )

                self.assertEqual(
                    result["crossed_pairs"][1, 1],
                    1,
                )

    def test_fsle_changes_consistently_with_separation_ratio(self):

        distance_cases = [
            (100.0, 200.0),
            (100.0, 400.0),
        ]

        for d0_m, df_m in distance_cases:

            with self.subTest(d0_m=d0_m, df_m=df_m):

                result = self.calculate_center(d0_m, df_m)

                fsle = result["fsle"][1, 1]
                tau = result["tau_s"][1, 1]

                expected_tau = (
                    np.log(df_m / d0_m)
                    / self.strain_rate
                )

                self.assertTrue(np.isfinite(fsle))
                self.assertTrue(np.isfinite(tau))

                self.assertAlmostEqual(
                    tau,
                    expected_tau,
                    delta=expected_tau * 0.01,
                )

                self.assertAlmostEqual(
                    fsle,
                    np.log(df_m / d0_m) / tau,
                    delta=1.0e-12,
                )

                self.assertAlmostEqual(
                    fsle,
                    self.strain_rate,
                    delta=self.strain_rate * 0.01,
                )


if __name__ == "__main__":
    unittest.main()
