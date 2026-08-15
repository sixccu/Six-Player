import math
import wave
from pathlib import Path

output = Path('/home/ubuntu/one-music-player/assets/audio/test-chime.wav')
output.parent.mkdir(parents=True, exist_ok=True)
rate = 44100
duration = 0.42
frames = []
for i in range(int(rate * duration)):
    t = i / rate
    envelope = min(1.0, t / 0.025) * max(0.0, 1.0 - t / duration)
    tone_a = math.sin(2 * math.pi * 880 * t)
    tone_b = 0.34 * math.sin(2 * math.pi * 1320 * t)
    sample = int(max(-1.0, min(1.0, 0.22 * envelope * (tone_a + tone_b))) * 32767)
    frames.append(sample)
with wave.open(str(output), 'wb') as audio:
    audio.setnchannels(1)
    audio.setsampwidth(2)
    audio.setframerate(rate)
    audio.writeframes(b''.join(int(value).to_bytes(2, 'little', signed=True) for value in frames))
print(output)
