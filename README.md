# Sunday School — site assets

Files the Sunday School page on tymple.com loads (served through jsDelivr, pinned to a commit):
`https://cdn.jsdelivr.net/gh/tymple/sunday-school@<commit>/<path>`

- `brand/` — Sunday School logo, the logo split into pieces for the letter animation (`logo-layout.json` gives each piece's position on the original 1678×937 logo), pencil cursor
- `ten-commandments/` — this week's release
  - `art/` — notebook cover, inside-page reference, peelable stickers, Tenny reference sheet, Big Mama sound button
  - `game/` — "Hop to It, Tenny!"
    - `vo/` — Big Mama voice-over (`manifest.json` lists every clip and its text). Rounds: A, B, C, D; each runs commandments 1 to 10.
    - `scenes/` — `cNN_V_situation.webp`, `cNN_V_choice-correct.webp`, `cNN_V_choice-wrong.webp` (from the illustrated booklet, upscaled 4x with Real-ESRGAN then saved 1200 px wide)
    - `sfx/` — ding and buzz (made for this project, no license needed)
  - `lesson/` — lesson plan PDF (placeholder until the real one is ready)

## framer-code/
Source of the Framer code files for tymple.com/sunday (Assets > Code > SundaySchool). Framer is the live copy; this is a backup.
