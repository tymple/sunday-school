// Local preview entry: fake Supabase (signed in unless ?out), then the real page.
// Child profiles are on for everyone. The fake database lives in localStorage ("fake-db") so refreshes keep it and
// mirrors the rules in profiles/supabase/001_sunday_child_profiles.sql: consent before adding a child, one award per
// (child, reward), Halo capped at 100, delete needs a recent sign-in. ?db=reset clears it, ?db=missing behaves as if
// the migration hasn't run, ?parent=b signs in as a second family (to check one family can't see another's children).
import * as React from "react"
import { createRoot } from "react-dom/client"
import SundaySchool from "../../framer-code/SundaySchool/SundaySchool.tsx"
import * as family from "../../framer-code/SundaySchool/Family.tsx"

const q = new URLSearchParams(location.search)
let signedIn = !q.has("out") && localStorage.getItem("fake-signed-out") !== "1"
if (q.has("out")) localStorage.removeItem("fake-signed-out")
const uid = q.get("parent") === "b" ? "parent-b" : "parent-a"
const missingDb = q.get("db") === "missing"
if (q.get("db") === "reset") localStorage.removeItem("fake-db")
let freshLogin = q.has("stale") ? 0 : Date.now() // the magic-link sign-in time (amr) the SQL checks

type Row = Record<string, any>
const db: Record<string, Row[]> = (() => {
  try {
    const d = JSON.parse(localStorage.getItem("fake-db") || "null")
    if (d) return d
  } catch {}
  return {
    sunday_consent_methods: [
      { method: "email_plus", enabled: true, self_serve: true, label: "Email Plus" },
      { method: "text_plus", enabled: false, self_serve: true, label: "Text Plus" },
    ],
    sunday_parent_consent: [],
    sunday_children: [],
    sunday_reward_catalog: [{ reward_key: "chicago_first_complete", points: 5, sticker_id: "tenny" }],
    sunday_child_rewards: [],
    sunday_sticker_placements: [],
    sunday_child_progress: [],
  }
})()
const persist = () => localStorage.setItem("fake-db", JSON.stringify(db))
const uuid = () => crypto.randomUUID()
const err = (message: string, code = "P0001") => ({ data: null, error: { message, code } })
const mine = (childId: string) => db.sunday_children.some((c) => c.id === childId && c.parent_id === uid)
const hasConsent = () => db.sunday_parent_consent.some((c) => c.parent_id === uid && c.status === "verified")
const halo = (childId: string) => Math.min(100, db.sunday_child_rewards.filter((r) => r.child_id === childId).reduce((s, r) => s + r.points, 0))

// row-level security: what this parent may read in each table
function visible(t: string): Row[] {
  if (t === "sunday_consent_methods") return db[t]
  if (t === "sunday_parent_consent") return db[t].filter((r) => r.parent_id === uid)
  if (t === "sunday_children") return db[t].filter((r) => r.parent_id === uid)
  if (t === "sunday_child_halo") return db.sunday_children.filter((c) => c.parent_id === uid).map((c) => ({ child_id: c.id, halo: halo(c.id) }))
  return (db[t] || []).filter((r) => mine(r.child_id))
}

function from(t: string) {
  let op: "select" | "insert" | "update" | "upsert" = "select"
  let payload: any = null
  let conflict: string[] = []
  const filters: [string, any][] = []
  let shape: "many" | "single" | "maybe" = "many"
  const run = async () => {
    await new Promise((r) => setTimeout(r, 120)) // a little network latency
    if (missingDb && t.startsWith("sunday_") && t !== "sunday_events") return err(`relation "public.${t}" does not exist`, "42P01")
    if (t === "sunday_events") return { data: null, error: null }
    const match = (r: Row) => filters.every(([k, v]) => r[k] === v)
    if (op === "select") {
      const rows = visible(t).filter(match).map((r) => ({ ...r }))
      if (shape === "many") return { data: rows, error: null }
      if (shape === "single" && rows.length !== 1) return err("expected one row", "PGRST116")
      return { data: rows[0] || null, error: null }
    }
    if (op === "insert" && t === "sunday_children") {
      const row = payload
      if (row.parent_id !== uid) return err("new row violates row-level security policy", "42501")
      if (!hasConsent()) return err("new row violates row-level security policy (parental consent required)", "42501")
      if (!row.nickname || row.nickname.length > 24) return err("nickname check", "23514")
      const r = { id: uuid(), created_at: new Date().toISOString(), last_active_at: null, avatar_version: 1, ...row }
      db[t].push(r)
      persist()
      return { data: shape === "many" ? [r] : r, error: null }
    }
    if (op === "update") {
      if (t !== "sunday_children" && t !== "sunday_sticker_placements" && t !== "sunday_child_progress") return err("permission denied", "42501")
      visible(t).filter(match).forEach((r) => Object.assign(r, payload))
      persist()
      return { data: null, error: null }
    }
    if (op === "upsert") {
      const row = payload
      if (!mine(row.child_id)) return err("new row violates row-level security policy", "42501")
      if (t === "sunday_sticker_placements" && !db.sunday_child_rewards.some((r) => r.child_id === row.child_id && r.sticker_id === row.sticker_id)) return err("new row violates row-level security policy (sticker not earned)", "42501")
      if (t === "sunday_child_progress" && JSON.stringify(row.data).length >= 4096) return err("progress too large", "23514")
      const ex = db[t].find((r) => conflict.every((k) => r[k] === row[k]))
      if (ex) Object.assign(ex, row)
      else db[t].push({ ...row })
      persist()
      return { data: null, error: null }
    }
    return err("permission denied", "42501")
  }
  const b: any = {
    select: (_c?: string) => b,
    insert: (row: Row) => ((op = "insert"), (payload = row), b),
    update: (patch: Row) => ((op = "update"), (payload = patch), b),
    upsert: (row: Row, o?: { onConflict?: string }) => ((op = "upsert"), (payload = row), (conflict = (o?.onConflict || "").split(",")), b),
    eq: (k: string, v: any) => (filters.push([k, v]), b),
    order: () => b,
    single: () => ((shape = "single"), b),
    maybeSingle: () => ((shape = "maybe"), b),
    then: (res: any, rej: any) => run().then(res, rej),
  }
  return b
}

