from pathlib import Path
import math
import wave
import array
p = Path(__file__).resolve().parent.parent / '.cache/fixtures'
p.mkdir(parents=True, exist_ok=True)
sr = 22050
duration = 32
notes = [[261.63, 329.63, 392], [220, 261.63, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66]]
samples = array.array('h')
for i in range(sr * duration):
    t = i / sr
    phase = t % 2
    env = min(1, phase * 50) * math.exp(-phase * 1.5)
    chord = notes[int(t / 2) % 4]
    value = sum(math.sin(2 * math.pi * f * t) for f in chord) * env * .12
    beat = t % .5
    value += math.sin(2 * math.pi * 1200 * t) * math.exp(-beat * 90) * .3
    samples.append(int(max(-1, min(1, value)) * 32767))
with wave.open(str(p / 'Harmony Study.wav'), 'w') as f:
    f.setnchannels(1)
    f.setsampwidth(2)
    f.setframerate(sr)
    f.writeframes(samples.tobytes())
print(p / 'Harmony Study.wav')
