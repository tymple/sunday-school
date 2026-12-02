// Sunday School families: parent-managed child profiles on top of the existing tymple magic-link sign-in.
// Server side: profiles/supabase/001_sunday_child_profiles.sql (RLS + functions). Nothing here is trusted for
// authorization; the browser only chooses which of the parent's own children is playing.
//
// Flow (all over the existing sky video): sign in / guest → parent age gate → parental notice + consent → add a
// child → My Profile avatar builder → play. Returning families: Who's Playing? Parent area behind a grown-up check;
// deleting a profile also needs a fresh magic link (enforced in SQL).
import * as React from "react"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { AvatarBuilder, Puppet, NEW_AVATAR, sanitize, useAvatarManifest, type AvatarSel } from "./Avatar.tsx"

export const NOTICE_VERSION = "draft-2026-12-02" // bump when the parental notice text changes
const ACTIVE_KEY = "ss-active-child"
const GUEST_KEY = "ss-guest"

export type Child = { id: string; nickname: string; age: number | null; avatar: AvatarSel; last_active_at?: string }
type Consent = { status: "pending" | "verified" | "revoked"; method: string | null; notice_version: string } | null
type Method = { method: string; enabled: boolean; self_serve: boolean; label: string }

const sb = () => (typeof window !== "undefined" ? (window as any).supabase : null)
const missing = (e: any) => !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|schema cache/i.test(e.message || ""))

// ---------------------------------------------------------------- server calls
export const api = {
    async methods(): Promise<Method[] | "missing"> {
        const { data, error } = await sb().from("sunday_consent_methods").select("method,enabled,self_serve,label")
        if (missing(error)) return "missing"
        return (data || []).filter((m: Method) => m.enabled)
    },
    async consent(): Promise<Consent | "missing"> {
        const { data, error } = await sb().from("sunday_parent_consent").select("status,method,notice_version").maybeSingle()
        if (missing(error)) return "missing"
        return data || null
    },
    async giveConsent(method: string, birthYear: number) {
        const { data, error } = await sb().rpc("sunday_give_consent", { p_method: method, p_notice_version: NOTICE_VERSION, p_birth_year: birthYear })
        if (error) throw error
        return data as "verified" | "pending"
    },
    async revokeConsent() {
        const { error } = await sb().rpc("sunday_revoke_consent")
        if (error) throw error
    },
    async children(): Promise<Child[]> {
        const { data, error } = await sb().from("sunday_children").select("id,nickname,age,avatar,last_active_at").order("created_at")
        if (error) throw error
        return (data || []).map((c: any) => ({ ...c, avatar: sanitize(c.avatar, null) }))
    },
    async addChild(nickname: string, age: number | null, avatar: AvatarSel, parentId: string): Promise<Child> {
        const { data, error } = await sb().from("sunday_children").insert({ parent_id: parentId, nickname: nickname.trim(), age, avatar }).select("id,nickname,age,avatar").single()
        if (error) throw error
        return { ...data, avatar: sanitize(data.avatar, null) }
    },
    async updateChild(id: string, patch: Partial<Pick<Child, "nickname" | "avatar" | "age">>) {
        const { error } = await sb().from("sunday_children").update(patch).eq("id", id)
        if (error) throw error
    },
    async deleteChild(id: string) {
        const { error } = await sb().rpc("sunday_delete_child", { p_child: id })
        if (error) throw error
    },
    async rewards(childId: string) {
        const [{ data: r, error: e1 }, { data: h, error: e2 }, { data: p, error: e3 }] = await Promise.all([
            sb().from("sunday_child_rewards").select("reward_key,points,sticker_id,earned_at").eq("child_id", childId),
            sb().from("sunday_child_halo").select("halo").eq("child_id", childId).maybeSingle(),
            sb().from("sunday_sticker_placements").select("sticker_id,x,y,rotation").eq("child_id", childId),
        ])
        if (e1 || e2 || e3) throw e1 || e2 || e3 // never replace a device copy with an empty one
        return { rewards: r || [], halo: h?.halo ?? 0, placements: p || [] }
    },
    async grant(childId: string, reward: string, source: "play" | "guest_transfer" = "play") {
        const { data, error } = await sb().rpc("sunday_grant_reward", { p_child: childId, p_reward: reward, p_source: source })
        if (error) throw error
        const row = Array.isArray(data) ? data[0] : data
        return row as { granted: boolean; halo: number; sticker_id: string | null }
    },
    async place(childId: string, sticker: string, x: number, y: number, rotation: number) {
        const row = { child_id: childId, sticker_id: sticker, x, y, rotation, updated_at: new Date().toISOString() }
        const { error } = await sb().from("sunday_sticker_placements").upsert(row, { onConflict: "child_id,sticker_id" })
        if (error) throw error
    },
    async progress(childId: string) {
        const { data, error } = await sb().from("sunday_child_progress").select("game_key,data").eq("child_id", childId)
        if (error) throw error
        return (data || []) as { game_key: string; data: any }[]
    },
    async saveProgress(childId: string, game: string, data: any) {
        const { error } = await sb().from("sunday_child_progress").upsert({ child_id: childId, game_key: game, data, updated_at: new Date().toISOString() }, { onConflict: "child_id,game_key" })
        if (error) throw error
    },
}

