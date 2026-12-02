# Sunday School Field Trip — repository and asset audit

**Date:** 1 December 2026 · **Branch:** `field-trip` (from `genesis-landing` @ 701b6cc)
**Brief:** `START_HERE.md`, from the ChatGPT handoff package (`Sunday_School_Field_Trip_Claude_Handoff.zip`)

**Live on tymple.com/sunday since 2 Dec 2026** (Framer main, code from `ea62f11`, assets pinned to `f027af5`). Hop with Tenny opens the Field Trip for everyone, all seven places are open, and the boombox plays the six original songs (field-trip/music). `?nofieldtrip` brings back the old hopscotch page.

---

## 1. How the site works today

| Piece | Where | Notes |
|---|---|---|
| Live page | Framer project *tymple + (.com)*, Assets › Code › SundaySchool | Framer holds the live copy; `framer-code/SundaySchool/` in this repo is the backup and the source I edit. |
| Page shell, login, game, notebook | `framer-code/SundaySchool/SundaySchool.tsx` (1,549 lines) | Login uses the tymple Supabase magic link (`window.supabase`). The page is only visible when signed in. |
| GENESIS TV landing | `framer-code/SundaySchool/GenesisScene.tsx` | Published 1 Dec (701b6cc). **Hop with Tenny** calls `onHop` → starts `<Game>`. |
| Tenny game "Hop to It, Tenny!" | `SundaySchool.tsx` → `Game`, `Board`, `TennyClips` | Asphalt plane drawn in canvas + CSS-3D board. Ten commandments, rounds A–D (the round is stored in `localStorage` key `ss-tc-round`). |
| Stickers / paper effects | `StickerPeel.tsx`, `PaperCrumple.tsx` | The peel effect can be reused for the sticker board. |
| Analytics | `track()` → Supabase table `sunday_events` | Fire-and-forget. |
| Asset hosting | This GitHub repo through jsDelivr, pinned per commit | The repo is public, so anything pushed is publicly downloadable. |
| Local preview | `tools/preview/` (esbuild, stubs Framer and Supabase) | `dev.sh` serves from the scratchpad. |

**Rewards/progress today:** no server-side progress. The round counter is client-only, there is no Halo Score for children, and no sticker persistence. The adult Halo Score lives elsewhere in tymple and must not be reused.

## 2. Existing content the Field Trip reuses (keep as-is)

| Asset | Path | Count / status |
|---|---|---|
| Tenny keyed clips (HEVC-alpha `.mov` + VP9-alpha `.webm` + first-frame `.webp`) | `ten-commandments/game/tenny/clips/` | idle, thinking, wave, cheer, oops, drop, controller + 9 hops (bunny, skip, star, twirl, scissor, onefoot, heelclick, tuck, ballet). All share a 420×520 canvas with feet at (210, 490). ✅ |
| Big Mama voice-over | `ten-commandments/game/vo/` + `manifest.json` | 10 commandments × title, verse (ICB), correct; × 4 scenarios (A–D) × prompt, choice-correct, choice-wrong; plus a set of wrong-answer lines. ✅ |
| Scenario illustrations | `ten-commandments/game/scenes/` | `cNN_V_situation / choice-correct / choice-wrong.webp` for all 10 × A–D = 120 images. ✅ |
| Game sounds | `ten-commandments/game/sfx/` | ding, ding-double, buzz. ✅ |
| Big Mama sound button | `ten-commandments/art/big-mama-sound-button.webp` | Portrait for the question cloud. ✅ |
| Stickers | `ten-commandments/art/stickers/` | sticker-10, sticker-tenny, sticker-commandments. ✅ The Tenny sticker is the completion collectible. |
| Logo | `brand/logo.png` (1678×937) = package `22_logo.png` (byte-identical) | ✅ |
| GENESIS sfx (CC0) | `genesis/sfx/` | Reusable for UI clicks. ✅ |
| YouTube IDs | `GenesisScene.tsx` `TAPES` | 6 titles. ⚠️ Ten Commandments and Be A Good Neighbor share `MheHPCtmi7g` (existing placeholder). |

## 3. Handoff package (references only, not production sprites)

All the images are flattened concept renders at about **1670×941** (or 1448×1086). None has transparency except the cloud, logo and Halo sheet. The Dropbox `Sunday School/Game redesign/` folder holds the same images at the same size; I found no higher-resolution or layered masters.

