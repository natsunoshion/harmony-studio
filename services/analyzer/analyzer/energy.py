import math
import numpy as np
import soundfile as sf
from pathlib import Path


def smooth_normalized(values: np.ndarray, fps: int = 60) -> list[float]:
    peak = float(np.percentile(values, 99)) if len(values) else 0
    if peak < 1e-8:
        return [0.0] * len(values)
    data = np.clip(values / peak, 0, 1)
    attack, release = math.exp(-1 / (fps * .010)), math.exp(-1 / (fps * .250))
    out = np.empty_like(data)
    last = 0.0
    for i, value in enumerate(data):
        coefficient = attack if value > last else release
        last = coefficient * last + (1 - coefficient) * value
        out[i] = last
    return out.round(6).tolist()


def compute_energy(audio: Path) -> dict:
    fps = 60
    with sf.SoundFile(audio) as source:
        sr = source.samplerate
        count = math.ceil(source.frames / sr * fps)
        low, full = np.zeros(count), np.zeros(count)
        window_size = 2048
        window = np.hanning(window_size)
        bins = np.fft.rfftfreq(window_size, 1 / sr) < 150
        for i in range(count):
            source.seek(min(source.frames, round(i * sr / fps)))
            block = source.read(window_size, always_2d=True).mean(axis=1)
            if not len(block):
                continue
            full[i] = np.sqrt(np.mean(block * block))
            padded = np.pad(block, (0, window_size - len(block)))
            spectrum = np.fft.rfft(padded * window)
            low[i] = np.sqrt(np.sum(np.abs(spectrum[bins]) ** 2)) / window_size
    # 48 logarithmic frequency bands; centered windows keep transients in sync.
    signal, sr=sf.read(audio,always_2d=True)
    mono=signal.mean(axis=1); size=4096
    signal=np.pad(mono,(size//2,size//2))
    frequencies=np.fft.rfftfreq(size,1/sr)
    edges=np.geomspace(55,min(16000,sr*.49),49)
    groups=[np.where((frequencies>=a)&(frequencies<b))[0] for a,b in zip(edges,edges[1:])]
    groups=[g if len(g) else np.array([np.argmin(abs(frequencies-(edges[i]+edges[i+1])/2))]) for i,g in enumerate(groups)]
    bands=np.zeros((count,48));window=np.hanning(size)
    for i in range(count):
        start=round(i*sr/fps);block=signal[start:start+size]
        block=np.pad(block,(0,max(0,size-len(block))))
        magnitude=abs(np.fft.rfft(block*window))/size
        bands[i]=[np.sqrt(np.mean(magnitude[g]**2)) for g in groups]
    reference=float(np.percentile(bands,99.8)) if bands.size else 0
    if reference>1e-9:
        bands=np.clip((20*np.log10(np.maximum(bands,1e-12)/reference)+64)/64,0,1)
    else:bands.fill(0)
    previous=np.zeros(48)
    for i in range(count):
        coefficient=np.where(bands[i]>previous,.40,.85)
        previous=coefficient*previous+(1-coefficient)*bands[i]
        bands[i]=previous
    return {"fps": fps, "low": smooth_normalized(low), "full": smooth_normalized(full), "spectrumVersion":1, "spectrum":bands.round(4).tolist()}
