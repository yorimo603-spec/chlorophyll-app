
import unittest
import numpy as np

from backend.fsle_core_v2 import (
    EARTH_RADIUS_M,
    compute_fsle,
)


class TestFSLENoise(unittest.TestCase):

    def setUp(self):
        self.strain_rate = 1.0e-4
        self.times_s = np.array([0.0, 18000.0])

        self.lon = np.linspace(-0.04, 0.04, 9)
        self.lat = np.linspace(-0.04, 0.04, 9)

        lon_grid, lat_grid = np.meshgrid(self.lon, self.lat)

        self.x_m = (
            EARTH_RADIUS_M
            * np.cos(np.radians(lat_grid))
            * np.radians(lon_grid)
        )

        self.y_m = EARTH_RADIUS_M * np.radians(lat_grid)

        u2d = self.strain_rate * self.x_m
        v2d = -self.strain_rate * self.y_m

        self.u = np.stack([u2d, u2d], axis=0)
        self.v = np.stack([v2d, v2d], axis=0)

        self.center = (4, 4)

    def add_smooth_noise(self, amplitude):

        x_scale = np.max(np.abs(self.x_m))
        y_scale = np.max(np.abs(self.y_m))

        noise_u = (
            amplitude
            * np.sin(np.pi * self.x_m / x_scale)
            * np.cos(np.pi * self.y_m / y_scale)
        )

        noise_v = (
            amplitude
            * np.cos(np.pi * self.x_m / x_scale)
            * np.sin(np.pi * self.y_m / y_scale)
        )

        u_noisy = self.u + noise_u[np.newaxis, :, :]
        v_noisy = self.v + noise_v[np.newaxis, :, :]

        return u_noisy, v_noisy

    def calculate(self, u, v):

        return compute_fsle(
            self.lon,
            self.lat,
            self.times_s,
            u,
            v,
            d0_m=100.0,
            df_m=400.0,
            direction=1,
            max_step_s=30.0,
        )

    def test_zero_noise_matches_reference(self):

        result = self.calculate(self.u, self.v)

        fsle = result["fsle"][self.center]

        self.assertTrue(np.isfinite(fsle))

        self.assertAlmostEqual(
            fsle,
            self.strain_rate,
            delta=self.strain_rate * 0.01,
        )

    def test_small_smooth_noise_preserves_reasonable_fsle(self):

        characteristic_speed = (
            self.strain_rate
            * max(
                np.max(np.abs(self.x_m)),
                np.max(np.abs(self.y_m)),
            )
        )

        noise_amplitude = characteristic_speed * 0.01

        u_noisy, v_noisy = self.add_smooth_noise(
            noise_amplitude
        )

        result = self.calculate(u_noisy, v_noisy)

        noisy_fsle = result["fsle"][self.center]

        self.assertTrue(np.isfinite(noisy_fsle))
        self.assertGreater(noisy_fsle, 0.0)

        relative_difference = (
            abs(noisy_fsle - self.strain_rate)
            / self.strain_rate
        )

        self.assertLess(relative_difference, 0.05)

    def test_noise_calculation_is_reproducible(self):

        u_noisy, v_noisy = self.add_smooth_noise(
            self.strain_rate * 100.0 * 0.01
        )

        first = self.calculate(u_noisy, v_noisy)
        second = self.calculate(u_noisy, v_noisy)

        np.testing.assert_allclose(
            first["fsle"],
            second["fsle"],
            rtol=0.0,
            atol=0.0,
            equal_nan=True,
        )


if __name__ == "__main__":
    unittest.main()