| Ref | Contents | How I'll use it |
|---|---|---|
| 01 world map | Master map, with the bus, two UI buttons and the dashed routes baked in | Base plate for the map. I'll remove the bus and buttons and cut out animated objects (see §5). |
| 02 Big Mama sheet | Turnaround, 6 emotions, mouth range | Identity source. Head cutouts give the question-cloud portrait states. |
| 03 bus sheet | 6 views + 4 actions + close-up | Cut out views on white → transparent sprites (about 300 px wide each). |
| 04 Chicago courtyard | Environment authority, but Tenny, the bus and the hopscotch are baked in | Background plate. Needs Tenny and the bus removed (see gaps). |
| 05 question cloud | UI reference | Rebuilt as live text on a cotton cloud. |
| 06–07 Chicago storyboards | Illustrative only | Flow reference. |
| 08–12 destinations | 4-panel storyboards | Panel 1 = environment plate; panels 3–4 = layout reference. |
| 13 mobile game, 19 mobile landing | Layout references | Mobile layouts. |
| 14–17 school, hallway, lockers | Environment plates | Hallway inscription must be corrected to "TO GOD BE THE GLORY". |
| 18 Halo + stickers | Has alpha | Layout reference; the ring and corkboard get rebuilt in CSS/SVG. |
| 20 cotton cloud | Transparent cotton cloud (1774×887) ✅ | The UI cloud for PLAY, instructions, counters and questions. |
| 21 map asset concepts, 23 bus concept | Supporting concepts | Secondary. |
| 24 brand guidelines, 25 GENESIS handoff, 26 checklist | PDFs | Read in full. Fonts: Anton and Nunito are free on Google Fonts. |

## 4. Gaps: what doesn't exist yet

**A. Essential. I'll build temporary versions now, but the final art should come from you.**

1. **Clean background plates.** Every scene image has characters, the bus, UI or the interactive objects baked in.

   | Scene | What has to come out of it |
   |---|---|
   | World map | Bus, sound/settings buttons |
   | Chicago | Tenny, bus |
   | Baa | Sheep |
   | Salt | Baskets |
   | Timbuktu | Book stacks |
   | Bird Island | Baby birds |
   | Happy Valley | Litter, bins |
   | School, hallway, lockers | Fine as they are; open locker contents need a separate inner-door layer |

   I can patch small areas, such as the bus over open ocean, by cloning nearby texture, and I'll label those as **temporary derivatives**.
   - **Update, 1 Dec:** you asked me to patch the plates myself. The map and Chicago are done.
   - **Replacements in Dropbox › Game redesign** (reviewed 1 Dec):
     - The hallway fixes "TO GOD BE THE GLORY".
     - "Front of lockers" and "inside of locker" are newer versions.
     - "Happy Valley" still has the start-screen banner the brief removes, so I'm keeping the package version.
     - "World map", the bus sheet and Timbuktu match the package.
2. **Resolution.** The plates are 1670 px wide. Full-screen on a large desktop that's about 1.5× soft. Higher-resolution (≥2560 px) versions of the map and Chicago would make the biggest difference.
3. **Bus and Big Mama sprites.** Only the reference sheet exists. I'll cut out the 6 views (about 300 px wide each).
   - There is no top-down map view, no rear-¾-left, no front-¾-right and no separate wheel or door layers.
   - Without those, wheel spin and door swing will be approximate.
4. **Separated interactive objects.** Sheep, fish, bread, baskets, books, baby birds, nest, litter, bins and pen gate exist only inside flattened images. I'll cut what's cleanly separable and draw the rest in CSS/SVG as clearly marked placeholders.

**B. Decisions or approvals needed before release (not blocking the preview)**

5. **Halo Score and sticker persistence.** There's no child rewards table today. A grant that can't be doubled needs a new Supabase table plus an RPC that only grants once. That's a database change, so it needs your approval and probably whoever manages the tymple Supabase. Until then, the preview keeps progress locally and grants nothing on the server.
6. **Boombox songs.** The original masters are in Dropbox:
   - Ten Commandments
   - Books of the Bible
   - Jesus Loves Me
   - Be A Good Neighbor
   - Dance Revival
   - Sunday School May
   - Christian intro

   Encoding them into this public repo makes them publicly downloadable. Your OK is needed before I push them.
