# GENESIS TV sound effects — sources and licenses

All sounds come from **BigSoundBank** (https://bigsoundbank.com), recorded or made by **Joseph Sardin**.
Each sound page states **CC0 1.0 (public domain)**: free for any use, including commercial use and web
distribution, with no attribution required. Credit given here anyway: *Sounds: Joseph Sardin — BigSoundBank.com*.

The raw MP3s were downloaded on 2026-11-30 and cut, faded and levelled with `tools/prepare_sounds.py`
(cut points are in `sounds.json`). Short clicks are played from the `.wav` files (no encoder delay);
the longer insert/eject sounds from `.m4a`, with `.wav` as a fallback.

| File | Used for | Source page | Cut from source |
|---|---|---|---|
| `button-1`, `button-2`, `button-3` | TV front-panel buttons (play, pause, volume, fullscreen, eject press), rotated so repeats don't sound identical | [VHS player](https://bigsoundbank.com/vhs-player-s2688.html), a real VCR being operated | 2.99–3.12 s, 28.50–28.63 s, 175.27–175.40 s |
| `power` | Power switch clunk | [VHS player](https://bigsoundbank.com/vhs-player-s2688.html) | 168.74–168.90 s |
| `crt-off` | Screen collapsing when the TV turns off | [Cathode screen off #3](https://bigsoundbank.com/cathode-screen-off-3-s1785.html) | whole sound |
| `static` | Short analog static when the TV turns on or a tape goes in | [Zapping](https://bigsoundbank.com/zapping-s2134.html) | whole sound |
| `insert` | VHS tape going into the slot | [VCR: Cassette Insertion](https://bigsoundbank.com/vcr-cassette-insertion-s2690.html) | 0.22–2.00 s |
| `eject` | Eject motor and the tape popping out | [VCR: cassette output](https://bigsoundbank.com/vcr-cassette-output-s2694.html) | 1.15–2.70 s |
| `pin` | Navigation pins and the lesson book | [Computer mouse](https://bigsoundbank.com/computer-mouse-s0029.html) | 1.54–1.68 s |

Nothing was purchased and no account was created.
