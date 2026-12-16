"""Package court sound for offline Web Audio.

Run with Python 3, numpy, scipy and ffmpeg on PATH. Pass the directory of
CC0 Freesound HQ previews, each named by its numeric id, e.g. 418547.mp3.
Source pages, authors and licences are listed in CREDITS.md.
"""
from functools import lru_cache
from pathlib import Path
import base64
import json
import subprocess as sp
import sys
import numpy as np
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1]
RATE = 24000
# Original rally sounds, at the original sample rate.
CORE = [
    ('drive', 418547, .51, .52), ('return', 710041, .46, .48),
    ('bounce', 394355, 2.32, .32), ('step', 187343, .02, .30),
]
# Sound id, excerpt start and duration in seconds, high and low pass in Hz.
CLIPS = [
    ('centre', 662266, .045, .212, 90, 6850),
    ('pop', 662266, 1.043, .195, 80, 7000),
    ('cut', 662266, 5.706, .28, 85, 7000),
    ('block', 662266, 7.63, .24, 90, 7000),
    ('string', 662266, 10.876, .21, 78, 7300),
    ('frame', 662266, 13.98, .23, 102, 6600),
    ('court', 490341, 7.808, .204, 130, 4560),
    ('distant', 490341, 5.182, .187, 140, 5180),
    ('half', 394355, 3.01, .242, 63, 5200),
    ('skip', 394355, 3.51, .26, 79, 4300),
    ('foot1', 732563, 1.355, .21, 100, 5000),
    ('foot2', 732563, 2.69, .215, 100, 5000),
    ('foot3', 732563, 6.435, .232, 105, 5200),
    ('squeak', 88502, 1.66, .276, 225, 5500),
    ('grip', 88502, 3.36, .268, 225, 5500),
    ('plant', 88502, 2.062, .24, 290, 4250),
    ('drag', 88502, 5.701, .37, 330, 4200),
    ('cord', 788265, 3.48, .32, 110, 4400),
    ('roar', 490341, 20.76, 1.47, 95, 10000),
    ('clap', 490341, 24.21, 4.55, 95, 10000),
    ('applause', 432334, .39, 5.57, 150, 7700),
    ('breath1', 844843, 28.44, .72, 166, 4400),
    ('breath2', 844843, 31.84, .76, 155, 4550),
    ('breath3', 844843, 34.86, .69, 187, 4900),
    ('stands', 640053, 21.62, 10.01, 210, 3900),
]


def ff(*args, data=None):
    return sp.check_output(['ffmpeg', '-nostdin', '-v', 'error', *map(str, args), '-'], input=data)


@lru_cache(None)
def source(number):
    pcm = ff('-i', Path(sys.argv[1]) / f'{number}.mp3', '-ac', 1, '-ar', RATE, '-f', 's16le')
    return np.frombuffer(pcm, np.int16).astype(float) / 32768


def encode(pcm, rate, kind, filters, bitrate):
    raw = ff('-f', kind, '-ar', rate, '-ac', '1', '-i', '-', '-af', filters,
             '-b:a', bitrate, '-f', 'mp3', data=pcm.tobytes())
    return base64.b64encode(raw).decode()


def core(number, start, seconds):
    pcm = ff('-ss', start, '-t', seconds, '-i', Path(sys.argv[1]) / f'{number}.mp3',
             '-ac', 1, '-ar', 44100, '-f', 's16le')
    a = np.frombuffer(pcm, np.int16)
    m = int(np.abs(a).max())
    a = a[max(0, np.argmax(np.abs(a)>m*.12)-130):]
    t = len(a) / 44100
    return encode(a, 44100, 's16le', f'volume={26500/m},afade=t=out:st={t*.72}:d={t*.28}', '128k')


def clip(key, number, start, seconds, hp, lp):
    a = source(number)[int(start*RATE):int((start+seconds)*RATE)]
    if key == 'stands':
        # Filter wind before normalization. The player cross-fades the ends after decoding.
        a = sosfilt(butter(3, [hp, lp], fs=RATE, btype='bandpass', output='sos'), a)
        a *= .103 / np.std(a)
        return encode(np.tanh(a).astype('f'), RATE, 'f32le', 'anull', '80k')
    if seconds < 1:
        a = a[max(0, np.argmax(abs(a)>abs(a).max()*.12)-150):]
    a = (a/(abs(a).max()+1e-8)*.76).astype('f')
    secs = len(a)/RATE
    fade = .013 if key.startswith('breath') else .001 if secs < .6 else .12
    filters = (f'highpass=f={hp},lowpass=f={lp},afade=in:st=0:d={fade},'
               f'afade=out:st={secs*.7}:d={secs*.3}')
    return encode(a, RATE, 'f32le', filters, '112k')


def swish():
    # Air noise is highest as the racket accelerates into the contact zone.
    t = np.arange(int(.188 * RATE)) / RATE
    noise = np.random.default_rng(23).standard_normal(len(t))
    def band(lo, hi):
        return sosfilt(butter(3, [lo, hi], fs=RATE, btype='bandpass', output='sos'), noise)
    body = band(140, 740) * np.exp(-((t - .092) / .039) ** 2)
    edge = band(640, 2800) * np.exp(-((t - .105) / .029) ** 2)
    a = body + .24 * edge
    return encode((a * .69 / abs(a).max()).astype('f'), RATE, 'f32le', 'anull', '96k')


def exertion(pitch, dip, length):
    # One CC0 actor throughout. Shape the breath into a short onset and a
    # longer, open vowel. A quieter return trails away earlier than a drive.
    raw = source(363835)[int(.56*RATE):int(1.42*RATE)]
    t = np.arange(round(length*RATE)) / (length*RATE)
    speed = np.interp(t, [0, .08, .23, .32, .56, .72, 1], pitch)
    a = np.interp(np.cumsum(speed), np.arange(len(raw)), raw, right=0)
    a = sosfilt(butter(2, [154, 3650], fs=RATE, btype='bandpass', output='sos'), a)
    a *= np.interp(t, [0, .065, .105, .21, .36, .49, .58, .72, .84, .92, .985, 1],
                   [0, .56, .78, dip, .97, 1, .93, .76, .53, .22, .025, 0])
    return encode((a * .68 / abs(a).max()).astype('f'), RATE, 'f32le', 'anull', '112k')


if __name__ == '__main__':
    data = {key: core(*spec) for key, *spec in CORE}
    data.update({key: clip(key, *spec) for key, *spec in CLIPS})
    data['swish'] = swish()
    data['push'] = exertion([.99, 1.11, 1.16, 1.19, 1.13, 1.03, .96], .50, .52)
    data['lift'] = exertion([1.08, 1.24, 1.31, 1.38, 1.36, 1.24, 1.03], .32, .59)
    data['reach'] = exertion([1.01, 1.14, 1.19, 1.29, 1.28, 1.23, .89], .41, .65)
    data['driveVoice'] = exertion([1.06, 1.14, 1.24, 1.23, 1.18, .98, .86], .29, .575)
    out = ROOT / 'assets' / 'court-audio.js'
    out.write_text('// Offline CC0 court recordings. See CREDITS.md.\nconst courtAudio = '
                   + json.dumps(data, indent=1) + ';\n')
