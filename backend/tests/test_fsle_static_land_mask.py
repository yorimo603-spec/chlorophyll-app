
import unittest
import numpy as np

from backend.fsle_core_v2 import _velocity_at


class TestFSLEStaticLandMask(unittest.TestCase):

    def test_time_varying_mask_can_make_land_appear_wet(self):
        lon = np.array([0.0, 1.0])
        lat = np.array([0.0, 1.0])
        times = np.array([0.0, 10.0, 20.0])

        u = np.ones((3, 2, 2), dtype=float)
        v = np.zeros((3, 2, 2), dtype=float)

        wet = np.ones((3, 2, 2), dtype=bool)

        # One geographic cell is land in the first time frame.
        wet[0, 1, 1] = False

        # The same cell incorrectly becomes wet in later frames.
        self.assertFalse(wet[0, 1, 1])
        self.assertTrue(wet[1, 1, 1])
        self.assertTrue(wet[2, 1, 1])

        early = _velocity_at(
            lon, lat, times, u, v, wet,
            5.0, 0.5, 0.5
        )

        later = _velocity_at(
            lon, lat, times, u, v, wet,
            15.0, 0.5, 0.5
        )

        # Early sampling rejects the land-containing cell.
        self.assertIsNone(early)

        # Diagnostic: later sampling accepts the same location.
        self.assertIsNotNone(later)


if __name__ == "__main__":
    unittest.main()
