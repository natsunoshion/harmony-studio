import subprocess,json
import numpy as np
from pathlib import Path
r=Path.cwd()
def decode(path):
    return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-t','3','-f','f32le','-ac','1','-ar','48000','-']),dtype=np.float32)
a=decode(r/'.cache/fixtures/Harmony Study.wav');b=decode(r/'docs/acceptance/m2a/harmony-20s.mp4')
n=2**int(np.ceil(np.log2(len(a)+len(b))))
c=np.fft.irfft(np.fft.rfft(b,n)*np.conj(np.fft.rfft(a,n)),n)
lags=np.arange(-1600,1601);lag=int(lags[np.argmax(c[lags%n])])
report={'sampleRate':48000,'fps':60,'audioLagSamples':lag,'audioLagMs':lag/48,'audioLagFrames':lag/800,'method':'Cross-correlation of first 3 seconds, decoded mono 48 kHz; search ±1600 samples','passed':abs(lag)<=800}
(r/'docs/acceptance/m2a/sync-check.json').write_text(json.dumps(report,indent=2));print(json.dumps(report));assert report['passed']
