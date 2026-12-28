
import unittest
import numpy as np

from backend.fsle_core_v2 import _velocity_at


class TestFSLETemporalResolution(unittest.TestCase):

    PERIOD = 24.0 * 3600.0

    def calculate_max_error(self, interval_hours):
        interval_s = interval_hours * 3600.0

        times = np.arange(
            0.0,
            self.PERIOD + interval_s,
            interval_s
        )

        phase = 2.0 * np.pi * times / self.PERIOD

        u_values = np.sin(phase)
        v_values = 0.5 * np.cos(phase)

        u = np.broadcast_to(
            u_values[:, None, None],
            (len(times), 2, 2)
        ).copy()

        v = np.broadcast_to(
            v_values[:, None, None],
            (len(times), 2, 2)
        ).copy()

        wet = np.ones(u.shape, dtype=bool)

        lon = np.array([0.0, 1.0])
        lat = np.array([0.0, 1.0])

        errors = []

        for t0, t1 in zip(times[:-1], times[1:]):
            for fraction in (0.25, 0.50, 0.75):
                t = t0 + fraction * (t1 - t0)

                result = _velocity_at(
                    lon,
                    lat,
                    times,
                    u,
                    v,
                    wet,
                    t,
                    0.5,
                    0.5
                )

                self.assertIsNotNone(result)

                exact_u = np.sin(
                    2.0 * np.pi * t / self.PERIOD
                )

                exact_v = 0.5 * np.cos(
                    2.0 * np.pi * t / self.PERIOD
                )

                errors.append(
                    abs(result[0] - exact_u)
                )

                errors.append(
                    abs(result[1] - exact_v)
                )

        return max(errors)

    def test_temporal_resolution_improves_accuracy(self):

        error_24h = self.calculate_max_error(24)
        error_12h = self.calculate_max_error(12)
        error_6h = self.calculate_max_error(6)

        self.assertGreater(error_24h, error_12h)
        self.assertGreater(error_12h, error_6h)

        self.assertLess(error_6h, 0.22)


if __name__ == "__main__":
    unittest.main()
