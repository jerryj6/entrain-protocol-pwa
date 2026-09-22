"""Build aligned dry/AM assets from CC0 recordings; requires ffmpeg, numpy, scipy.

The 200–1000 Hz band, 16 Hz rate and 120 BPM grid follow Experiment 4 of
doi:10.1038/s42003-024-07026-3. The envelope target below is an engineering
choice, NOT the paper's unpublished low/medium/high modulation-depth values.
"""
import json
import subprocess
import sys
from pathlib import Path
import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parents[1]
RATE = 48000

def decode(path, tempo=1):
    args = ['ffmpeg', '-v', 'error', '-i', str(path)]
    if tempo != 1:
        args += ['-af', f'atempo={tempo:.10f}']
    return np.frombuffer(subprocess.check_output(args + ['-ar', str(RATE), '-ac', '2', '-f', 'f32le', 'pipe:1']), dtype='<f4').reshape(-1, 2)

def encode(path, audio):
    # Separate lossy encodes produce unrelated artifacts outside the AM band.
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', 'pipe:0', '-codec:a', 'flac', '-sample_fmt', 's32', '-compression_level', '5', '-map_metadata', '-1', str(path)], input=audio.astype('<f4').tobytes(), check=True)

def prepare(path, bpm, beat):
    source_duration = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',str(path)]))
    x = decode(path, 120 / bpm)
    # Symmetric FIR with delay removed: dry and modulated files share sample zero.
    taps = signal.firwin(2049, [200, 1000], pass_zero=False, fs=RATE).astype(np.float32)
    band = np.column_stack([signal.fftconvolve(x[:, c], taps, mode='same') for c in range(2)])
    beat = beat * bpm / 120
    # Re-check the actual time-stretched recording, not just the source tempo.
    mono = signal.resample_poly(x.mean(axis=1), 1, 6)
    _, onset_times, spectrum = signal.stft(mono, fs=8000, nperseg=256, noverlap=224)
    flux = np.maximum(0, np.diff(np.abs(spectrum), axis=1)).sum(axis=0)
    onset_times = onset_times[1:]
    phases = []
    for start in [10, len(x)/RATE*.35, len(x)/RATE*.65]:
        keep = (onset_times >= start) & (onset_times < min(start+20, len(x)/RATE-2))
        values = flux[keep] - flux[keep].mean()
        coefficient = np.sum(values * np.exp(-2j*np.pi*2*onset_times[keep]))
        phases.append(float((-np.angle(coefficient)/(4*np.pi)) % .5))
    # The source offset breaks phase ambiguity; refine it with the rendered grid.
    offsets = [((p-beat+.25) % .5)-.25 for p in phases]
    beat = (beat + float(np.median(offsets))) % .5
    spread = float(np.max(np.abs([((p-beat+.25) % .5)-.25 for p in phases])))
    if spread > .035:
        raise ValueError(f'Unstable grid for {path}: {spread*1000:.1f} ms; keep unmodulated')
    carrier = np.cos(2 * np.pi * 16 * (np.arange(len(x)) / RATE - beat))
    # Measure coherent 16 Hz envelope change over eight auditory channels.
    # This validates inserted modulation; it is not a cognitive-outcome score.
    section = slice(RATE * 5, min(len(x), RATE * 25))
    a = signal.resample_poly(x[section].mean(axis=1), 1, 3)
    b = signal.resample_poly((band * carrier[:, None])[section].mean(axis=1), 1, 3)
    time = np.arange(len(a)) / 16000 + 5 - beat
    reference = np.exp(-2j * np.pi * 16 * time)
    channels = []
    for frequency in np.geomspace(240, 900, 8):
        num, den = signal.gammatone(frequency, 'iir', fs=16000)
        channels.append((signal.hilbert(signal.lfilter(num, den, a)), signal.hilbert(signal.lfilter(num, den, b))))
    def modulation(depth):
        changes = []
        for dry, added in channels:
            old = np.abs(dry); new = np.abs(dry + depth * added)
            changes.append(2 * abs(np.mean(new * reference)) / (new.mean() + 1e-12) - 2 * abs(np.mean(old * reference)) / (old.mean() + 1e-12))
        return float(np.median(changes))
    depths = np.linspace(.1, .6, 26)
    depth = float(min(depths, key=lambda d: abs(modulation(d) - .20)))
    wet = x + depth * carrier[:, None] * band
    # Matched full-track RMS, with shared headroom instead of a nonlinear limiter.
    level = float(np.sqrt(np.mean(x*x) / np.mean(wet*wet)))
    wet *= level
    headroom = .80 / max(np.max(np.abs(x)), np.max(np.abs(wet)), .80)
    name = Path(path).stem
    destination = ROOT / 'public' / 'music'
    encode(destination / (name + '-grid.flac'), x * headroom)
    encode(destination / (name + '-am.flac'), wet * headroom)
    return {'id': name, 'sourceBpm': bpm, 'bpm': 120, 'beatOffset': round(beat, 6), 'gridPhaseSpreadMs': round(spread*1000, 2), 'depth': round(depth, 4), 'envelopeDelta': round(modulation(depth), 4), 'rmsGain': round(level, 6), 'headroom': round(float(headroom), 6), 'sourceDuration': source_duration, 'duration': len(x)/RATE, 'url': f'/music/{name}-grid.flac', 'amUrl': f'/music/{name}-am.flac'}

if __name__ == '__main__':
    # Input is an explicit source path, measured BPM, and measured beat offset.
    print(json.dumps(prepare(sys.argv[1], float(sys.argv[2]), float(sys.argv[3]))))
