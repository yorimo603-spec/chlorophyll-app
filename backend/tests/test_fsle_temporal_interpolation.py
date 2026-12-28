import unittest
import numpy as np

from backend.fsle_core_v2 import _velocity_at


class TestFSLETemporalInterpolation(unittest.TestCase):

    def setUp(self):
        self.lon = np.array([0.0, 1.0])
        self.lat = np.array([0.0, 1.0])
        self.times = np.array([0.0, 10.0])

        self.u = np.array([
            [[0.0, 0.0],
             [0.0, 0.0]],

            [[10.0, 10.0],
             [10.0, 10.0]]
        ])

        self.v = np.array([
            [[2.0, 2.0],
             [2.0, 2.0]],

            [[6.0, 6.0],
             [6.0, 6.0]]
        ])

        self.wet = np.ones((2, 2, 2), dtype=bool)

    def sample(self, time):
        return _velocity_at(
            self.lon,
            self.lat,
            self.times,
            self.u,
            self.v,
            self.wet,
            time,
            0.5,
            0.5
        )

    def test_first_time_value(self):
        result = self.sample(0.0)
        self.assertEqual(result, (0.0, 2.0))

    def test_middle_time_linear_interpolation(self):
        result = self.sample(5.0)
        self.assertAlmostEqual(result[0], 5.0)
        self.assertAlmostEqual(result[1], 4.0)

    def test_last_time_value(self):
        result = self.sample(10.0)
        self.assertEqual(result, (10.0, 6.0))

    def test_quarter_time_interpolation(self):
        result = self.sample(2.5)
        self.assertAlmostEqual(result[0], 2.5)
        self.assertAlmostEqual(result[1], 3.0)

    def test_outside_time_is_rejected(self):
        self.assertIsNone(self.sample(-1.0))
        self.assertIsNone(self.sample(11.0))


if __name__ == "__main__":
    unittest.main()