7. **Big Mama Field Trip lines** (arrival, destination greetings). There are no recordings. Those moments will be silent with captions, and I won't synthesize a voice.
8. **Books of the Bible catalog.** I'll use the standard 66-book Protestant canon as a configurable list. Please confirm it.
9. **Salt basket rule.** I'll use "one fish + one loaf per basket", as the brief suggests. Please confirm before release.
10. **Palmas (Shout Day) rhythm game.** This is my own proposal. It stays behind a flag until you review it. "Dance Revival" may be the Shout Day song; please confirm.
11. **Effect sounds** (bleat, chirp, bin clunk, bus engine). I'll source CC0 sounds from BigSoundBank as I did for GENESIS, with nothing purchased.

## 5. Build plan

The whole Field Trip lives in one new Framer code file. GENESIS stays untouched apart from where its Hop button leads.

| File | Change |
|---|---|
| `framer-code/SundaySchool/FieldTrip.tsx` (new) | World shell, map, bus, transitions, destinations, school, Halo board, shared cloud UI and drag-and-drop engine. |
| `framer-code/SundaySchool/SundaySchool.tsx` | `onHop` opens `<FieldTrip>` when the `fieldTrip` flag is on. The existing `Game` is kept and reused as Chicago's gameplay, with a new courtyard skin and board-as-tracker (squares gray until passed). |
| `field-trip/` (new) | Served assets (WebP derivatives), `assets.json` manifest, `destinations.json` (release flags). |
| `tools/prepare_field_trip.py` (new) | Repeatable cutouts and patches from the reference images. Masters are never overwritten. |
| `tools/preview/` | Preview entry for the Field Trip and the `?fieldtrip` flag. |

**Phases**, each tested in the preview before the next:
1. ✅ Audit (this document).
2. 🟡 **Built and tested in the preview (1 Dec).**
   - **Done:**
     - Full-screen map from the cleaned master plate.
     - Bus follows the pointer on desktop; on phones you drag the bus or pan the map.
     - Stop cards with name and availability, and a Places list for screen readers and narrow screens.
     - Bus drives an arc to the stop, brakes, and dives through the cotton clouds to ground level.
     - Back to World Map restores the view you left; Home returns to GENESIS.
     - Sound and Settings controls (sound, skip travel, calm mode). Skip button during transitions. Reduced motion respected.
   - **Still to do:** ambient animation (cut-outs) and sounds.
3. 🟡 **Chicago built and tested in the preview (1 Dec).**
   - **Done:**
     - Courtyard plate with Tenny and the bus patched out (`tools/field_trip_fill.py`).
     - The approved passenger-side bus pulls in on the black road and brakes. The bus painted in the reference was mirrored (door and driver on the same side), so it isn't used.
     - Start screen is the scene and PLAY only, with Tenny waving beside square 1.
     - Question on a cotton cloud: number, title, verse, Big Mama portrait (replays her reading), scenario text, situation picture and two illustrated choices with neutral styling until picked.
     - Wrong answer: gentle line and Big Mama's retry voice. Right answer: cheer, then Tenny hops.
     - A live board sits on the painted one in the same perspective; squares stay gray until passed.
     - Rounds A–D; the round is shared with the old game (`ss-tc-round`).
     - First completion gives +5 Halo Points and the Tenny sticker once; replays give nothing.
     - Phone portrait: the question stacks on top, with Tenny and the board below.
   - **Tested:** all ten answers in rounds 1 and 2, the right scenario set for each round, no double reward, desktop 1440×900 and phone 375×812.
   - **Not yet:** a real phone and tablet; server-side rewards (§4 B5); a separate Halo/sticker view (Phase 4).
   - **Known compromises:**
     - The patch under the parked bus (kerb, flowers) is rough, but the bus covers it once it has pulled in.
     - The bus sprite comes from a 323 px reference view.
     - Big Mama appears only as the portrait in the question cloud: the brief keeps her out of the scene, and there's no in-seat art facing this way.
