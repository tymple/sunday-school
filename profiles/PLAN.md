# Sunday School child profiles: audit and migration plan

**Date:** 2 Dec 2026. Written for review against `tymple_sunday_school_profiles_claude_handoff.pdf` and `my_profile_v2.html`.
**Status (2 Dec 2026):** built and tested in the local preview against a fake database that follows the same rules. **Nothing is live and no database changes have been made.** Both SQL files pass a Postgres parser check (`pglast`); the function bodies are checked when they run.

---

## 1. Audit: what tymple has today

| Area | What exists | Source |
|---|---|---|
| Sign-in | Supabase email magic link (`auth.signInWithOtp`). Sessions are restored with `getSession` / `onAuthStateChange`. The Sunday page and the tymple mobile app (`tymple://auth/callback`) share it. | Framer `Auth/MagicLogin.tsx`; `SundaySchool.tsx` (`SundayLogin`, `useSession`) |
| Supabase project | `bpjztxikenfapnfwgoee`. The browser uses the public anon key only. | published site code |
| Adult accounts | `profiles` table keyed by the auth user id: `firstName`, `lastName`, `email`, `birthday`, `avatar_url`, `is_public`. Created at first sign-in. | published site code |
| "Halo" on adult tymple | A different thing: the `halos` table is church groups (`church_id`, `name`, `sort_order`), and `halo_milestones` records adult daily `halo_100` milestones. **Neither is touched by this plan.** | published site code |
| Children's Halo Score | Field Trip only: **+5 the first time a child finishes Chicago** (all ten squares), capped at 100. It's saved **on the device** (`localStorage` key `ss-ft-progress`), with no server copy. | `ChicagoGame.tsx` › `completeDestination()` |
| Stickers | One earned sticker today, awarded with those 5 points. It's currently the **Tenny** sticker (`sticker-tenny.webp`). Its corkboard position is saved on the device too. | `ChicagoGame.tsx`, `HaloBoard.tsx` |
| Game progress | Chicago round (A–D) in `ss-tc-round`; places finished in `ss-ft-progress.places`. Device only. | `ChicagoGame.tsx`, `Places.tsx`, `Palmas.tsx` |
| Analytics | `sunday_events` (our own, anonymous session id). **The Sunday page also loads Google Analytics (`gtag` G-VTJRQRQ4LC) and Framer's event script.** | page HTML |
| Login background | Animated cloud sky video behind the sign-in card. It will be kept for every new window. | `SundaySchool.tsx` (`SKY_VIDEO`) |

## 2. What can be reused, what changes, and conflicts

**Reused:**
- The magic-link sign-in and session handling, with no second auth system.
- `auth.users.id` as the parent identity.
- The adult `profiles` row for the parent's first name.
- The sky video.
- The Halo ring and corkboard art.
- The award moment in `ChicagoGame.tsx`.
- The sticker peel.

**Changes:**
- The three device-only stores above move to new server tables, keyed by an immutable child id.
- The game asks "who's playing?" once, and every save then names that child.

**Conflicts that need your decision:**
1. **Which sticker?** (§4, decision 1)
2. **The consent method.** COPPA consent isn't satisfied by an age gate, email and checkbox alone, and the brief leaves the method open. (§4, decision 2)
3. **Avatar art.** I can't make production 3D felt-puppet artwork; it needs to come from you. (§4, decision 3)
4. **Google Analytics on a children's page.** COPPA treats persistent identifiers from third-party trackers as personal information, so I recommend turning it off for /sunday. (§4, decision 4)

## 3. Data model (migration 001)

`supabase/001_sunday_child_profiles.sql` only **adds** tables and functions prefixed `sunday_`; no existing table is altered. `supabase/001_rollback.sql` removes exactly those.

| Table / function | Holds | Who can write |
|---|---|---|
| `sunday_consent_methods` | the available consent methods and on/off switches (all off at first) | admin only |
| `sunday_parent_consent` | status, method, notice version, evidence (verified email and sign-in time), revoke token, timestamps | Only through `sunday_give_consent()` / `sunday_revoke_consent()`, or the server for vendor and manual methods |
| `sunday_consent_outbox` | confirmatory and revocation messages waiting to be sent | server only (Edge Function) |
| `sunday_children` | immutable `id`, `parent_id`, nickname, optional age, avatar selections (asset IDs as JSON), created / last active | Parent creates (only after consent is verified), renames and edits the avatar. Deletion only through `sunday_delete_child`. |
| `sunday_reward_catalog` | the award events, with their points and sticker | Server only. Today one row: `chicago_first_complete` gives 5 points and the Tenny sticker. |
| `sunday_child_rewards` | earned rewards, **primary key (child, reward)** | Only through `sunday_grant_reward()` |
| `sunday_child_halo` (view) | Halo = sum of earned points, capped at 100 | derived, never stored separately |
| `sunday_sticker_placements` | sticker x / y / rotation per child | Family, and only for stickers that child earned |
| `sunday_child_progress` | per-game JSON (Chicago round, places finished…) | Family |
| `sunday_grant_reward(child, reward)` | checks the child is yours and consent is verified, reads the points from the catalog, inserts once | the only grant path |
| `sunday_delete_child(child)` | parent-only delete; refuses unless the parent signed in within 15 minutes | needs a fresh magic link |

