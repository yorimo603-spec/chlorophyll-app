
import unittest
import numpy as np

from backend.fsle_core_v2 import _rk4_step


class TestFSLELandBarrier(unittest.TestCase):

    def test_large_rk4_step_can_skip_narrow_land_barrier(self):
        # Regular grid with a narrow vertical land barrier at longitude 0.
        lon = np.arange(-0.10, 0.101, 0.01)
        lat = np.array([-0.01, 0.01])
        times = np.array([0.0, 11000.0])

        shape = (2, len(lat), len(lon))

        # Constant eastward velocity.
        u = np.ones(shape, dtype=float)
        v = np.zeros(shape, dtype=float)

        # All ocean except one narrow land column.
        wet = np.ones(shape, dtype=bool)
        land_index = int(np.where(np.isclose(lon, 0.0))[0][0])
        wet[:, :, land_index] = False

        start = np.array([-0.035, 0.0])

        result = _rk4_step(
            lon,
            lat,
            times,
            u,
            v,
            wet,
            0.0,
            start,
            11000.0,
        )

        # Diagnostic: current RK4 stages may jump across the barrier.
        self.assertIsNotNone(result)

        self.assertLess(start[0], 0.0)
        self.assertGreater(result[0], 0.0)

        # Confirm the barrier itself is land.
        self.assertFalse(wet[0, 0, land_index])


if __name__ == "__main__":
    unittest.main()
