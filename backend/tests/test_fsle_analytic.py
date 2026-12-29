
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

    def test_solid_body_rotation_no_false_fsle(self):

        omega = 1.0e-4
        d0_m = 100.0
        df_m = 150.0

        lon = np.array([-0.02, 0.0, 0.02])
        lat = np.array([-0.02, 0.0, 0.02])
        times_s = np.array([0.0, 3600.0])

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        lon_rad = np.radians(lon_grid)
        lat_rad = np.radians(lat_grid)

        # Solid-body rotation in a local tangent plane.
        u2d = -omega * EARTH_RADIUS_M * lat_rad
        v2d = omega * EARTH_RADIUS_M * lon_rad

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
            max_step_s=10.0,
        )

        # At the central point, pure rotation should not
        # increase the separation from 100 m to 150 m.
        self.assertEqual(result["valid_pairs"][1, 1], 2)
        self.assertEqual(result["crossed_pairs"][1, 1], 0)

        self.assertTrue(
            np.isnan(result["fsle"][1, 1])
        )

        self.assertTrue(
            np.isnan(result["tau_s"][1, 1])
        )


    def test_forward_linear_shear(self):
        gamma = 1.0e-4
        d0_m = 100.0
        df_m = 400.0

        lon = np.array([-0.02, 0.0, 0.02])
        lat = np.array([-0.02, 0.0, 0.02])
        times_s = np.array([0.0, 50000.0])

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        # Linear shear: u = gamma * y, v = 0
        y_m = EARTH_RADIUS_M * np.radians(lat_grid)
        u2d = gamma * y_m
        v2d = np.zeros_like(u2d)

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
            max_step_s=30.0,
        )

        # The northward pair separates according to:
        # distance = D0 * sqrt(1 + (gamma * t)^2)
        expected_tau = (
            np.sqrt((df_m / d0_m) ** 2 - 1.0) / gamma
        )
        expected_fsle = np.log(df_m / d0_m) / expected_tau

        center_tau = result["tau_s"][1, 1]
        center_fsle = result["fsle"][1, 1]

        self.assertEqual(result["valid_pairs"][1, 1], 2)
        self.assertEqual(result["crossed_pairs"][1, 1], 1)

        self.assertAlmostEqual(
            center_tau,
            expected_tau,
            delta=30.0,
        )

        self.assertAlmostEqual(
            center_fsle,
            expected_fsle,
            delta=expected_fsle * 0.005,
        )
    def test_axisymmetric_vortex_no_radial_separation_growth(self):
        omega0 = 1.0e-4
        core_radius_m = 50.0

        d0_m = 5.0
        df_m = 10.0

        lon = np.linspace(-0.001, 0.001, 21)
        lat = np.linspace(-0.001, 0.001, 21)

        times_s = np.array([0.0, 600.0])

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        x_m = (
            EARTH_RADIUS_M
            * np.cos(np.radians(lat_grid))
            * np.radians(lon_grid)
        )

        y_m = EARTH_RADIUS_M * np.radians(lat_grid)

        radius_squared = x_m**2 + y_m**2

        # Smooth axisymmetric vortex with variable angular velocity.
        omega = omega0 * np.exp(
            -radius_squared / core_radius_m**2
        )

        # Tangential velocity only; no radial velocity.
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
            max_step_s=2.0,
        )

        # At the vortex center, radial distance is conserved.
        self.assertEqual(result["valid_pairs"][10, 10], 2)
        self.assertEqual(result["crossed_pairs"][10, 10], 0)

        self.assertTrue(
            np.isnan(result["fsle"][10, 10])
        )

        self.assertTrue(
            np.isnan(result["tau_s"][10, 10])
        )
        
    def test_linear_deformation_with_rotation(self):
        strain = 1.0e-4
        rotation = 0.5e-4

        d0_m = 100.0
        df_m = 300.0

        lon = np.linspace(-0.2, 0.2, 41)
        lat = np.linspace(-0.2, 0.2, 41)
        times_s = np.array([0.0, 30000.0])

        lon_grid, lat_grid = np.meshgrid(lon, lat)

        x_m = (
            EARTH_RADIUS_M
            * np.cos(np.radians(lat_grid))
            * np.radians(lon_grid)
        )
        y_m = EARTH_RADIUS_M * np.radians(lat_grid)

        # Linear deformation combined with solid rotation.
        u2d = strain * x_m - rotation * y_m
        v2d = rotation * x_m - strain * y_m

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

        # Independent analytical reference using the
        # matrix exponential of the linear velocity field.
        matrix = np.array([
            [strain, -rotation],
            [rotation, -strain],
        ])

        eigenvalues, eigenvectors = np.linalg.eig(matrix)
        inverse = np.linalg.inv(eigenvectors)

        def separation_at_time(initial_vector, time_s):
            exponential = np.diag(np.exp(eigenvalues * time_s))
            evolved = eigenvectors @ exponential @ inverse
            return float(np.linalg.norm(evolved @ initial_vector))

        expected_times = []

        for initial_vector in (
            np.array([d0_m, 0.0]),
            np.array([0.0, d0_m]),
        ):
            low = 0.0
            high = 30000.0

            self.assertGreaterEqual(
                separation_at_time(initial_vector, high),
                df_m,
            )

            for _ in range(60):
                middle = (low + high) / 2.0

                if separation_at_time(
                    initial_vector, middle
                ) >= df_m:
                    high = middle
                else:
                    low = middle

            expected_times.append((low + high) / 2.0)

        expected_tau = min(expected_times)
        expected_fsle = np.log(df_m / d0_m) / expected_tau

        center_tau = result["tau_s"][20, 20]
        center_fsle = result["fsle"][20, 20]

        self.assertEqual(result["valid_pairs"][20, 20], 2)
        self.assertEqual(result["crossed_pairs"][20, 20], 2)

        self.assertAlmostEqual(
            center_tau,
            expected_tau,
            delta=expected_tau * 0.01,
        )

        self.assertAlmostEqual(
            center_fsle,
            expected_fsle,
            delta=expected_fsle * 0.01,
        )

if __name__ == "__main__":
    unittest.main()