4. 🟡 **School and Halo built and tested in the preview (1 Dec).**
   - **Getting there:** Chicago's start screen has "Visit the school", and the finale has "Visit my locker". The camera turns around with a quick whip pan to the school across the road.
   - **Inside:**
     - Glowing doors push in to the hallway ("TO GOD BE THE GLORY").
     - The lockers on either wall push in to the straight-on locker view.
     - The yellow locker's door swings out on its right-hand hinge, a separate layer cut from the closed shot. The closed and open shots are aligned in `tools/prepare_field_trip.py`.
   - **The open locker:**
     - The boombox (or the tapes and CDs) opens a player with tapes, CDs, play/pause, previous/next and volume. Speakers pulse while it plays.
     - Jacket, backpack, lunchbox and the door stickers show a short preview card. There's no shop and no payment.
     - The backpack and lunchbox now carry the official logo (`brand/logo.png`) in place of the approximate one.
   - **Halo Score + My Stickers:** opens from the gold-ring button on the map and in the school, and from the corkboard by the lockers.
     - **Ring:** gold, with a dot-matrix score and an arc toward 100.
     - **Corkboard:** real frame and plaque from the reference, with an empty cork.
     - **New stickers:** they peel off a backing card once (StickerPeel), then can be dragged, or moved with the arrow keys, and the positions are saved.
     - A new player starts at 0 with an empty board and a hint. Adult Halo points are never imported.
   - **Music:** the theme song is already public. The other six originals are encoded to `field-trip/music-local/`, which is git-ignored, and play in the preview only, pending your OK to host them (§4 B6). Titles come from the file names; please confirm them.
   - **Tested:** desktop 1440×900 and phone 375×812, all rooms there and back, door swing, boombox playback, sticker reveal, drag and save, no console errors.
   - **Not yet:** a real phone and tablet. Progress and sticker positions are kept on the device (server table pending, §4 B5).
5. 🟡 **Five places and the Palmas prototype built and tested in the preview (1 Dec).** All are preview-only (`?all`); the public sees "Coming soon".
   - **Shared engine (`Places.tsx`):**
     - Mouse, touch or pen drag with pointer capture; snap-and-bounce into place; a gentle walk-back when you miss.
     - Tap an item, then a target, or use the keyboard (Enter, then the target) as the alternative to dragging.
     - Live counters. Finishing records "done" on the device, with no Halo Points.
     - Phones held upright show a "Turn your phone sideways to play!" card with a "Play anyway" option. Phones held sideways get compact controls.
   - **Baa:** six woolly sheep (cut from the start panel) walk while you drag them into the pen; the gate swings shut at 6/6.
   - **Salt:** two supply baskets that never run out and ten empty baskets, with a hint arrow. Rule: one fish and one loaf per basket, and the count goes up when a basket has both (please confirm). A second fish gets "That basket has its fish. Now some bread!"
   - **Timbuktu:** twelve books, six from each Testament, drawn at random from the 66-book Protestant canon each round. The names are live text; books lie in stacks and stand up as spines on the shelf. A wrong shelf gets "Not quite! Mark goes on the other shelf."
   - **Bird Island:** three baby birds go from the birdbath to the three nests, with a flutter while dragging. A taken nest gets "Try another one!"
   - **Happy Valley:** ten pieces of litter go into the green bin, which accepts everything (no sorting).
   - **Palmas (prototype, labelled):** four big pads (Clap, Stomp, Drum, Shake) with sounds made in the browser. Watch, then repeat; the pattern grows from 2 to 5 beats, and a miss just replays it. The background is the map's Brazil corner, because there's no storyboard.
   - **Plates** (`tools/prepare_field_trip_places.py`): one storyboard panel per place, upscaled 2×, with labels, the PLAY cloud, arrows, hands and the movable objects removed.
   - **Known compromises:**
     - Soft or smeared patches where things were removed: Salt (behind basket 6 and left of the fish basket), Timbuktu (the arrow over the left bookcase, and the floor under the book stacks), Bird Island (behind the bird that was on the birdbath), Happy Valley (the road under the litter, mostly hidden by the litter).
     - Each plate is only about 1,600 px wide after upscaling.
     - Sprites are cut from about 100–200 px source art.
   - **Not yet:** sounds (bleat, chirp, bin), a real phone or tablet, and Palmas' real Shout Day audio.
