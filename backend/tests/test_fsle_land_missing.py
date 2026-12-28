
import unittest
import numpy as np

from backend.fsle_core_v2 import (
    _spatial_sample,
    _velocity_at,
    _rk4_step,
)


class TestFSLELandAndMissingData(unittest.TestCase):

    def setUp(self):
        self.lon = np.array([0.0, 1.0])
        self.lat = np.array([0.0, 1.0])

        self.u = np.ones((2, 2, 2), dtype=float)
        self.v = np.ones((2, 2, 2), dtype=float)

        self.wet = np.ones((2, 2, 2), dtype=bool)

    def test_all_wet_cell_accepts_sample(self):
        result = _spatial_sample(
            self.lon, self.lat,
            self.u[0], self.v[0],
            self.wet[0],
            0.5, 0.5
        )

        self.assertIsNotNone(result)
        self.assertAlmostEqual(result[0], 1.0)
        self.assertAlmostEqual(result[1], 1.0)

    def test_land_corner_rejects_sample(self):
        wet = self.wet[0].copy()
        wet[1, 1] = False

        result = _spatial_sample(
            self.lon, self.lat,
            self.u[0], self.v[0],
            wet,
            0.5, 0.5
        )

        self.assertIsNone(result)

    def test_nan_in_u_rejects_sample(self):
        u = self.u[0].copy()
        u[1, 1] = np.nan

        result = _spatial_sample(
            self.lon, self.lat,
            u, self.v[0],
            self.wet[0],
            0.5, 0.5
        )

        self.assertIsNone(result)

    def test_nan_in_v_rejects_sample(self):
        v = self.v[0].copy()
        v[1, 1] = np.nan

        result = _spatial_sample(
            self.lon, self.lat,
            self.u[0], v,
            self.wet[0],
            0.5, 0.5
        )

        self.assertIsNone(result)

    def test_missing_time_slice_rejects_velocity(self):
        u = self.u.copy()
        u[1, 1, 1] = np.nan

        result = _velocity_at(
            self.lon, self.lat,
            np.array([0.0, 10.0]),
            u, self.v, self.wet,
            5.0, 0.5, 0.5
        )

        self.assertIsNone(result)

    def test_rk4_stops_when_intermediate_data_is_missing(self):
        u = self.u.copy()
        u[1, 1, 1] = np.nan

        result = _rk4_step(
            self.lon, self.lat,
            np.array([0.0, 10.0]),
            u, self.v, self.wet,
            0.0,
            np.array([0.5, 0.5]),
            10.0
        )

        self.assertIsNone(result)


if __name__ == "__main__":
    unittest.main()
