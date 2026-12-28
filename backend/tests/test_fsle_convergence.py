
import unittest
import numpy as np

from backend.fsle_core_v2 import compute_fsle, EARTH_RADIUS_M


class TestFSLENumericalConvergence(unittest.TestCase):

    def setUp(self):
        self.strain_rate = 1.0e-4
        self.d0_m = 100.0
        self.df_m = 400.0

        self.expected_tau_s = (
            np.log(self.df_m / self.d0_m)
            / self.strain_rate
        )

        self.expected_fsle = self.strain_rate

        self.lon = np.array([-0.02, 0.0, 0.02])
        self.lat = np.array([-0.02, 0.0, 0.02])
        self.times_s = np.array([0.0, 18000.0])

        lon_grid, lat_grid = np.meshgrid(
            self.lon, self.lat
        )

        lon_rad = np.radians(lon_grid)
        lat_rad = np.radians(lat_grid)

        u2d = (
            self.strain_rate
            * EARTH_RADIUS_M
            * np.cos(lat_rad)
            * lon_rad
        )

        v2d = (
            -self.strain_rate
            * EARTH_RADIUS_M
            * lat_rad
        )

        self.u = np.stack([u2d, u2d], axis=0)
        self.v = np.stack([v2d, v2d], axis=0)

    def test_forward_convergence(self):
        self.check_convergence(direction=1)

    def test_backward_convergence(self):
        self.check_convergence(direction=-1)

    def check_convergence(self, direction):

        step_sizes = [1800.0, 900.0, 450.0, 225.0]
        tau_errors = []
        fsle_errors = []

        for step_size in step_sizes:

            result = compute_fsle(
                self.lon,
                self.lat,
                self.times_s,
                self.u,
                self.v,
                d0_m=self.d0_m,
                df_m=self.df_m,
                direction=direction,
                max_step_s=step_size,
            )

            tau = result["tau_s"][1, 1]
            fsle = result["fsle"][1, 1]

            self.assertTrue(np.isfinite(tau))
            self.assertTrue(np.isfinite(fsle))

            self.assertEqual(
                result["crossed_pairs"][1, 1],
                1,
            )

            tau_errors.append(
                abs(tau - self.expected_tau_s)
            )

            fsle_errors.append(
                abs(fsle - self.expected_fsle)
            )

        # The finest integration step must improve
        # or preserve the error relative to the coarsest step.
        self.assertLess(
            tau_errors[-1],
            tau_errors[0],
        )

        self.assertLess(
            fsle_errors[-1],
            fsle_errors[0],
        )

        # Final numerical error must remain below 0.5%.
        self.assertLessEqual(
            tau_errors[-1],
            self.expected_tau_s * 0.005,
        )

        self.assertLessEqual(
            fsle_errors[-1],
            self.expected_fsle * 0.005,
        )


if __name__ == "__main__":
    unittest.main()