// ---------------------------------------------------------------- the active player (shared with the games)
type Player = { kind: "child"; child: Child } | { kind: "guest" } | { kind: "none" }
let player: Player = { kind: "none" }
const subs = new Set<() => void>()
function setPlayer(p: Player) {
    player = p
    try {
        if (p.kind === "child") localStorage.setItem(ACTIVE_KEY, p.child.id)
        if (p.kind === "guest") localStorage.setItem(GUEST_KEY, "1")
        else localStorage.removeItem(GUEST_KEY)
    } catch {}
    subs.forEach((f) => f())
}
export function usePlayer() {
    return useSyncExternalStore(
        (f) => (subs.add(f), () => subs.delete(f)),
        () => player,
        () => player
    )
}
/** Guest → back to the grown-up sign-in screen. */
export function leaveGuest() {
    setPlayer({ kind: "none" })
}
export const activeChild = () => (player.kind === "child" ? player.child : null)

/** localStorage key for game state: one per child, plain for guests (so guest play works as before). */
export const playerKey = (base: string) => (player.kind === "child" ? `${base}:${player.child.id}` : base)

/** After a game saves its local progress, mirror it to the child's server record (best effort). */
export function syncProgress(game: string, data: any) {
    const c = activeChild()
    if (!c) return
    api.saveProgress(c.id, game, data).catch(() => {})
}

/** Mirror the Field Trip record (places finished, Chicago rounds) after a local save. */
export function syncFieldTrip() {
    const c = activeChild()
    if (!c) return
    try {
        const p = JSON.parse(localStorage.getItem(playerKey("ss-ft-progress")) || "{}")
        syncProgress("field_trip", { done: p.done || {}, places: p.places || {} })
    } catch {}
}

/** Mirror corkboard positions (only earned stickers are accepted by the server). */
export function syncPlacements(placed: Record<string, { x: number; y: number; r: number }> | undefined) {
    const c = activeChild()
    if (!c || !placed) return
    Object.entries(placed).forEach(([id, p]) => api.place(c.id, id, p.x, p.y, Math.max(-45, Math.min(45, p.r || 0))).catch(() => {}))
}

/** Award at the existing award moment. Children: server grant (once per child). Guests: undefined → device logic. */
export async function grantReward(reward: string) {
    const c = activeChild()
    if (!c) return undefined
    try {
        const r = await api.grant(c.id, reward)
        // the server's Halo is the truth; keep this device's copy in step with it
        try {
            const k = playerKey("ss-ft-progress")
            const p = JSON.parse(localStorage.getItem(k) || "{}")
            p.halo = r.halo
            if (r.sticker_id && !(p.stickers || []).includes(r.sticker_id)) p.stickers = [...(p.stickers || []), r.sticker_id]
            localStorage.setItem(k, JSON.stringify(p))
            window.dispatchEvent(new Event("ss-progress-loaded"))
        } catch {}
        return r
    } catch {
        return null
    }
}

