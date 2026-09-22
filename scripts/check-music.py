"""Check reference AM renders produced by prepare-music.py before deployment.

The app applies the same band-limited formula live; wet reference files do not
need to ship. Keep them available locally when running this reference check.
"""
import json
import subprocess
import sys
from pathlib import Path
import numpy as np
from scipy import signal

root = Path(__file__).resolve().parents[1] / 'public' / 'music'
name, level = sys.argv[1], float(sys.argv[2])
def read(suffix):
    return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(root/(name+suffix+'.flac')),'-ar','12000','-ac','2','-f','f32le','pipe:1']),dtype='<f4').reshape(-1,2)
dry, wet = read('-grid'), read('-am')
assert dry.shape == wet.shape, 'AM and dry sample counts differ'
assert np.isfinite(wet).all()
rms_db = float(10*np.log10(np.mean(wet**2)/np.mean(dry**2)))
peak = float(np.max(np.abs(wet)))
assert abs(rms_db)<.15, ('Unmatched levels',rms_db)
assert peak<.95, ('Insufficient peak headroom',peak)
residual = wet/level-dry
freq,power = signal.welch(residual,fs=12000,nperseg=12000,axis=0)
power=power.sum(axis=1)
inside=(freq>150)&(freq<1060)
confinement=float(power[inside].sum()/power.sum())
assert confinement>.96, ('AM changes are not confined to the intended band',confinement)
sos=signal.butter(4,[250,850],btype='bandpass',fs=12000,output='sos')
section=slice(12000*5,12000*35)
old=np.abs(signal.hilbert(signal.sosfilt(sos,dry[section].mean(axis=1))))
new=np.abs(signal.hilbert(signal.sosfilt(sos,wet[section].mean(axis=1))))
freq,power=signal.periodogram(new/new.mean()-old/old.mean(),fs=12000)
beta=(freq>=12)&(freq<=20)
modulation_hz=float(freq[beta][np.argmax(power[beta])])
assert abs(modulation_hz-16)<.05, ('Wrong modulation rate',modulation_hz)
print(json.dumps({'track':name,'duration':len(dry)/12000,'amHz':modulation_hz,'levelDifferenceDb':rms_db,'peak':peak,'bandConfinement':confinement,'passed':True}))
