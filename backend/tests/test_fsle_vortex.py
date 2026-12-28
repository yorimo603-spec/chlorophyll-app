
import unittest
import numpy as np

from backend.fsle_core_v2 import compute_fsle, EARTH_RADIUS_M


class TestFSLEDifferentialVortex(unittest.TestCase):

    def test_axisymmetric_vortex_center_no_false_separation(self):
        # Differential vortex:
        # angular velocity decreases with distance from the center.
        omega0 = 2.0e-4
        vortex_scale_m = 1200.0

        d0_m = 300.0
        df_m = 390.0

        # Fine, symmetric grid around the vortex center.
        lon = np.linspace(-0.008, 0.008, 17)
        lat = np.linspace(-0.008, 0.008, 17)

        times_s = np.array([0.0, 600.0])

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        # Local tangent-plane coordinates in metres.
        x_m = (
            EARTH_RADIUS_M
            * np.cos(np.radians(lat_grid))
            * np.radians(lon_grid)
        )
        y_m = EARTH_RADIUS_M * np.radians(lat_grid)

        radius_squared = x_m**2 + y_m**2

        # Differential angular velocity.
        omega = omega0 * np.exp(
            -radius_squared / vortex_scale_m**2
        )

        # Axisymmetric, non-divergent vortex field.
        u2d = -omega * y_m
        v2d = omega * x_m

        u = np.stack([u2d, u2d], axis=0)
        v = np.stack([v2d, v2d], axis=0)

        result = compute_fsle(
            lon,
            lat,
            times_s,
            u,
            v,
            d0_m=d0_m,
            df_m=df_m,
            direction=1,
            max_step_s=5.0,
        )

        center = (8, 8)

        # Both initial particle pairs must be valid.
        self.assertEqual(
            result["valid_pairs"][center],
            2,
        )

        # Rotation around the vortex center must not
        # create a false first-passage event at the center.
        self.assertEqual(
            result["crossed_pairs"][center],
            0,
        )

        self.assertTrue(
            np.isnan(result["fsle"][center])
        )

        self.assertTrue(
            np.isnan(result["tau_s"][center])
        )


if __name__ == "__main__":
    unittest.main()