/** Load a child's saved Halo, stickers, placements and progress into this device's per-child copy. */
export async function hydrateChild(c: Child) {
    try {
        const [{ rewards, halo, placements }, prog] = await Promise.all([api.rewards(c.id), api.progress(c.id)])
        const ft = prog.find((g) => g.game_key === "field_trip")?.data || {}
        const done = { ...(ft.done || {}) }
        const chi = rewards.find((r: any) => r.reward_key === "chicago_first_complete")
        if (chi && !done.chicago) done.chicago = { first: chi.earned_at, rounds: [] }
        const p = {
            halo,
            stickers: rewards.map((r: any) => r.sticker_id).filter(Boolean),
            done,
            places: ft.places || {},
            placed: Object.fromEntries(placements.map((x: any) => [x.sticker_id, { x: x.x, y: x.y, r: x.rotation }])),
        }
        localStorage.setItem(`ss-ft-progress:${c.id}`, JSON.stringify(p))
        const round = prog.find((g) => g.game_key === "chicago")?.data?.round
        if (typeof round === "number") localStorage.setItem(`ss-tc-round:${c.id}`, String(round))
        window.dispatchEvent(new Event("ss-progress-loaded"))
    } catch {
        // offline: keep this device's last copy
    }
}

// ---------------------------------------------------------------- the gate
type Stage = "loading" | "signedOut" | "unavailable" | "age" | "notice" | "pending" | "add" | "avatar" | "who" | "parent" | "play"

