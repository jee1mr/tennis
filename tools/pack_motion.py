"""Build the small offline motion library. Requires Python 3, NumPy and SciPy.

Use the unmodified data.zip from https://doi.org/10.6084/m9.figshare.32085123.v1
or a folder containing just the listed full-resolution .trc trials (P04.trc etc).
Usage: python tools/pack_motion.py /path/to/data.zip

Derived from Emmerson, Needham, Williams and Colyer (2026), CC BY 4.0.
See CREDITS.md for attribution and changes.
"""
import base64
import io
import json
import sys
import zipfile
from pathlib import Path
from functools import lru_cache
import numpy as np
from scipy.ndimage import gaussian_filter1d

# Trial, contact frame (zero based), scale to an adult player of ~1.85 m.
# Markers are at 200 Hz. The horizontal wrist speed peaks before contact.
CLIPS = {
    "serveL": (6, 848, .974),
    "serveR": (4, 1343, 1.007),
    "drive": (6, 3095, .974),
    "driveLow": (4, 4686, 1.007),
    "driveHigh": (4, 2225, 1.007),
    "driveStep": (7, 2187, 1.089),
    "two": (6, 4278, .974),
    "twoLow": (6, 2704, .974),
    "twoHigh": (4, 1805, 1.007),
    "one": (7, 2608, 1.089),
    "oneHigh": (7, 1751, 1.089),
    "cut": (9, 1711, .976),
    "run": (4, 5370, 1.007),
}
RATE = 50
ROOT = Path(__file__).resolve().parents[1]


@lru_cache(None)
def read(trial):
    name = f'P{trial:02d}'
    source = Path(sys.argv[1])
    if source.is_dir():
        contents = (source / f'{name}.trc').read_bytes()
    else:
        with zipfile.ZipFile(source) as z:
            contents = z.read(f'data/{name}/drill_01/full_resolution/8cam_200fps_keypoints.trc')
    data = np.loadtxt(io.BytesIO(contents), skiprows=6, usecols=range(2, 101))
    return data.reshape(-1, 33, 3) / 1000


def convert(label, spec):
    trial, at, scale = spec
    a = read(trial).copy()
    # Work in a common right-handed player's frame, +Y up, -Z toward the net.
    # Keep torso/limb landmarks, combine the toe markers, drop finger markers.
    a[:, 17] = a[:, 17:19].mean(1)
    a[:, 18] = a[:, 19]
    a[:, 19] = a[:, 20:22].mean(1)
    a[:, 20] = a[:, 22]
    a = a[:, :21].copy()
    if trial == 6:
        a[:, :, 0] *= -1
        a = a[:, [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 19, 20, 17, 18]]
    # Reduce optical jitter with zero phase filtering. Keep fast wrist action.
    smooth = gaussian_filter1d(a, 3.2, axis=0)
    smooth[:, 7:11] = gaussian_filter1d(a[:, 7:11], 1.65, axis=0)
    smooth[:, :5] = gaussian_filter1d(a[:, :5], 5, axis=0)
    step = 200 // RATE
    lead = 118 if label.startswith('serve') else 33
    seq = smooth[at-lead*step:at+step*36:step].copy()
    seq -= seq[lead, 11:13].mean(0) * [1, 0, 1]
    seq *= scale
    assert np.isfinite(seq).all() and abs(seq).max() < 12
    return [lead, base64.b64encode(np.rint(seq * 1000).astype('<i2').tobytes()).decode()]


if __name__ == '__main__':
    clips = {label: convert(label, spec) for label, spec in CLIPS.items()}
    js = '// Emmerson et al. (2026), CC BY 4.0. Adapted 3D joint samples. See CREDITS.md.\n'
    js += 'const motionData = ' + json.dumps(dict(hz=RATE, clips=clips), indent=1) + ';\n'
    (ROOT / 'assets' / 'motion.js').write_text(js)
