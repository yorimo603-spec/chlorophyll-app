
import unittest
import numpy as np

from backend.fsle_core_v2 import (
    _haversine_m,
    _spatial_sample,
    compute_fsle,
)


class TestFSLECoreV2(unittest.TestCase):

    def test_haversine_distance(self):
        lon2 = np.degrees(1000.0 / 6371000.0)
        distance = _haversine_m(0, 0, lon2, 0)
        self.assertAlmostEqual(distance, 1000.0, places=5)

    def test_land_corner_is_rejected(self):
        axis = np.array([0.0, 1.0])
        u = np.ones((2, 2))
        v = np.ones((2, 2))
        wet = np.ones((2, 2), dtype=bool)
        wet[1, 1] = False

        result = _spatial_sample(
            axis, axis, u, v, wet, 0.5, 0.5
        )
        self.assertIsNone(result)

    def test_zero_velocity_no_false_crossing(self):
        lon = np.array([-0.1, 0.0, 0.1])
        lat = np.array([-0.1, 0.0, 0.1])
        times = np.array([0.0, 3600.0])

        shape = (2, 3, 3)
        u = np.zeros(shape)
        v = np.zeros(shape)

        result = compute_fsle(
            lon, lat, times, u, v,
            d0_m=100.0,
            df_m=200.0,
            direction=1,
            max_step_s=300.0,
        )

        self.assertFalse(np.isfinite(result["fsle"]).any())
        self.assertEqual(result["crossed_pairs"].sum(), 0)
        self.assertGreater(result["valid_pairs"][1, 1], 0)

    def test_invalid_direction(self):
        lon = np.array([0.0, 1.0])
        lat = np.array([0.0, 1.0])
        times = np.array([0.0, 1.0])
        u = np.zeros((2, 2, 2))
        v = np.zeros((2, 2, 2))

        with self.assertRaises(ValueError):
            compute_fsle(
                lon, lat, times, u, v, direction=0
            )

    def test_linear_strain_matches_theoretical_fsle(self):
        earth_radius = 6371000.0
        strain_rate = 1.0e-4

        lon = np.linspace(-0.1, 0.1, 9)
        lat = np.linspace(-0.1, 0.1, 9)
        times = np.array([0.0, 7200.0])

        x = earth_radius * np.radians(lon)
        y = earth_radius * np.radians(lat)

        u2d = strain_rate * x[np.newaxis, :]
        v2d = -strain_rate * y[:, np.newaxis]

        shape = (2, len(lat), len(lon))

        u = np.broadcast_to(u2d, shape).copy()
        v = np.broadcast_to(v2d, shape).copy()

        result = compute_fsle(
            lon, lat, times, u, v,
            d0_m=500.0,
            df_m=1000.0,
            direction=1,
            max_step_s=30.0,
        )

        center = (len(lat) // 2, len(lon) // 2)

        calculated = result["fsle"][center]

        theoretical = strain_rate

        self.assertTrue(np.isfinite(calculated))
        self.assertAlmostEqual(
            calculated,
            theoretical,
            delta=theoretical * 0.01,
        )

        self.assertGreater(
            result["crossed_pairs"][center],
            0
        )

    def test_solid_body_rotation_has_no_false_stretching(self):
        omega = 1e-4

        lon_axis = np.linspace(-0.02, 0.02, 41)
        lat_axis = np.linspace(-0.02, 0.02, 41)
        lon, lat = np.meshgrid(lon_axis, lat_axis)

        earth_radius = 6371000.0
        x = np.deg2rad(lon) * earth_radius * np.cos(0.0)
        y = np.deg2rad(lat) * earth_radius

        u = -omega * y
        v = omega * x

        times_s = np.array([0.0, 3600.0])

        result = compute_fsle(
            lon,
            lat,
            times_s,
            u,
            v,
            d0_m=100.0,
            df_m=200.0,
            direction=1,
            max_step_s=10.0,
        )

        center = (20, 20)

        self.assertEqual(result["valid_pairs"][center], 2)
        self.assertEqual(result["crossed_pairs"][center], 0)
        self.assertFalse(np.isfinite(result["fsle"][center]))
if __name__ == "__main__":
    unittest.main()