const rpcs: Record<string, (a: any) => any> = {
  sunday_give_consent({ p_method, p_notice_version, p_birth_year }) {
    const m = db.sunday_consent_methods.find((x) => x.method === p_method && x.enabled)
    if (!m) return err("consent method not available")
    if (new Date().getFullYear() - p_birth_year < 18) return err("parent must be an adult")
    if (Date.now() - freshLogin > 30 * 60e3) return err("please sign in again from a fresh email link")
    const row = { parent_id: uid, status: m.self_serve ? "verified" : "pending", method: p_method, notice_version: p_notice_version, verified_at: new Date().toISOString() }
    db.sunday_parent_consent = db.sunday_parent_consent.filter((r) => r.parent_id !== uid).concat(row)
    console.info("[outbox] confirm_email queued for", uid)
    return { data: row.status, error: null }
  },
  sunday_revoke_consent() {
    db.sunday_parent_consent.filter((r) => r.parent_id === uid).forEach((r) => (r.status = "revoked"))
    return { data: null, error: null }
  },
  sunday_grant_reward({ p_child, p_reward, p_source }) {
    if (!mine(p_child)) return err("not your child")
    if (!hasConsent()) return err("parental consent required")
    const cat = db.sunday_reward_catalog.find((r) => r.reward_key === p_reward)
    if (!cat) return err("unknown reward")
    const has = db.sunday_child_rewards.some((r) => r.child_id === p_child && r.reward_key === p_reward)
    if (!has) db.sunday_child_rewards.push({ child_id: p_child, reward_key: p_reward, points: cat.points, sticker_id: cat.sticker_id, source: p_source || "play", earned_at: new Date().toISOString() })
    return { data: [{ granted: !has, halo: halo(p_child), sticker_id: cat.sticker_id }], error: null }
  },
  sunday_delete_child({ p_child }) {
    if (!mine(p_child)) return err("not your child")
    if (Date.now() - freshLogin > 15 * 60e3) return err("please sign in again to delete a profile")
    db.sunday_children = db.sunday_children.filter((c) => c.id !== p_child)
    for (const t of ["sunday_child_rewards", "sunday_sticker_placements", "sunday_child_progress"]) db[t] = db[t].filter((r) => r.child_id !== p_child)
    return { data: null, error: null }
  },
}

const listeners = new Set<(e: string, s: any) => void>()
const meta = () => JSON.parse(localStorage.getItem(`fake-meta:${uid}`) || "{}")
const session = () => (signedIn ? { user: { id: uid, email: `${uid}@example.test`, user_metadata: meta() } } : null)
;(window as any).supabase = {
  auth: {
    getSession: async () => ({ data: { session: session() } }),
    getUser: async () => ({ data: { user: session()?.user || null } }),
    updateUser: async ({ data }: any) => {
      localStorage.setItem(`fake-meta:${uid}`, JSON.stringify({ ...meta(), ...data }))
      return { data: { user: session()?.user }, error: null }
    },
    onAuthStateChange: (f: any) => (listeners.add(f), { data: { subscription: { unsubscribe: () => listeners.delete(f) } } }),
    signInWithOtp: async () => {
      // the preview has no email: pretend the parent clicked the magic link straight away
      setTimeout(() => {
        signedIn = true
        freshLogin = Date.now()
        localStorage.removeItem("fake-signed-out")
        listeners.forEach((f) => f("SIGNED_IN", session()))
      }, 600)
      return { error: null }
    },
    signOut: async () => {
      signedIn = false
      localStorage.setItem("fake-signed-out", "1")
      listeners.forEach((f) => f("SIGNED_OUT", null))
      return { error: null }
    },
  },
  from,
  rpc: async (name: string, args: any) => {
    await new Promise((r) => setTimeout(r, 150))
    if (missingDb) return err(`function ${name} does not exist`, "PGRST202")
    const r = rpcs[name]?.(args) ?? err("no such function", "PGRST202")
    persist()
    return r
  },
}
;(window as any).__fakeDb = db
;(window as any).__family = family // preview-only test hook
createRoot(document.getElementById("root")!).render(<SundaySchool />)
