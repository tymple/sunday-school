"""Cut, fade and level the GENESIS TV sound effects, then encode them for the web.

Sources are CC0 recordings from BigSoundBank (see genesis/sfx/SOUNDS.md). Download the raw MP3s
listed in SOURCES into one folder, then:

    python3 tools/prepare_sounds.py /path/to/raw-mp3-folder

Writes genesis/sfx/<name>.m4a (AAC, what the page plays) and <name>.wav (small fallback),
plus genesis/sfx/sounds.json. Needs macOS `afconvert` and numpy.
"""
import json
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

RAW = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "genesis", "sfx")
RATE = 32000  # mono 32 kHz is plenty for short effects

SOURCES = {
    "2688": ("VHS player", "https://bigsoundbank.com/vhs-player-s2688.html"),
    "2690": ("VCR: Cassette Insertion", "https://bigsoundbank.com/vcr-cassette-insertion-s2690.html"),
    "2694": ("VCR: cassette output", "https://bigsoundbank.com/vcr-cassette-output-s2694.html"),
    "1785": ("Cathode screen off #3", "https://bigsoundbank.com/cathode-screen-off-3-s1785.html"),
    "2134": ("Zapping", "https://bigsoundbank.com/zapping-s2134.html"),
    "0029": ("Computer mouse", "https://bigsoundbank.com/computer-mouse-s0029.html"),
}

# name: (source id, start s, end s, fade-in ms, fade-out ms, peak dBFS, what it's for)
CLIPS = {
    "button-1": ("2688", 2.990, 3.120, 2, 40, -3, "front-panel button (play, pause, volume, fullscreen), take 1"),
    "button-2": ("2688", 28.503, 28.630, 2, 40, -3, "front-panel button, take 2"),
    "button-3": ("2688", 175.274, 175.400, 2, 40, -3, "front-panel button, take 3"),
    "power": ("2688", 168.743, 168.900, 2, 50, -2, "power switch clunk"),
    "crt-off": ("1785", 0.0, 0.210, 1, 40, -3, "CRT screen collapsing when the TV turns off"),
    "static": ("2134", 0.0, 0.400, 4, 90, -3, "short analog static (power on, changing tapes)"),
    "insert": ("2690", 0.220, 2.000, 10, 120, -2, "VHS tape sliding in and the mechanism taking it"),
    "eject": ("2694", 1.150, 2.700, 10, 150, -2, "eject motor and the tape popping out"),
    "pin": ("0029", 1.540, 1.680, 1, 40, -3, "light click for the navigation pins"),
}


def read(path):
    """Decode any audio file macOS can read to mono float32 at RATE."""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as t:
        tmp = t.name
    subprocess.run(["afconvert", "-f", "WAVE", "-d", f"LEI16@{RATE}", "-c", "1", path, tmp], check=True)
    with wave.open(tmp) as w:
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    os.remove(tmp)
    return data


def write_wav(path, x):
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())


def main():
    os.makedirs(OUT, exist_ok=True)
    cache = {}
    manifest = {"note": "CC0 sounds from BigSoundBank (Joseph Sardin). Trimmed, faded and levelled by tools/prepare_sounds.py.", "sounds": {}}
    for name, (src, a, b, fin, fout, peak_db, use) in CLIPS.items():
        if src not in cache:
            cache[src] = read(os.path.join(RAW, f"{src}.mp3"))
        x = cache[src][int(a * RATE) : int(b * RATE)].copy()
        x -= x.mean()  # remove any DC offset
        n_in, n_out = int(RATE * fin / 1000), int(RATE * fout / 1000)
        if n_in:
            x[:n_in] *= np.linspace(0, 1, n_in) ** 2
        if n_out:
            x[-n_out:] *= np.linspace(1, 0, n_out) ** 2
        x *= 10 ** (peak_db / 20) / max(1e-6, np.abs(x).max())
        wav = os.path.join(OUT, f"{name}.wav")
        m4a = os.path.join(OUT, f"{name}.m4a")
        write_wav(wav, x)
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wav, m4a], check=True)
        title, url = SOURCES[src]
        manifest["sounds"][name] = {
            "use": use,
            "files": [f"sfx/{name}.m4a", f"sfx/{name}.wav"],
            "seconds": round(len(x) / RATE, 3),
            "source": {"title": title, "page": url, "file": f"UPLOAD/mp3/{src}.mp3", "cut": [a, b]},
            "creator": "Joseph Sardin, BigSoundBank.com",
            "license": "CC0 1.0 (public domain); attribution not required",
        }
        print(f"{name:9s} {len(x) / RATE:5.2f}s  m4a {os.path.getsize(m4a) // 1024:3d} KB  wav {os.path.getsize(wav) // 1024:3d} KB")
    with open(os.path.join(OUT, "sounds.json"), "w") as f:
        json.dump(manifest, f, indent=2)


if __name__ == "__main__":
    main()
