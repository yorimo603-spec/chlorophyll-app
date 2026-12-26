"""Evite la fausse bande de fronts le long de la cote."""
import numpy as np
import fetch_fsle_wmop as w

old = w.regular_lat

def fill(f, n=8):
    """Prolonge la vitesse de la mer sur la terre (n cellules)."""
    for _ in range(n):
        p = np.pad(f, ((0, 0), (1, 1), (1, 1)), constant_values=np.nan)
        nb = (p[:, :-2, 1:-1], p[:, 2:, 1:-1], p[:, 1:-1, :-2], p[:, 1:-1, 2:])
        total = sum(np.nan_to_num(a) for a in nb)
        count = sum(np.isfinite(a) for a in nb)
        f = np.where(~np.isfinite(f) & (count > 0), total / np.maximum(count, 1), f)
    return f

w.regular_lat = lambda f, lat, new: fill(old(f, lat, new))
w.main()
