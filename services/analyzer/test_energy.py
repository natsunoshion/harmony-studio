import numpy as np
import soundfile as sf
from analyzer.energy import compute_energy, smooth_normalized


def test_silence_and_frequency_bands(tmp_path):
    sr = 44100
    path = tmp_path / "signal.wav"
    sf.write(path, np.zeros(sr), sr)
    result=compute_energy(path)
    assert result["low"] == result["full"] == [0.0]*60
    assert np.array(result["spectrum"]).shape == (60,48)
    assert not np.any(result["spectrum"])
    t = np.arange(sr * 2) / sr
    signal = np.where(t < 1, np.sin(2*np.pi*60*t), np.sin(2*np.pi*1000*t)) * .5
    sf.write(path, signal, sr)
    result = compute_energy(path)
    assert len(result["low"]) == 120
    assert result["low"][40] > .9
    assert result["low"][115] < .08
    assert result["full"][115] > .8
    bands=np.array(result["spectrum"])
    assert np.argmax(bands[40]) < 4
    assert 22 <= np.argmax(bands[115]) <= 26
    assert bands[115,:4].max() < .1


def test_attack_faster_than_release():
    result = smooth_normalized(np.array([0.0] * 5 + [1.0] * 15 + [0.0] * 30))
    assert result[5] > .8
    assert result[20] > .9
    assert result[-1] < .15