How this meets the acceptance tests:
- **Siblings stay separate** because everything is keyed by child id.
- **A refresh or retry can't double-award** because of the primary key on (child, reward).
- **Renames and avatar edits never touch progress** because they're separate tables.
- **Another family's data can't be reached** because Row Level Security checks `parent_id = auth.uid()` on the server. The browser's choice of child id is never trusted on its own.
- **Halo rules don't change:** the same 5 points on the same event.

**Avatar data:** stored as asset IDs, not images, for example:
```
{"base":"girl","skin":"cocoa","outfit":"lavender","hair":"puffs","hairColor":"red","glasses":"round","v":1}
```
The puppet is rebuilt from layered artwork on load, so new outfits never need a migration.

## 4. Decisions (updated 2 Dec 2026)

1. **Sticker: keep Tenny.** The catalog row is `chicago_first_complete`, worth 5 points plus the `tenny` sticker, the same as today.
2. **Consent: configurable, one-session, no vendor.** Research is from the official 2025 COPPA final rule, 90 FR 16918, §312.5:
   - **Email Plus, §312.5(b)(2)(viii):** "Provided that, an operator that does not 'disclose'… children's personal information, may use an email coupled with additional steps…" The additional step can be a *confirmatory email after consent*, which must tell the parent they can revoke.
   - **Text Plus, §312.5(b)(2)(ix):** the same rules, by text message. It's new in 2025 (compliance date 22 Apr 2026).
   - **What that means here:** both can run inside a single onboarding session. The parent's magic-link sign-in proves the email, they confirm they're an adult and accept the notice, the profile switches on immediately, and the confirmatory message with a revoke link follows. No staff approval and no vendor fee.
   - **The condition that matters:** both methods are only available if tymple does **not disclose** children's personal information to third parties. A persistent identifier counts as personal information. Persistent identifiers collected **only to support internal operations** are exempt (§312.5(c)(7)).
     - **The problem:** Google Analytics stays on /sunday for now, so before Email Plus is switched on, someone needs to confirm GA is limited to internal operations. That means advertising features, Google Signals and data-sharing all off, and nothing used for ads or profiling.
     - **Otherwise:** a disclosure-capable method (card or ID check) is needed. This is the item for the legal review.
   - **How it's built:**
     - **Methods:** listed in `sunday_consent_methods`, each with an on/off switch. Email Plus, Text Plus, card, ID and manual are seeded, **all off until the review**.
     - **Self-serve methods** (Email Plus) complete through `sunday_give_consent()`. It checks on the server that the email was proven by a magic link in the last 30 minutes, and that the parent's birth year makes them 18 or older.
     - **Other methods** stay "pending" until a vendor webhook or an admin verifies them.
     - **Switching later** is one setting; sign-in doesn't need rebuilding.
     - **Confirmatory and revocation messages** are queued in `sunday_consent_outbox` and sent by a small Edge Function.
   - **Still needed for Email Plus:**
     - **An email-sending service for the confirmatory email.** Supabase Auth only sends its own sign-in emails. Options are Resend or Postmark (free tiers), or the SMTP tymple already uses, if any. Setting one up is an account step I'll leave to you.
     - **The parental notice text and its version label.**
   - **Text Plus** additionally needs a verified phone number (Supabase phone OTP via an SMS provider).
3. **Avatar art: the Baby Junebug boards (updated 2 Dec 2026).** Layers are cut from your three boards by `tools/prepare_avatar_boards.py`: the 8 outfits from the Outfit Board (their beanie heads removed), the 15 hairstyles plus "No Hair" from the Hair Style Board, and the 5 glasses from the Glasses Board. Every piece is lined up on the board's bald head by the eyes. Skin is re-tinted into 8 tones (head, arms, hands, legs); hair comes in black, brown, red and blonde. There is no hat option.
4. **Google Analytics: kept on /sunday for now.** See the Email Plus condition above.
5. **Running the SQL:** you or tymple's Supabase admin, in the SQL Editor.

## 5. Build plan (after the decisions)

