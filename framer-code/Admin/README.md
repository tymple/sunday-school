# Admin > Subscriptions

A Super-Admin-only page on tymple.com/admin listing the paid services in the tymple tech stack (Framer, Supabase, Claude, ElevenLabs): monthly cost, next due date, overdue / due-soon status, a "Mark paid" button that moves the due date to the same day next month, and monthly and yearly totals.

## Install

1. **Supabase → SQL Editor:** run `../tymple_subscriptions.sql`. It creates `public.tymple_subscriptions` (only `tymple_is_admin()` can read or write it) and adds the four services with no cost or due date set.
2. **Framer → Assets → Code:** create a code file named `Subscriptions` in the same folder as `Admin.tsx` and paste in `Subscriptions.tsx`.
3. **Framer → `Admin.tsx`:** make these five edits (names below are descriptive; use whatever `Admin.tsx` calls the current tab and the role):
   - Import it next to the Sunday School import:
     `import Subscriptions from "./Subscriptions.tsx"`
   - In the list of valid tab ids (`"overview", "command", … "forecast", "sunday", …`), add `"subscriptions"` after `"forecast"`.
   - In the **Macro Edits** menu, right after the Forecast entry:
     `{ id: "forecast", label: "Forecast", group: "Growth" },`
     add
     `{ id: "subscriptions", label: "Subscriptions", group: "Growth" },`
   - In the check that gives the page the dark background (`tab === "forecast" || tab === "sunday" || …`), add `|| tab === "subscriptions"`.
   - Next to `role === "super" && tab === "forecast" && <Forecast />`, add
     `{role === "super" && tab === "subscriptions" && <Subscriptions />}`
4. Save, merge the Framer branch, then **Publish → Update**. The page is then at tymple.com/admin?tab=subscriptions and under Macro Edits → Growth.

Super Admin only twice over: the panel only renders for the `super` role, and the table's row-level security refuses everyone else.
