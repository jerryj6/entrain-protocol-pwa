"""Measure headroom for live 16 Hz AM on every ordinary catalog recording.

The fixed .22 depth is an engineering choice, not a published optimal dose.
The triangle bound protects against any modulation phase, including seeks.
"""
import json
import re
import subprocess
import sys
from pathlib import Path
import numpy as np
from scipy import signal

root = Path(__file__).resolve().parents[1]
ids = re.findall(r"\['([^']+)',", (root/'src/audio/catalog.ts').read_text())
prepared = set(re.findall(r'"([^"\s]+)":\s*\{', (root/'src/audio/prepared-music.ts').read_text()))
requested = set(sys.argv[1:])
profiles = json.loads((root/'src/audio/music-levels.ts').read_text().split(' = ',1)[1].rstrip(';\n')) if requested else {}
taps = signal.firwin(2049, [200, 1000], pass_zero=False, fs=48000).astype(np.float32)
for name in ids:
    if requested and name not in requested:
        continue
    suffix = '-grid.flac' if name in prepared else '.mp3'
    process = subprocess.Popen(['ffmpeg','-v','error','-i',str(root/'public/music'/(name+suffix)),'-ar','48000','-ac','2','-f','f32le','pipe:1'],stdout=subprocess.PIPE)
    history = np.zeros((2048,2),dtype=np.float32)
    dry_power = band_power = peak_bound = 0.
    depth = .22
    while True:
        raw = process.stdout.read(65536*8)
        block = np.frombuffer(raw,dtype='<f4').reshape(-1,2) if raw else np.zeros((2048,2),dtype=np.float32)
        padded = np.concatenate([history,block])
        band = np.column_stack([signal.fftconvolve(padded[:,c],taps,mode='valid') for c in range(2)])
        dry = padded[1024:1024+len(block)]
        dry_power += float(np.sum(dry**2,dtype=np.float64))
        band_power += float(np.sum(band**2,dtype=np.float64))
        peak_bound = max(peak_bound,float(np.max(np.abs(dry)+depth*np.abs(band))))
        history = padded[-2048:]
        if not raw:
            break
    assert process.wait()==0, f'Could not decode {name}'
    rms_gain = float(1 / np.sqrt(1 + .5 * depth**2 * band_power / max(dry_power,1e-12)))
    headroom = float(min(1, .90 / peak_bound))
    profiles[name] = {'depth':depth, 'rmsGain':round(rms_gain,8), 'headroom':round(headroom,8)}
    print(json.dumps({'track':name, **profiles[name]}), flush=True)
output = '// Measured source levels for the live band-limited AM path.\nexport const musicLevels: Record<string, { depth: number; rmsGain: number; headroom: number }> = '+json.dumps(profiles,indent=2)+';\n'
(root/'src/audio/music-levels.ts').write_text(output)
