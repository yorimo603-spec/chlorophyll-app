
import unittest
import numpy as np

from backend.fsle_core_v2 import (
    EARTH_RADIUS_M,
    compute_fsle,
)


class TestFSLERandomNoise(unittest.TestCase):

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

        self.characteristic_speed = (
            self.strain_rate
            * max(
                np.max(np.abs(self.x_m)),
                np.max(np.abs(self.y_m)),
            )
        )

    def add_random_noise(self, relative_amplitude, seed):

        rng = np.random.default_rng(seed)

        amplitude = (
            self.characteristic_speed
            * relative_amplitude
        )

        noise_u = rng.normal(
            0.0, amplitude, size=self.u.shape[1:]
        )

        noise_v = rng.normal(
            0.0, amplitude, size=self.v.shape[1:]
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

    def test_random_noise_levels_remain_stable(self):

        reference = self.calculate(self.u, self.v)
        reference_fsle = reference["fsle"][self.center]

        self.assertTrue(np.isfinite(reference_fsle))

        for level in (0.001, 0.005, 0.01):

            with self.subTest(noise_level=level):

                u_noisy, v_noisy = self.add_random_noise(
                    level, seed=2026
                )

                result = self.calculate(u_noisy, v_noisy)
                noisy_fsle = result["fsle"][self.center]

                self.assertTrue(np.isfinite(noisy_fsle))
                self.assertGreater(noisy_fsle, 0.0)

                relative_difference = (
                    abs(noisy_fsle - reference_fsle)
                    / reference_fsle
                )

                self.assertLess(relative_difference, 0.10)

    def test_random_noise_is_reproducible(self):

        u1, v1 = self.add_random_noise(
            0.01, seed=2026
        )

        u2, v2 = self.add_random_noise(
            0.01, seed=2026
        )

        np.testing.assert_array_equal(u1, u2)
        np.testing.assert_array_equal(v1, v2)

        result1 = self.calculate(u1, v1)
        result2 = self.calculate(u2, v2)

        np.testing.assert_allclose(
            result1["fsle"],
            result2["fsle"],
            rtol=0.0,
            atol=0.0,
            equal_nan=True,
        )


if __name__ == "__main__":
    unittest.main()