export default function FamilyGate({ base, signedIn, onSignInScreen, mustChoose, onOpen }: { base: string; signedIn: boolean; onSignInScreen: React.ReactNode; mustChoose: number; onOpen?: (open: boolean) => void }) {
    const m = useAvatarManifest(base)
    const p = usePlayer()
    const [stage, setStage] = useState<Stage>("loading")
    const [children, setChildren] = useState<Child[]>([])
    const [methods, setMethods] = useState<Method[]>([])
    const [birthYear, setBirthYear] = useState<number | "">("")
    const [nick, setNick] = useState("")
    const [age, setAge] = useState<number | "">("")
    const [draft, setDraft] = useState<{ nickname: string; age: number | null } | null>(null)
    const [editing, setEditing] = useState<Child | null>(null)
    const [err, setErr] = useState("")
    const [busy, setBusy] = useState(false)
    const [gate, setGate] = useState<{ a: number; b: number; ans: string } | null>(null)
    const [userId, setUserId] = useState("")
    const [consentRow, setConsentRow] = useState<Consent>(null)
    const [offer, setOffer] = useState<Child | null>(null)

    const refresh = async () => {
        setErr("")
        const ms = await api.methods().catch(() => "missing" as const)
        if (ms === "missing") return setStage("unavailable")
        setMethods(ms)
        const c = await api.consent().catch(() => "missing" as const)
        if (c === "missing") return setStage("unavailable")
        setConsentRow(c)
        const { data } = await sb().auth.getUser()
        setUserId(data?.user?.id || "")
        if (!c || c.status === "revoked") return setStage("age")
        if (c.status === "pending") return setStage("pending")
        const kids = await api.children()
        setChildren(kids)
        if (!kids.length) return setStage("add")
        let last = ""
        try {
            last = localStorage.getItem(ACTIVE_KEY) || ""
        } catch {}
        const k = kids.find((x) => x.id === last)
        if (k && player.kind !== "child") {
            return pickChild(k) // same device, same child: no need to ask again
        }
        setStage(player.kind === "child" ? "play" : "who")
    }

    useEffect(() => {
        if (!signedIn) {
            let guest = false
            try {
                guest = localStorage.getItem(GUEST_KEY) === "1"
            } catch {}
            if (guest) {
                setPlayer({ kind: "guest" })
                setStage("play")
            } else setStage("signedOut")
            return
        }
        refresh()
    }, [signedIn])
    useEffect(() => setErr(""), [stage])
    // the page hides its scene while a family window is up, so the sky video sits behind it
    useEffect(() => onOpen?.(stage !== "play" || !!offer), [stage, offer])
    // "Grown-up sign in" from the guest chip
    useEffect(() => {
        if (!signedIn && p.kind === "none" && stage === "play") setStage("signedOut")
    }, [p.kind])
    // the profile chip asks to choose again
    useEffect(() => {
        if (mustChoose && signedIn) setStage(children.length ? "who" : "add")
    }, [mustChoose])

    const guestReward = () => {
        try {
            const g = JSON.parse(localStorage.getItem("ss-ft-progress") || "{}")
            return !!g?.done?.chicago && !g.transferred
        } catch {
            return false
        }
    }
    const pickChild = (c: Child) => {
        setPlayer({ kind: "child", child: c })
        sb().from("sunday_children").update({ last_active_at: new Date().toISOString() }).eq("id", c.id).then(() => {}, () => {})
        hydrateChild(c)
        if (guestReward()) {
            setOffer(c)
            setStage("who") // the question shows over Who's Playing?
        } else setStage("play")
    }
    // rewards earned as a guest on this device can be credited once, to one child, through the same server rules
    const transferGuest = async (c: Child | null) => {
        try {
            const g = JSON.parse(localStorage.getItem("ss-ft-progress") || "{}")
            if (c) await api.grant(c.id, "chicago_first_complete", "guest_transfer")
            g.transferred = c ? c.id : "declined"
            localStorage.setItem("ss-ft-progress", JSON.stringify(g))
            const cur = activeChild()
            if (cur) await hydrateChild(cur)
        } catch {}
        setOffer(null)
        setStage("play")
    }

    const consent = async () => {
        setBusy(true)
        setErr("")
        try {
            const method = methods.find((x) => x.self_serve) || methods[0]
            const r = await api.giveConsent(method.method, Number(birthYear))
            if (r === "pending") setStage("pending")
            else setStage("add")
        } catch (e: any) {
            setErr(/sign in again/i.test(e.message) ? "For your security, please sign in again from a fresh email link." : e.message || "Something went wrong.")
        }
        setBusy(false)
    }

    const saveAvatar = async (a: AvatarSel) => {
        setBusy(true)
        setErr("")
        try {
            if (editing) {
                await api.updateChild(editing.id, { avatar: a })
                const upd = { ...editing, avatar: a }
                setChildren((l) => l.map((x) => (x.id === editing.id ? upd : x)))
                if (player.kind === "child" && player.child.id === editing.id) setPlayer({ kind: "child", child: upd })
                setEditing(null)
                setStage(player.kind === "child" ? "play" : "parent")
            } else if (draft) {
                const c = await api.addChild(draft.nickname, draft.age, a, userId)
                setChildren((l) => [...l, c])
                setDraft(null)
                pickChild(c)
            }
        } catch (e: any) {
            setErr(e.message || "Couldn’t save. Please try again.")
        }
        setBusy(false)
    }

    // My Profile › Edit Avatar (from the Halo board) opens the builder for the active child
    useEffect(() => {
        const f = () => {
            const c = activeChild()
            if (c) {
                setEditing(c)
                setStage("avatar")
            }
        }
        window.addEventListener("ss-edit-avatar", f)
        return () => window.removeEventListener("ss-edit-avatar", f)
    }, [])

    if (stage === "play" || stage === "loading") return null
    if (stage === "signedOut")
        return (
            <>
                {onSignInScreen}
                <button type="button" className="fm-guest" onClick={() => (setPlayer({ kind: "guest" }), setStage("play"))}>
                    Just looking? <b>Play as a guest</b>
                    <small>Progress stays on this device until a grown-up makes a profile.</small>
                </button>
                <style>{CSS}</style>
            </>
        )
    if (stage === "avatar")
        return (
            <AvatarBuilder
                base={base}
                initial={editing ? editing.avatar : NEW_AVATAR}
                name={editing?.nickname || draft?.nickname}
                saving={busy}
                onSave={saveAvatar}
                onCancel={() => (editing ? (setEditing(null), setStage(player.kind === "child" ? "play" : "parent")) : setStage("add"))}
            />
        )

    const years = Array.from({ length: 90 }, (_, i) => new Date().getFullYear() - i)
    return (
        <div className="fm-scrim" role="dialog" aria-modal="true">
            <style>{CSS}</style>
            <div className="fm-card">
                {stage === "unavailable" && (
                    <>
                        <h2>Profiles are coming soon</h2>
                        <p>Child profiles aren’t switched on yet. You can still play — progress is kept on this device.</p>
                        <button type="button" className="fm-btn" onClick={() => (setPlayer({ kind: "guest" }), setStage("play"))}>
                            Play
                        </button>
                    </>
                )}
                {stage === "age" && (
                    <>
                        <h2>Grown-ups first</h2>
                        <p>Sunday School profiles are set up by a parent or guardian. What year were you born?</p>
                        <select className="fm-input" value={birthYear} onChange={(e) => setBirthYear(e.target.value ? Number(e.target.value) : "")} aria-label="Birth year">
                            <option value="">Year</option>
                            {years.map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </select>
                        <button type="button" className="fm-btn" disabled={!birthYear} onClick={() => (new Date().getFullYear() - Number(birthYear) >= 18 ? setStage("notice") : setErr("Please ask a parent or guardian to set up your profile."))}>
                            Continue
                        </button>
                        {methods.length === 0 && <p className="fm-note">Profile sign-up isn’t open yet.</p>}
                    </>
                )}
                {stage === "notice" && (
                    <>
                        <h2>A note for parents</h2>
                        <div className="fm-notice" tabIndex={0}>
                            <p>
                                <b>What we collect:</b> your child’s first name or nickname, an optional age, the puppet they design, and their Sunday School game progress, Halo Points and stickers.
                            </p>
                            <p>
                                <b>What we don’t:</b> no child email, surname, birthday, school or photo. Profiles are private: no public leaderboards, no messaging, no ads.
                            </p>
                            <p>
                                <b>Your choices:</b> you can review, change or delete your child’s profile at any time in the Parent area, and withdraw this consent there or from the confirmation email we’ll send you.
                            </p>
                            <p className="fm-note">Notice version {NOTICE_VERSION}. DRAFT, pending legal review.</p>
                        </div>
                        <button type="button" className="fm-btn" disabled={busy || methods.length === 0} onClick={consent}>
                            {busy ? "One moment…" : "I’m the parent or guardian, and I agree"}
                        </button>
                        {methods.length === 0 && <p className="fm-note">Profile sign-up isn’t open yet.</p>}
                    </>
                )}
                {stage === "pending" && (
                    <>
                        <h2>Almost there</h2>
                        <p>We’re verifying your consent. You’ll be able to add your child’s profile as soon as it’s confirmed.</p>
                        <button type="button" className="fm-btn" onClick={() => (setPlayer({ kind: "guest" }), setStage("play"))}>
                            Play as a guest for now
                        </button>
                    </>
                )}
                {stage === "add" && (
                    <>
                        <h2>Who’s joining Sunday School?</h2>
                        <label className="fm-label">
                            First name or nickname
                            <input className="fm-input" maxLength={24} value={nick} onChange={(e) => setNick(e.target.value)} placeholder="e.g. June" />
                        </label>
                        <label className="fm-label">
                            Age <span className="fm-opt">(optional)</span>
                            <select className="fm-input" value={age} onChange={(e) => setAge(e.target.value ? Number(e.target.value) : "")}>
                                <option value="">Prefer not to say</option>
                                {Array.from({ length: 11 }, (_, i) => i + 3).map((a) => (
                                    <option key={a} value={a}>
                                        {a}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <p className="fm-note">Now hand the device to your child to design their puppet.</p>
                        <button type="button" className="fm-btn" disabled={!nick.trim()} onClick={() => (setDraft({ nickname: nick, age: age === "" ? null : Number(age) }), setNick(""), setAge(""), setStage("avatar"))}>
                            Make my puppet →
                        </button>
                        {children.length > 0 && (
                            <button type="button" className="fm-link" onClick={() => setStage("who")}>
                                Back
                            </button>
                        )}
                    </>
                )}
                {stage === "who" && (
                    <>
                        <h2>Who’s playing?</h2>
                        <div className="fm-kids">
                            {children.map((c) => (
                                <button key={c.id} type="button" className={`fm-kid ${p.kind === "child" && p.child.id === c.id ? "fm-on" : ""}`} onClick={() => pickChild(c)}>
                                    <span className="fm-portrait">
                                        <Puppet base={base} m={m} a={c.avatar} view="head" />
                                    </span>
                                    <b>{c.nickname}</b>
                                </button>
                            ))}
                        </div>
                        <button type="button" className="fm-link" onClick={() => setGate({ a: 6 + Math.floor(Math.random() * 4), b: 6 + Math.floor(Math.random() * 4), ans: "" })}>
                            Parent area
                        </button>
                    </>
                )}
                {stage === "parent" && (
                    <>
                        <h2>Parent area</h2>
                        <ul className="fm-list">
                            {children.map((c) => (
                                <ParentRow key={c.id} base={base} m={m} c={c} onRename={async (n) => (await api.updateChild(c.id, { nickname: n }), setChildren((l) => l.map((x) => (x.id === c.id ? { ...x, nickname: n } : x))))} onAvatar={() => (setEditing(c), setStage("avatar"))} onDelete={async () => {
                                    try {
                                        await api.deleteChild(c.id)
                                        setChildren((l) => l.filter((x) => x.id !== c.id))
                                        if (player.kind === "child" && player.child.id === c.id) setPlayer({ kind: "none" })
                                    } catch (e: any) {
                                        setErr(/sign in again/i.test(e.message) ? "To delete a profile, please sign in again from a fresh email link first." : e.message)
                                    }
                                }} />
                            ))}
                        </ul>
                        <div className="fm-row">
                            <button type="button" className="fm-btn" onClick={() => setStage("add")}>
                                + Add a child
                            </button>
                            <button type="button" className="fm-btn fm-ghost" onClick={() => setStage("who")}>
                                Done
                            </button>
                        </div>
                        {consentRow && (
                            <p className="fm-note">
                                Parental consent: {consentRow.status === "verified" ? "given" : consentRow.status}
                                {consentRow.method ? ` (${methods.find((x) => x.method === consentRow.method)?.label || consentRow.method})` : ""}. Notice {consentRow.notice_version}.
                            </p>
                        )}
                        <div className="fm-row fm-small">
                            <button type="button" className="fm-link" onClick={async () => {
                                if (!confirmInline()) return
                                await api.revokeConsent().catch(() => {})
                                setPlayer({ kind: "none" })
                                setStage("age")
                            }}>
                                Withdraw consent
                            </button>
                            <button type="button" className="fm-link" onClick={async () => (await sb().auth.signOut(), setPlayer({ kind: "none" }), setStage("signedOut"))}>
                                Sign out
                            </button>
                        </div>
                    </>
                )}
                {err && <p className="fm-err" role="alert">{err}</p>}
            </div>

            {offer && (
                <div className="fm-gate" role="dialog" aria-label="Guest rewards">
                    <div className="fm-card fm-gate-card">
                        <h3>Stickers from guest play</h3>
                        <p>Someone finished Chicago as a guest on this device. Who was it? We’ll add the 5 Halo Points and the Tenny sticker to their profile (only once).</p>
                        <div className="fm-row">
                            {children.map((c) => (
                                <button key={c.id} type="button" className="fm-btn" onClick={() => transferGuest(c)}>
                                    {c.nickname}
                                </button>
                            ))}
                            <button type="button" className="fm-btn fm-ghost" onClick={() => transferGuest(null)}>
                                None of them
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {gate && (
                <div className="fm-gate" role="dialog" aria-label="Grown-ups only">
                    <div className="fm-card fm-gate-card">
                        <h3>Grown-ups only</h3>
                        <p>
                            What is {gate.a} × {gate.b}?
                        </p>
                        <input className="fm-input" inputMode="numeric" autoFocus value={gate.ans} onChange={(e) => setGate({ ...gate, ans: e.target.value })} aria-label="Answer" />
                        <div className="fm-row">
                            <button type="button" className="fm-btn" onClick={() => (Number(gate.ans) === gate.a * gate.b ? (setGate(null), setStage("parent")) : setGate({ ...gate, ans: "" }))}>
                                Continue
                            </button>
                            <button type="button" className="fm-btn fm-ghost" onClick={() => setGate(null)}>
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
const confirmInline = () => true // the button label is explicit; a confirm() dialog would block automation and kiosk use

function ParentRow({ base, m, c, onRename, onAvatar, onDelete }: { base: string; m: any; c: Child; onRename: (n: string) => Promise<void>; onAvatar: () => void; onDelete: () => Promise<void> }) {
    const [name, setName] = useState(c.nickname)
    const [sure, setSure] = useState(false)
    return (
        <li className="fm-li">
            <span className="fm-portrait fm-sm">
                <Puppet base={base} m={m} a={c.avatar} view="head" />
            </span>
            <input className="fm-input fm-name" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== c.nickname && onRename(name.trim())} aria-label={`Rename ${c.nickname}`} />
            <button type="button" className="fm-link" onClick={onAvatar}>
                Edit puppet
            </button>
            {sure ? (
                <button type="button" className="fm-link fm-danger" onClick={onDelete}>
                    Delete {c.nickname} for good
                </button>
            ) : (
                <button type="button" className="fm-link" onClick={() => setSure(true)}>
                    Delete…
                </button>
            )}
        </li>
    )
}

/** Top-right chip on the page: the active child's puppet. Opens My Profile or switches player. */
export function ProfileChip({ base, onOpenProfile, onSwitch, onSignIn }: { base: string; onOpenProfile: () => void; onSwitch: () => void; onSignIn?: () => void }) {
    const m = useAvatarManifest(base)
    const p = usePlayer()
    const [open, setOpen] = useState(false)
    if (p.kind === "guest")
        return (
            <div className="fm-chip-wrap">
                <style>{CSS}</style>
                <button type="button" className="fm-chip fm-chip-guest" onClick={onSignIn}>
                    Playing as a guest · <u>Grown-up sign in</u>
                </button>
            </div>
        )
    if (p.kind !== "child") return null
    return (
        <div className="fm-chip-wrap">
            <style>{CSS}</style>
            <button type="button" className="fm-chip" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${p.child.nickname}'s profile`}>
                <span className="fm-portrait fm-xs">
                    <Puppet base={base} m={m} a={p.child.avatar} view="head" />
                </span>
                <b>{p.child.nickname}</b>
            </button>
            {open && (
                <div className="fm-menu">
                    <button type="button" onClick={() => (setOpen(false), onOpenProfile())}>
                        My Profile
                    </button>
                    <button type="button" onClick={() => (setOpen(false), onSwitch())}>
                        Switch player
                    </button>
                </div>
            )}
        </div>
    )
}

const CSS = `
.fm-scrim *,.fm-chip-wrap *,.fm-guest{box-sizing:border-box}
.fm-scrim{position:fixed;inset:0;z-index:2147483050;display:grid;place-items:center;padding:18px;background:rgba(13,30,60,.08);overflow:auto;font-family:Nunito,system-ui,sans-serif}
.fm-card{width:min(460px,100%);background:rgba(250,245,237,.97);border-radius:28px;padding:26px 24px 22px;box-shadow:0 24px 60px rgba(0,30,70,.35);display:flex;flex-direction:column;gap:12px;color:#242222}
.fm-card h2{margin:0;font:900 26px/1.15 Nunito,sans-serif;color:#1a4d82}
.fm-card p{margin:0;font:700 16px/1.45 Nunito,sans-serif}
.fm-note{font-size:13.5px!important;color:#5c6670}
.fm-err{color:#b3261e!important;font-size:14.5px!important}
.fm-input{width:100%;min-height:50px;border-radius:14px;border:2px solid #cfd8de;background:#fff;padding:0 14px;font:800 17px Nunito,sans-serif;color:#242222}
.fm-label{display:flex;flex-direction:column;gap:6px;font:900 15px Nunito,sans-serif}
.fm-opt{font-weight:700;color:#6b7680}
.fm-btn{min-height:52px;border-radius:999px;border:0;background:#70257C;color:#fff;font:900 17px/1 Nunito,sans-serif;cursor:pointer;padding:0 22px;box-shadow:0 4px 0 #4a1652}
.fm-btn:disabled{opacity:.5;cursor:default}
.fm-ghost{background:#fff;color:#242222;box-shadow:0 3px 0 rgba(0,0,0,.12)}
.fm-link{border:0;background:none;font:800 15px Nunito,sans-serif;color:#1a4d82;text-decoration:underline;cursor:pointer;padding:8px 4px;min-height:44px}
.fm-danger{color:#b3261e}
.fm-row{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.fm-small{justify-content:space-between}
.fm-notice{max-height:240px;overflow:auto;background:#fff;border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.fm-notice p{font-size:15px!important;font-weight:600!important}
.fm-kids{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:12px}
.fm-kid{display:flex;flex-direction:column;align-items:center;gap:6px;border:3px solid transparent;border-radius:22px;background:#fff;padding:10px 6px 12px;cursor:pointer;font:900 17px Nunito,sans-serif;color:#242222;box-shadow:0 4px 12px rgba(0,30,70,.12)}
.fm-kid:hover,.fm-kid.fm-on{border-color:#FFE600}
.fm-portrait{display:block;width:96px;border-radius:50%;overflow:hidden;background:radial-gradient(circle at 50% 40%,#fff,#d9ecf9)}
.fm-sm{width:52px;flex:none}
.fm-xs{width:38px}
.fm-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.fm-li{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#fff;border-radius:16px;padding:8px 10px}
.fm-name{flex:1;min-width:120px;min-height:44px}
.fm-gate{position:fixed;inset:0;display:grid;place-items:center;background:rgba(13,30,60,.4);padding:18px}
.fm-gate-card{width:min(340px,100%)}
.fm-gate-card h3{margin:0;font:900 22px Nunito,sans-serif;color:#1a4d82}
.fm-guest{position:fixed;left:50%;bottom:max(22px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:5;display:flex;flex-direction:column;align-items:center;gap:2px;border:0;border-radius:20px;background:rgba(250,245,237,.9);padding:12px 20px;font:700 15px Nunito,sans-serif;color:#242222;cursor:pointer;box-shadow:0 8px 20px rgba(0,30,70,.25)}
.fm-guest small{font-size:12px;color:#5c6670}
.fm-chip-wrap{position:fixed;left:max(14px,env(safe-area-inset-left));top:max(14px,env(safe-area-inset-top));z-index:2147482900;font-family:Nunito,system-ui,sans-serif}
.fm-chip{display:flex;align-items:center;gap:8px;border:3px solid #fff;border-radius:999px;background:#FAF5ED;padding:3px 14px 3px 3px;cursor:pointer;font:900 15px Nunito,sans-serif;color:#242222;box-shadow:0 5px 12px rgba(0,30,70,.25)}
.fm-chip-guest{padding:10px 16px;font-size:14px}
.fm-menu{margin-top:8px;background:#fff;border-radius:16px;box-shadow:0 10px 24px rgba(0,30,70,.25);display:flex;flex-direction:column;overflow:hidden}
.fm-menu button{border:0;background:none;text-align:left;padding:12px 16px;font:800 15px Nunito,sans-serif;cursor:pointer;min-height:44px}
.fm-menu button:hover{background:#f3efe6}
`