| Step | Files | What it does |
|---|---|---|
| 1. Migration | `profiles/supabase/001_*.sql` | You run it, then the read-only checks at the bottom. |
| 2. Family layer | new `framer-code/SundaySchool/Family.tsx` | Over the existing sky video: sign-in / register / guest choice, then the parent age gate (birth year, neutral), then the existing magic link, then the parental notice and consent request, then add a child (nickname, optional age), then the avatar builder, then into Sunday School. |
| 3. Who's Playing? | `Family.tsx` | Puppet portraits and names for returning families. The active child is remembered per device (child id only), and siblings can switch without a new email. |
| 4. Parent area | `Family.tsx` | Add, rename and delete children (delete needs a fresh magic link), see progress and consent status, sign out. Optional device PIN for convenience. |
| 5. My Profile and avatar builder | new `Avatar.tsx` | Following `my_profile_v2.html`:<br>• **Title:** "My Profile" only.<br>• **Categories:** Boy/Girl + skin, Clothes, Hair + hair color (black, brown, red, blonde), Glasses. The Hat option was removed on 2 Dec 2026.<br>• **Names:** "No hair" (not "Bald"), and no outfit named Megan.<br>• **Background:** the cotton-ball cloud.<br>• **Saves:** asset IDs to `sunday_children.avatar`. |
| 6. Saves | `ChicagoGame.tsx`, `HaloBoard.tsx`, `Places.tsx`, `Palmas.tsx` | At the existing award moment, call `sunday_grant_reward('chicago_first_complete')`. Load Halo, stickers, placements and progress for the active child. |
| 7. Guest play | `FieldTrip.tsx` | Guests play with device-only saves, as today. When a parent creates a profile, rewards earned as a guest are offered for transfer through the same grant function (so still credited once, under the same rules). |
| 8. QA | | The brief's acceptance tests: two siblings on two devices, refresh and retry, rename, unauthorized access with a second test account, adult pages unchanged, desktop and phone. |

## 6. Backup, rollback and deployment

- **Backup:** Supabase › Database › Backups. Note the latest daily backup time before running 001. On the free plan, export `profiles` to CSV first as a precaution, though 001 doesn't touch it.
- **Run:** SQL Editor › New query › paste `001_sunday_child_profiles.sql` › Run. Then run the three checks at the end of the file.
- **Auth settings:** no change needed. Magic links already redirect to `https://tymple.com/sunday`. Confirm it's still listed under Authentication › URL Configuration › Redirect URLs.
- **Rollback:** export the `sunday_*` tables, then run `001_rollback.sql`. Adult data is unaffected either way.
- **Release:** the Framer changes ship behind a flag (as the Field Trip did), get tested with two real family accounts, then get switched on.

## 7. What was built (2 Dec 2026)

| File | What it does |
|---|---|
| `framer-code/SundaySchool/Family.tsx` (new) | Guest choice on the sign-in screen, parent age gate, parental notice and consent, add a child, Who's Playing?, Parent area (behind a grown-up question: rename, edit puppet, delete, consent status, withdraw consent, sign out), the name chip, guest-reward transfer. All server calls are in `api`. |
| `framer-code/SundaySchool/Avatar.tsx` (new) | The My Profile builder and the layered Baby Junebug puppet. |
| `field-trip/avatar/` (new) | Puppet layers made by `tools/prepare_avatar_boards.py` from the Baby Junebug outfit, hair and glasses boards. |
| `ChicagoGame.tsx`, `HaloBoard.tsx`, `Places.tsx`, `Palmas.tsx` | Saves go to a per-child copy on the device (`ss-ft-progress:<child id>`) and are mirrored to the server. The Chicago award calls `sunday_grant_reward`. Guests keep the old device-only keys, so nothing changes for them. |
| `HaloBoard.tsx` | With a child playing, it becomes **My Profile**: puppet, nickname, "Edit Avatar", Halo and stickers. |
| `SundaySchool.tsx` | Mounts it all for every visitor (the `?profiles` flag was removed on 2 Dec 2026, when profiles went live for everyone). |

**Before the SQL is run**, `?profiles` shows "Profiles are coming soon" and falls back to device-only play.

### How to try it locally
`tools/preview/dev.sh`, then open `/tools/preview/index.html?profiles`. The preview options are:
- `db=reset`: start with an empty database.
- `parent=b`: sign in as a second family.
- `stale`: an old sign-in, to test delete.
- `db=missing`: the SQL hasn't been run.
- `out`: signed out.

### Acceptance checks run in the preview
- **Consent:** a parent was verified in one session with Email Plus, and the confirmatory email was queued.
- **Age gate:** a 2015 birth year was refused.
- **Siblings:** June and Eli each got their own puppet. Eli's award gave +5 and Tenny once; two retries returned `granted: false` and June stayed at 0.
- **New device:** with every local save wiped, the Halo, sticker, sticker position and finished state came back from the server, so a replay can't re-award.
- **Rename:** Eli became Elijah and kept his Halo, sticker and placement.
- **Second family:** sees no children, and can't award, place a sticker or delete.
- **Delete:** refused without a fresh sign-in.
- **Guest play, then sign-in:** the parent picks which child gets the guest rewards, once.
- **Flag off:** the page is unchanged and the Field Trip opens with no errors.
- **Layout:** checked on desktop and phone, including the builder with its tabs pinned on phones.

### Still to do before switching it on
1. Legal review of the parental notice (marked DRAFT) and the GA question (§4.2), then turn on `email_plus` in `sunday_consent_methods`.
2. An email service and a small Edge Function to send `sunday_consent_outbox` messages (the confirmatory email with the withdraw link).
3. ~~Run `001_sunday_child_profiles.sql`, test with real family accounts, then remove the flag.~~ Done 2 Dec 2026: SQL run, flag removed, profiles on for everyone. Still open: legal review of the notice and the consent-email sender.
4. Avatar art is done from the boards. Adding an outfit or hairstyle later means adding it to a board image and re-running `tools/prepare_avatar_boards.py`.