6. 🟡 **Ambient life, sounds and polish built and tested in the preview (2 Dec).**
   - **Map motion** (`tools/prepare_field_trip_ambient.py` → `map/world-map-live.webp`, `map/amb/`, `map/ambient.json`):
     - **Lifted off the map, with the space behind patched:** the four big clouds drift, the balloon floats, the dolphin leaps every 9 s, and the Ferris wheel turns once every 48 s.
     - **Exact-fit copies that move in place:** the sailboat rocks, the whale tail sways, a sheep grazes and the sparrow hops.
     - **Breathing only:** the penguin family and the kangaroo don't separate cleanly from the ice or the tan ground, so they get a soft-edged 2% stretch from the feet.
     - **Drawn in SVG/CSS:** a turning lighthouse beam and water ripples around the islands, the whale and the dolphin.
     - **Pausing and calm mode:** everything pauses when the tab is hidden. Calm mode and reduced motion show the original still map with no moving pieces.
   - **Sounds** (`field-trip/sfx/`, see SOUNDS.md): CC0 from BigSoundBank, by Joseph Sardin.
     - **Baa:** a sheep bleat, alternating between two takes.
     - **Bird Island:** a baby-bird chirp.
     - **Happy Valley:** a plastic bin lid.
     - **Elsewhere:** the existing game ding.
     - **When they play:** only after a child's action, and only with sound on.
     - **Bus:** silent, because I found no suitable engine sound.
   - **Tested:** desktop 1440×900, phone 375×812 upright and sideways, calm mode, sound on and off, every place to "Well done!", Chicago, and the GENESIS page (tapes, Hop, lesson). No console errors on a fresh load.
   - **Known compromises:**
     - The Ferris wheel's empty spaces show a faint blurred copy of the wheel behind.
     - The sparrow and sheep copies include a sliver of branch or grass.
     - The kangaroo and penguins only breathe; they don't move about.
     - Map labels near the screen edge can be cut off on phones (e.g. "hicago").

**Release flags:** Chicago is on. Everything else is internal-preview only, and the public sees Coming Soon. The whole Field Trip stays off in production until you approve.

## Palmas, Brazil: Praise on the Beat (2 Dec 2026)

Built to `Palmas_Praise_on_the_Beat_Claude_Handoff.pdf`, which replaces the earlier rhythm-memory prototype. Code: `framer-code/SundaySchool/Palmas.tsx`. Art: `tools/prepare_field_trip_palmas.py`.

- **Arrival:** the bus pulls in with Big Mama driving, and her line shows as a caption with her portrait. There's no recording yet, so it's silent. Skip is available.
- **Start screen:** bongos, shakers and claves sit on the woven mat; tap one to hear it. The rhythm card shows BOOM • SHAKE • CLACK • SHAKE, the groove the song builds to, with PLAY on a cotton cloud.
- **Gameplay:**
  - Four-beat count-in, then 12 bars at 80 BPM, about 40 s.
  - Bars 1–4 are BOOM and CLACK only, bars 5–8 the backbeat, bars 9–12 the full groove. That's 56 notes, never two at once.
  - Notes slide down three perspective lanes (green, yellow, blue). Tap the instrument, or press ←, ↓ or →, when a note reaches the line, within ±0.26 s.
  - A hit plays the sound, the instrument moves, and the note glows. Misses never stop the music, and nothing is lost.
- **Finish:** "You made a joyful noise!" with the number of beats kept, then Play again or Back to World Map. No Halo Points.
- **Timing:** everything runs off the Web Audio clock. The arrangement is the `BEAT_MAP` at the top of Palmas.tsx (BPM, bars, chords, offset, tolerance, travel time), so the final Logic Pro track can be dropped in.
- **Temporary audio:** the backing groove (bass and soft chords, I–IV–V–I) and the percussion are synthesized in the browser. The audio pauses when the tab is hidden.
- **Still needed:** the Shout Day instrumental, real percussion samples, the exact BPM and offset, and Big Mama's recording.
- **Compromises:**
  - The claves are one crossed-pair sprite rather than two separate sticks.
  - The plaza around the mat is patched where the storyboard's instruments were; the live instruments cover it.
  - The plate is about 1,500 px wide.
- **Tested:** desktop and phone portrait in the preview. Every key-press hit; a full round ran 41 s to the finish screen.
- **Not tested:** note sync and smoothness at full frame rate on a visible screen and a real phone. The preview pane was hidden, so the browser was throttling its frames.
