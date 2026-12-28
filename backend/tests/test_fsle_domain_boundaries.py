
import unittest
import numpy as np

from backend.fsle_core_v2 import (
    _spatial_sample,
    _velocity_at,
    _rk4_step,
)


class TestFSLEDomainBoundaries(unittest.TestCase):

    def setUp(self):
        self.lon = np.array([0.0, 0.01])
        self.lat = np.array([0.0, 0.01])
        self.times = np.array([0.0, 10.0])

        self.u = np.ones((2, 2, 2), dtype=float)
        self.v = np.zeros((2, 2, 2), dtype=float)
        self.wet = np.ones((2, 2, 2), dtype=bool)

    def test_inside_domain_accepts_sample(self):
        result = _spatial_sample(
            self.lon,
            self.lat,
            self.u[0],
            self.v[0],
            self.wet[0],
            0.005,
            0.005
        )

        self.assertIsNotNone(result)

    def test_longitude_outside_domain_is_rejected(self):
        for x in (-0.001, 0.011):
            with self.subTest(longitude=x):
                result = _spatial_sample(
                    self.lon,
                    self.lat,
                    self.u[0],
                    self.v[0],
                    self.wet[0],
                    x,
                    0.005
                )

                self.assertIsNone(result)

    def test_latitude_outside_domain_is_rejected(self):
        for y in (-0.001, 0.011):
            with self.subTest(latitude=y):
                result = _spatial_sample(
                    self.lon,
                    self.lat,
                    self.u[0],
                    self.v[0],
                    self.wet[0],
                    0.005,
                    y
                )

                self.assertIsNone(result)

    def test_time_outside_domain_is_rejected(self):
        for t in (-1.0, 11.0):
            with self.subTest(time=t):
                result = _velocity_at(
                    self.lon,
                    self.lat,
                    self.times,
                    self.u,
                    self.v,
                    self.wet,
                    t,
                    0.005,
                    0.005
                )

                self.assertIsNone(result)

    def test_rk4_stops_when_particle_exits_domain(self):
        u = np.full((2, 2, 2), 100.0)
        v = np.zeros((2, 2, 2))

        result = _rk4_step(
            self.lon,
            self.lat,
            self.times,
            u,
            v,
            self.wet,
            0.0,
            np.array([0.009, 0.005]),
            10.0
        )

        self.assertIsNone(result)


if __name__ == "__main__":
    unittest.main()
