// Sunday School families: parent-managed child profiles on top of the existing tymple magic-link sign-in.
// Server side: profiles/supabase/001_sunday_child_profiles.sql (RLS + functions). Nothing here is trusted for
// authorization; the browser only chooses which of the parent's own children is playing.
//
// Flow (all over the existing sky video): sign in / guest → parent age gate → parental notice + consent → add a
// child → My Profile avatar builder → play. Returning families: Who's Playing? Parent area behind a grown-up check;
// deleting a profile also needs a fresh magic link (enforced in SQL).
import * as React from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { AvatarBuilder, Puppet, NEW_AVATAR, sanitize, useAvatarManifest, type AvatarSel, cdnPlay, cdnFetch, cssUrl } from "./Avatar.tsx"

export const NOTICE_VERSION = "draft-2026-12-02" // bump when the parental notice text changes
const ACTIVE_KEY = "ss-active-child"
const GUEST_KEY = "ss-guest" // retired: everyone signs in now
const RESUME_KEY = "ss-consent-resume" // asked for a fresh link at the consent step: come back to it, not to the start
const ADULT_KEY = "ss-adult" // the signed-in grown-up chose to play as themselves (holds their user id)

export type Child = { id: string; nickname: string; age: number | null; avatar: AvatarSel; last_active_at?: string }
type Consent = { status: "pending" | "verified" | "revoked"; method: string | null; notice_version: string } | null
type Method = { method: string; enabled: boolean; self_serve: boolean; label: string }

// window.supabase is set by tymple's shared Supabase module, which SundaySchool.tsx imports
const sb = () => (typeof window !== "undefined" ? (window as any).supabase : null)
const missing = (e: any) => !!e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /does not exist|schema cache/i.test(e.message || ""))

/** Emails a sign-in link that comes back to this page (or to the app, inside the app). */
export async function sendSignInLink(email: string) {
    const inApp = typeof navigator !== "undefined" && navigator.userAgent.includes("TympleMobile")
    const { error } = await sb().auth.signInWithOtp({ email, options: { emailRedirectTo: inApp ? "tymple://auth/callback" : "https://tymple.com/sunday" } })
    if (error) throw error
}
/** The birth year this parent had already given when they asked for a fresh link (kept an hour, used once), or null. */
function takeResume(uid: string): number | null {
    try {
        const r = JSON.parse(localStorage.getItem(RESUME_KEY) || "null")
        localStorage.removeItem(RESUME_KEY)
        return r && r.uid === uid && Date.now() - r.at < 60 * 60e3 ? Number(r.year) || null : null
    } catch {
        return null
    }
}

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
    async grantAdult(reward: string) {
        const { data, error } = await sb().rpc("sunday_grant_adult_reward", { p_reward: reward })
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
type Player = { kind: "child"; child: Child } | { kind: "adult"; avatar: AvatarSel | null; name: string } | { kind: "guest" } | { kind: "none" }
/** The player's own puppet (a child's, or a grown-up's saved on their sign-in account), or null. */
export const playerAvatar = (p: Player): AvatarSel | null => (p.kind === "child" ? p.child.avatar : p.kind === "adult" ? p.avatar : null)
export const playerName = (p: Player) => (p.kind === "child" ? p.child.nickname : p.kind === "adult" ? p.name || "Grown-up" : "")
// a grown-up's puppet and name live in their tymple sign-in's user data (no table needed)
const cleanName = (n: any) => (typeof n === "string" ? n.trim().slice(0, 24) : "")
async function adultMeta(): Promise<{ avatar: AvatarSel | null; name: string }> {
    try {
        const { data } = await sb().auth.getUser()
        const md = data?.user?.user_metadata || {}
        return { avatar: md.sunday_avatar ? sanitize(md.sunday_avatar, null) : null, name: cleanName(md.sunday_name) }
    } catch {
        return { avatar: null, name: "" }
    }
}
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
/** Sign out of tymple on this device and forget who was playing. */
export async function signOut() {
    try {
        await sb()?.auth?.signOut()
    } catch {}
    try {
        localStorage.removeItem(ACTIVE_KEY)
        localStorage.removeItem(ADULT_KEY)
        localStorage.removeItem(GUEST_KEY)
    } catch {}
    setPlayer({ kind: "none" })
}
export const activeChild = () => (player.kind === "child" ? player.child : null)
/** Who is playing, for the admin page's unique players: a child profile's id, or "adult"; nothing for guests. */
export const playerTag = () => (player.kind === "child" ? player.child.id : player.kind === "adult" ? "adult" : undefined)
/** Rewards go to the server for a child profile and for a signed-in grown-up playing as themselves. */
export const earnsOnServer = () => player.kind === "child" || player.kind === "adult"

/** localStorage key for game state: one per child, plain for guests (so guest play works as before). */
export const playerKey = (base: string) => (player.kind === "child" ? `${base}:${player.child.id}` : player.kind === "adult" ? `${base}:adult` : base)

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
    if (!c && player.kind !== "adult") return undefined
    try {
        const r = c ? await api.grant(c.id, reward) : await api.grantAdult(reward)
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

/** Halo Points for finishing a field trip place (the first time; Salt's badge has none). Timbuktu's reward is the same
 *  one that brings its sticker. */
export const PLACE_POINTS: Record<string, { points: number; reward: string }> = {
    timbuktu: { points: 5, reward: "timbuktu_all_books" },
    baa: { points: 1, reward: "baa_done" },
    "bird-island": { points: 1, reward: "bird_island_done" },
    palmas: { points: 1, reward: "palmas_done" },
    "happy-valley": { points: 1, reward: "happy_valley_done" },
}
/** A place finished: its Halo Points go on this device's copy once (the number returned; 0 if already given), and to the
 *  server for a signed-in child or grown-up, whose total then replaces this device's. Call after the place's own save. */
export function awardPlace(place: string): number {
    const pp = PLACE_POINTS[place]
    if (!pp) return 0
    let got = 0
    try {
        const k = playerKey("ss-ft-progress")
        const p = JSON.parse(localStorage.getItem(k) || "{}")
        const paid: string[] = p.paid || []
        if (!paid.includes(pp.reward)) {
            p.paid = [...paid, pp.reward]
            p.halo = Math.min(100, (p.halo || 0) + pp.points)
            got = pp.points
            localStorage.setItem(k, JSON.stringify({ halo: 0, stickers: [], done: {}, ...p }))
            window.dispatchEvent(new Event("ss-progress-loaded"))
        }
    } catch {}
    if (earnsOnServer()) grantReward(pp.reward)
    return got
}

/** A grown-up playing as themselves: rewards earned on this device before they were kept on the server are granted
 *  now (the server's rules still apply, each once), then their server Halo and stickers join this device's copy. */
async function hydrateAdult() {
    const k = "ss-ft-progress:adult"
    try {
        const p = JSON.parse(localStorage.getItem(k) || "{}")
        const st: string[] = p.stickers || []
        const owed = [
            ...((p.done?.chicago?.rounds || []) as number[]).map((r) => `chicago_round_${r + 1}`),
            ...(st.includes("tenny") ? ["chicago_all_rounds"] : []),
            ...(st.includes("feed-the-village") ? ["salt_feed_village"] : []),
            ...(st.includes("all-66-books") ? ["timbuktu_all_books"] : []),
            ...((p.paid || []) as string[]),
        ]
        for (const r of owed) await api.grantAdult(r).catch(() => null)
        const { data, error } = await sb().from("sunday_adult_rewards").select("reward_key,points,sticker_id")
        if (error || !data) return
        const q = JSON.parse(localStorage.getItem(k) || "{}")
        const server = data.map((r: any) => r.sticker_id).filter(Boolean)
        q.stickers = [...new Set([...(q.stickers || []), ...server])]
        q.halo = Math.max(q.halo || 0, Math.min(100, data.reduce((n: number, r: any) => n + (r.points || 0), 0)))
        localStorage.setItem(k, JSON.stringify({ halo: 0, stickers: [], done: {}, ...q }))
        window.dispatchEvent(new Event("ss-progress-loaded"))
    } catch {}
}

/** Load a child's saved Halo, stickers, placements and progress into this device's per-child copy. */
export async function hydrateChild(c: Child) {
    try {
        const [{ rewards, halo, placements }, prog] = await Promise.all([api.rewards(c.id), api.progress(c.id)])
        const ft = prog.find((g) => g.game_key === "field_trip")?.data || {}
        const done = { ...(ft.done || {}) }
        const chi = rewards.find((r: any) => r.reward_key === "chicago_first_complete" || /^chicago_round_\d$/.test(r.reward_key))
        if (chi && !done.chicago) done.chicago = { first: chi.earned_at, rounds: [] }
        // each Chicago round's point is its own reward row: those rounds count as finished on any device
        if (done.chicago) {
            const rs = new Set<number>(done.chicago.rounds || [])
            rewards.forEach((r: any) => {
                const m = /^chicago_round_(\d)$/.exec(r.reward_key)
                if (m) rs.add(Number(m[1]) - 1)
            })
            done.chicago = { ...done.chicago, rounds: [...rs].sort() }
        }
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
type Stage = "loading" | "signedOut" | "unavailable" | "age" | "start" | "notice" | "pending" | "add" | "avatar" | "who" | "parent" | "play"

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
    const [email, setEmail] = useState("")
    // consent needs a sign-in from the last 30 minutes (checked in SQL): "need" offers a new link, "sent" waits for it
    const [link, setLink] = useState<"" | "need" | "sent">("")
    const [consentRow, setConsentRow] = useState<Consent>(null)
    const [offer, setOffer] = useState<Child | null>(null)
    const [me, setMe] = useState<AvatarSel | null>(null) // the grown-up's own puppet
    const [editingMe, setEditingMe] = useState(false)
    const [myName, setMyName] = useState("")

    // opened from "Withdraw my consent" in the confirmation email
    const [bye, setBye] = useState("")
    useEffect(() => {
        const read = () => {
            const t = /^#withdraw=([0-9a-f-]{36})$/i.exec(location.hash)?.[1]
            if (!t) return
            setBye(t)
            try {
                history.replaceState(
                    history.state,
                    "",
                    location.pathname + location.search
                )
            } catch {}
        }
        read()
        window.addEventListener("hashchange", read)
        return () => window.removeEventListener("hashchange", read)
    }, [])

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
        setEmail(data?.user?.email || "")
        const uid = data?.user?.id || ""
        const mine = data?.user?.user_metadata?.sunday_avatar
        setMe(mine ? sanitize(mine, null) : null)
        setMyName(cleanName(data?.user?.user_metadata?.sunday_name))
        let adult = false
        try {
            adult = !!uid && localStorage.getItem(ADULT_KEY) === uid
        } catch {}
        const kids = c?.status === "verified" ? await api.children() : []
        setChildren(kids)
        let last = ""
        try {
            last = localStorage.getItem(ACTIVE_KEY) || ""
        } catch {}
        const k = kids.find((x) => x.id === last)
        if (k && player.kind !== "child") return pickChild(k) // same device, same child: no need to ask again
        if (player.kind === "child") return setStage("play")
        // back from the fresh link they asked for at the consent step
        const year = uid && c?.status !== "verified" && c?.status !== "pending" ? takeResume(uid) : null
        if (year) {
            setBirthYear(year)
            setLink("")
            return setStage("notice")
        }
        if (adult) return playAdult(uid) // a grown-up who plays as themselves
        // their puppet is saved on the account, so a new device (or cleared browser) still knows them
        if (mine && !kids.length) return playAdult(uid)
        if (!c || c.status === "revoked") return setStage("age")
        if (c.status === "pending") return setStage("pending")
        if (!kids.length) return setStage("add")
        setStage("who")
    }

    useEffect(() => {
        if (!signedIn) {
            // guest play is retired: everyone signs in
            try {
                localStorage.removeItem(GUEST_KEY)
            } catch {}
            if (player.kind !== "none") setPlayer({ kind: "none" })
            setLink("")
            setStage("signedOut")
            return
        }
        refresh()
    }, [signedIn])
    useEffect(() => setErr(""), [stage])
    // the page hides its scene while a family window is up, so the sky video sits behind it
    useEffect(() => onOpen?.(stage !== "play" || !!offer || !!bye), [stage, offer, bye])
    // "Grown-up sign in" from the guest chip
    useEffect(() => {
        if (!signedIn && p.kind === "none" && stage === "play") setStage("signedOut")
    }, [p.kind])
    // the profile chip asks to choose again
    useEffect(() => {
        if (mustChoose && signedIn) setStage(consentRow?.status === "verified" ? (children.length ? "who" : "add") : consentRow?.status === "pending" ? "pending" : "age")
    }, [mustChoose])

    const guestReward = () => {
        try {
            const g = JSON.parse(localStorage.getItem("ss-ft-progress") || "{}")
            return !!g?.done?.chicago && !g.transferred
        } catch {
            return false
        }
    }
    const playAdult = async (uid = userId) => {
        try {
            if (uid) localStorage.setItem(ADULT_KEY, uid)
            localStorage.removeItem(ACTIVE_KEY)
        } catch {}
        const { avatar: a, name } = await adultMeta()
        setMe(a)
        setMyName(name)
        if (!a) {
            // everyone makes their puppet (and gives their name) before the landing page
            setEditingMe(true)
            return setStage("avatar")
        }
        setPlayer({ kind: "adult", avatar: a, name })
        setStage("play")
        hydrateAdult()
    }
    const pickChild = (c: Child) => {
        try {
            localStorage.removeItem(ADULT_KEY)
        } catch {}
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
            setLink("")
            try {
                localStorage.removeItem(RESUME_KEY)
            } catch {}
            if (r === "pending") setStage("pending")
            else setStage("add")
        } catch (e: any) {
            if (!/sign in again/i.test(e.message)) setErr(e.message || "Something went wrong.")
            else if (link === "sent") setErr("We’re still waiting for you to open the new link in this browser.")
            else setLink("need")
        }
        setBusy(false)
    }
    const emailLink = async () => {
        setBusy(true)
        setErr("")
        try {
            await sendSignInLink(email)
            try {
                localStorage.setItem(RESUME_KEY, JSON.stringify({ uid: userId, year: birthYear, at: Date.now() }))
            } catch {}
            setLink("sent")
        } catch (e: any) {
            setErr(e.message || "We couldn’t send the link. Please try again in a moment.")
        }
        setBusy(false)
    }

    const saveAvatar = async (a: AvatarSel, name?: string) => {
        setBusy(true)
        setErr("")
        try {
            if (editingMe) {
                const n = cleanName(name)
                const { error } = await sb().auth.updateUser({ data: { sunday_avatar: a, sunday_name: n } })
                if (error) throw error
                setMe(a)
                setMyName(n)
                setEditingMe(false)
                setPlayer({ kind: "adult", avatar: a, name: n })
                setStage("play")
            } else if (editing) {
                // the builder's heading is the child's name, so a new one is saved with the puppet
                const nick = name?.trim() && name.trim() !== editing.nickname ? name.trim() : null
                await api.updateChild(editing.id, nick ? { avatar: a, nickname: nick } : { avatar: a })
                const upd = { ...editing, avatar: a, ...(nick ? { nickname: nick } : {}) }
                setChildren((l) => l.map((x) => (x.id === editing.id ? upd : x)))
                if (player.kind === "child" && player.child.id === editing.id) setPlayer({ kind: "child", child: upd })
                setEditing(null)
                setStage(player.kind === "child" ? "play" : "parent")
            } else if (draft) {
                const c = await api.addChild(name?.trim() || draft.nickname, draft.age, a, userId)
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
            } else if (player.kind === "adult") {
                setEditingMe(true)
                setStage("avatar")
            }
        }
        window.addEventListener("ss-edit-avatar", f)
        return () => window.removeEventListener("ss-edit-avatar", f)
    }, [])

    if (bye)
        return (
            <Withdraw
                base={base}
                token={bye}
                onDone={(gone) => {
                    setBye("")
                    if (!gone || !signedIn) return
                    setPlayer({ kind: "none" })
                    refresh()
                }}
            />
        )
    if (stage === "play" || stage === "loading") return null
    if (stage === "signedOut")
        return (
            <>
                {onSignInScreen}
                <style>{CSS}</style>
            </>
        )
    if (stage === "avatar")
        return (
            <AvatarBuilder
                base={base}
                initial={editingMe ? me || NEW_AVATAR : editing ? editing.avatar : NEW_AVATAR}
                name={editingMe ? myName || undefined : editing?.nickname || draft?.nickname}
                saving={busy}
                onSave={saveAvatar}
                onCancel={
                    editingMe
                        ? player.kind === "adult" // editing from My Profile: back to the page; first time: back to the choice
                            ? () => (setEditingMe(false), setStage("play"))
                            : () => (setEditingMe(false), setStage(children.length ? "who" : "start"))
                        : () => (editing ? (setEditing(null), setStage(player.kind === "child" ? "play" : "parent")) : setStage("add"))
                }
            />
        )

    const years = Array.from({ length: 90 }, (_, i) => new Date().getFullYear() - i)
    return (
        <div className="fm-scrim" role="dialog" aria-modal="true" style={{ ["--cloud" as any]: cssUrl(`${base}ui/simple-cloud-tall.webp`) }}>
            <style>{CSS}</style>
            <div className={`fm-card ${stage === "who" ? "fm-wide" : ""}`}>
                {stage === "unavailable" && (
                    <>
                        <h2>Profiles are coming soon</h2>
                        <p>Child profiles aren’t switched on yet. You can still play — progress is kept on this device.</p>
                        <button type="button" className="fm-btn ss-tile ss-yellow" onClick={() => playAdult()}>
                            <Roll>Play</Roll>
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
                        <button type="button" className="fm-btn ss-tile ss-yellow" disabled={!birthYear} onClick={() => (new Date().getFullYear() - Number(birthYear) >= 18 ? setStage("start") : setErr("Please ask a parent or guardian to set up your profile."))}>
                            <Roll>Continue</Roll>
                        </button>
                        {methods.length === 0 && <p className="fm-note">Profile sign-up isn’t open yet.</p>}
                    </>
                )}
                {stage === "start" && (
                    <>
                        <h2>Who’s playing?</h2>
                        <p>Set up a profile for your child, or jump in and play yourself. You can add a child any time from your profile menu.</p>
                        <button type="button" className="fm-btn ss-tile ss-yellow" onClick={() => setStage("notice")}>
                            <Roll>My child (set up a profile)</Roll>
                        </button>
                        <button type="button" className="fm-btn ss-tile ss-yellow ss-ghost" onClick={() => playAdult()}>
                            <Roll>Just me, I’m a grown-up</Roll>
                        </button>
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
                        {link === "need" && <p role="status">For your child’s safety, we need to check it’s still you. We’ll email a new link to <b className="fm-email">{email}</b> and bring you right back here.</p>}
                        {link === "sent" && (
                            <p role="status">
                                Check your inbox or spam folder at <b className="fm-email">{email}</b>. Open the link on this device to come back and finish.{" "}
                                <button type="button" className="fm-link fm-inline" disabled={busy} onClick={emailLink}>
                                    Send it again
                                </button>
                            </p>
                        )}
                        {link === "need" ? (
                            <button type="button" className="fm-btn ss-tile ss-yellow" disabled={busy || !email} onClick={emailLink}>
                                {busy ? "Sending…" : "Email me a new link"}
                            </button>
                        ) : (
                            <button type="button" className="fm-btn ss-tile ss-yellow" disabled={busy || methods.length === 0} onClick={consent}>
                                {busy ? "One moment…" : "I’m the parent or guardian, and I agree"}
                            </button>
                        )}
                        {methods.length === 0 && <p className="fm-note">Profile sign-up isn’t open yet.</p>}
                    </>
                )}
                {stage === "pending" && (
                    <>
                        <h2>Almost there</h2>
                        <p>We’re verifying your consent. You’ll be able to add your child’s profile as soon as it’s confirmed.</p>
                        <button type="button" className="fm-btn ss-tile ss-yellow" onClick={() => playAdult()}>
                            <Roll>Play as a grown-up for now</Roll>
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
                        <button type="button" className="fm-btn ss-tile ss-yellow" disabled={!nick.trim()} onClick={() => (setDraft({ nickname: nick, age: age === "" ? null : Number(age) }), setNick(""), setAge(""), setStage("avatar"))}>
                            <Roll>Make my puppet →</Roll>
                        </button>
                        {children.length > 0 ? (
                            <button type="button" className="fm-link" onClick={() => setStage("who")}>
                                Back
                            </button>
                        ) : (
                            <button type="button" className="fm-link" onClick={() => playAdult()}>
                                Skip for now and play as a grown-up
                            </button>
                        )}
                    </>
                )}
                {stage === "who" && (
                    <>
                        <h2 className="fm-center">Who’s playing?</h2>
                        <div className="fm-kids">
                            {children.map((c) => (
                                <button key={c.id} type="button" className={`fm-kid ${p.kind === "child" && p.child.id === c.id ? "fm-on" : ""}`} onClick={() => pickChild(c)}>
                                    <span className="fm-portrait">
                                        <Puppet base={base} m={m} a={c.avatar} view="head" />
                                    </span>
                                    <b>{c.nickname}</b>
                                </button>
                            ))}
                            <button type="button" className="fm-kid" onClick={() => playAdult()}>
                                {me ? (
                                    <span className="fm-portrait">
                                        <Puppet base={base} m={m} a={me} view="head" />
                                    </span>
                                ) : (
                                    <span className="fm-portrait fm-plus fm-me" aria-hidden="true">
                                        ☺
                                    </span>
                                )}
                                <b>{myName || "Grown-up"}</b>
                            </button>
                            {/* "+": a grown-up check, then the Parent area (add a child; rename, delete, consent live there too) */}
                            <button type="button" className="fm-kid fm-add" aria-label="Add a player (grown-ups)" onClick={() => setGate({ a: 6 + Math.floor(Math.random() * 4), b: 6 + Math.floor(Math.random() * 4), ans: "" })}>
                                <span className="fm-portrait fm-plus" aria-hidden="true">
                                    +
                                </span>
                                <b>&nbsp;</b>
                            </button>
                        </div>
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
                            <button type="button" className="fm-btn ss-tile ss-yellow" onClick={() => setStage("add")}>
                                <Roll>+ Add a child</Roll>
                            </button>
                            <button type="button" className="fm-btn ss-tile ss-yellow ss-ghost" onClick={() => setStage("who")}>
                                <Roll>Done</Roll>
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
                            <button type="button" className="fm-link" onClick={async () => (await signOut(), setStage("signedOut"))}>
                                Sign out
                            </button>
                        </div>
                    </>
                )}
                {err && <p className="fm-err" role="alert">{err}</p>}
                {/* a way out of every step: the wrong email, a mistyped birth year, or just not now */}
                {stage !== "parent" && (
                    <button type="button" className="fm-link fm-out" onClick={async () => (await signOut(), setStage("signedOut"))}>
                        Not you? Sign out
                    </button>
                )}
            </div>

            {offer && (
                <div className="fm-gate" role="dialog" aria-label="Guest rewards">
                    <div className="fm-card fm-gate-card">
                        <h3>Stickers from guest play</h3>
                        <p>Someone finished Chicago as a guest on this device. Who was it? We’ll add the 5 Halo Points and the Tenny sticker to their profile (only once).</p>
                        <div className="fm-row">
                            {children.map((c) => (
                                <button key={c.id} type="button" className="fm-btn ss-tile ss-yellow" onClick={() => transferGuest(c)}>
                                    <Roll>{c.nickname}</Roll>
                                </button>
                            ))}
                            <button type="button" className="fm-btn ss-tile ss-yellow ss-ghost" onClick={() => transferGuest(null)}>
                                <Roll>None of them</Roll>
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
                            <button type="button" className="fm-btn ss-tile ss-yellow" onClick={() => (Number(gate.ans) === gate.a * gate.b ? (setGate(null), setStage("parent")) : setGate({ ...gate, ans: "" }))}>
                                <Roll>Continue</Roll>
                            </button>
                            <button type="button" className="fm-btn ss-tile ss-yellow ss-ghost" onClick={() => setGate(null)}>
                                <Roll>Cancel</Roll>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
// The link in the confirmation email. Nothing changes until the parent presses the button, so a mail scanner that
// opens links can't withdraw anything. The server checks the link (sunday_withdraw_consent).
function Withdraw({
    base,
    token,
    onDone,
}: {
    base: string
    token: string
    onDone: (gone: boolean) => void
}) {
    const [is, setIs] = useState("ask")
    const go = async () => {
        setIs("busy")
        try {
            const { data, error } = await sb().rpc("sunday_withdraw_consent", {
                p_token: token,
            })
            setIs(error ? "error" : data)
        } catch {
            setIs("error")
        }
    }
    const gone = is === "withdrawn" || is === "already"
    return (
        <div
            className="fm-scrim"
            role="dialog"
            aria-modal="true"
            aria-label="Withdraw consent"
            style={{
                ["--cloud" as any]: cssUrl(`${base}ui/simple-cloud-tall.webp`),
            }}
        >
            <style>{CSS}</style>
            <div className="fm-card" aria-live="polite">
                {gone ? (
                    <>
                        <h2>
                            {is === "already"
                                ? "Consent was already withdrawn"
                                : "Your consent is withdrawn"}
                        </h2>
                        <p>
                            The Sunday School profile can no longer be used. It
                            has not been deleted. To have it deleted, reply to
                            our email.
                        </p>
                        <p>You can give consent again by signing in.</p>
                    </>
                ) : is === "unknown" ? (
                    <>
                        <h2>This link no longer works</h2>
                        <p>
                            If you gave consent more than once, use the link in
                            our newest email. You can also sign in and withdraw
                            consent in the Parent area, or reply to our email.
                        </p>
                    </>
                ) : (
                    <>
                        <h2>Withdraw your consent?</h2>
                        <p>
                            The Sunday School profile can’t be used after this.
                            It won’t be deleted.
                        </p>
                        <p>
                            To delete it, choose “Keep my consent”, sign in, and
                            delete it in the Parent area first. Or reply to our
                            email.
                        </p>
                        {is === "error" && (
                            <p className="fm-err" role="alert">
                                That didn’t work, and nothing was changed.
                                Please try again, or reply to our email.
                            </p>
                        )}
                        <button
                            type="button"
                            className="fm-btn ss-tile ss-yellow"
                            disabled={is === "busy"}
                            onClick={go}
                        >
                            {is === "busy" ? "One moment…" : "Withdraw consent"}
                        </button>
                    </>
                )}
                <button
                    type="button"
                    className="fm-btn ss-tile ss-yellow ss-ghost"
                    disabled={is === "busy"}
                    onClick={() => onDone(gone)}
                >
                    {gone || is === "unknown" ? "Done" : "Keep my consent"}
                </button>
            </div>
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
export function ProfileChip({ base, onOpenProfile, onSwitch }: { base: string; onOpenProfile: () => void; onSwitch: () => void; onSignIn?: () => void }) {
    const m = useAvatarManifest(base)
    const p = usePlayer()
    const [open, setOpen] = useState(false)
    if (p.kind !== "child" && p.kind !== "adult") return null
    const name = playerName(p)
    const a = playerAvatar(p)
    return (
        <div className="fm-chip-wrap">
            <style>{CSS}</style>
            <button type="button" className="fm-chip fm-chip-pic" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${name}'s profile`} title={name}>
                <span className="fm-portrait">{a ? <Puppet base={base} m={m} a={a} view="head" /> : <span className="fm-me-ico">☺</span>}</span>
            </button>
            {open && (
                <div className="fm-menu">
                    <button type="button" onClick={() => (setOpen(false), onOpenProfile())}>
                        My Profile
                    </button>
                    <button type="button" onClick={() => (setOpen(false), onSwitch())}>
                        Switch player
                    </button>
                    <button type="button" onClick={() => (setOpen(false), signOut())}>
                        Sign out
                    </button>
                </div>
            )}
        </div>
    )
}

// Rolling button label, as on tymple.com/profile: the words roll up and a glow rises on hover.
export function Roll({ children }: { children: React.ReactNode }) {
    return (
        <span className="ss-roll">
            <span className="ss-roll-track">
                <span>{children}</span>
                <span aria-hidden="true">{children}</span>
            </span>
        </span>
    )
}

// Shared by the Sunday sign-in cloud and the family cards. .ss-tile is the profile page's button hover
// (glow rises from the bottom, label rolls with a blur, press shrinks); .ss-yellow is the sunny pill.
export const CLOUD_CSS = `
.ss-tile{position:relative;overflow:hidden;isolation:isolate;--tp-glow:rgba(255,255,255,.75);transition:transform .25s cubic-bezier(.2,.8,.2,1),filter .2s ease,box-shadow .25s ease;-webkit-tap-highlight-color:transparent}
.ss-tile::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(to bottom,transparent 0%,var(--tp-glow) 100%);opacity:0;transform:translateY(45%);transition:opacity .6s cubic-bezier(.22,1,.36,1),transform .7s cubic-bezier(.22,1,.36,1)}
.ss-tile:hover:not(:disabled){filter:brightness(1.05)}
.ss-tile:hover:not(:disabled)::before,.ss-tile:active:not(:disabled)::before{opacity:1;transform:none}
.ss-tile:active:not(:disabled){transform:scale(.97)}
.ss-roll{display:inline-block;height:1.3em;line-height:1.3em;overflow:hidden;vertical-align:middle}
.ss-roll-track{display:flex;flex-direction:column;transition:transform .6s cubic-bezier(.22,1,.36,1)}
.ss-roll-track>span{display:block;height:1.3em;white-space:nowrap}
.ss-tile:hover:not(:disabled) .ss-roll-track{transform:translateY(-50%)}
.ss-tile:hover:not(:disabled) .ss-roll{animation:ssRollBlur .6s ease-out}
@keyframes ssRollBlur{0%{filter:blur(0)}35%{filter:blur(1.6px)}100%{filter:blur(0)}}
.ss-yellow{min-height:52px;padding:0 30px;border:0;border-radius:999px;background:linear-gradient(180deg,#FFE866 0%,#FFD526 52%,#F6B400 100%);color:#1E1B16;font:700 18px/1 Poppins,Nunito,system-ui,sans-serif;cursor:pointer;box-shadow:inset 0 2px 0 rgba(255,255,255,.7),inset 0 -3px 0 rgba(196,120,0,.35),0 6px 14px rgba(150,95,0,.3)}
.ss-yellow:disabled{opacity:.55;cursor:default}
.ss-yellow:focus-visible{outline:3px solid #1a4d82;outline-offset:3px}
.ss-yellow.ss-ghost{background:#fff;box-shadow:inset 0 -3px 0 rgba(0,0,0,.07),0 4px 10px rgba(0,30,70,.16);--tp-glow:rgba(255,213,38,.6)}
@media (prefers-reduced-motion:reduce){.ss-tile::before,.ss-roll-track{transition:none!important}.ss-roll{animation:none!important}}
`

const CSS = `${CLOUD_CSS}
.fm-scrim *,.fm-chip-wrap *{box-sizing:border-box}
.fm-scrim{position:fixed;inset:0;z-index:2147483050;display:grid;place-items:center;padding:28px 18px;background:rgba(13,30,60,.08);overflow:auto;overflow-x:hidden;font-family:Poppins,Nunito,system-ui,sans-serif}
.fm-card{position:relative;isolation:isolate;width:min(380px,calc(100% - 120px));margin:clamp(110px,16vh,170px) 0 clamp(70px,10vh,120px);padding:6px 4px;display:flex;flex-direction:column;gap:12px;color:#242222}
.fm-card::before{content:"";position:absolute;inset:calc(-12% - 36px) calc(-14% - 58px) calc(-10% - 32px);z-index:-2;pointer-events:none;background:var(--cloud) center/100% 100% no-repeat;filter:drop-shadow(0 16px 22px rgba(0,40,90,.28))}
.fm-card::after{content:"";position:absolute;inset:-4% -2%;z-index:-1;pointer-events:none;border-radius:50%;background:radial-gradient(closest-side,rgba(251,248,242,.85),rgba(251,248,242,0))}
@media (max-width:520px){.fm-card{width:calc(100% - 64px)}.fm-card::before{inset:calc(-26% - 50px) calc(-8% - 26px) calc(-16% - 30px)}}
.fm-card h2{margin:0;font:800 25px/1.15 Poppins,Nunito,sans-serif;color:#1a4d82}
.fm-card p{margin:0;font:500 15.5px/1.5 Poppins,Nunito,sans-serif}
.fm-note{font-size:13.5px!important;color:#5c6670}
.fm-email{overflow-wrap:anywhere}
.fm-err{color:#b3261e!important;font-size:14.5px!important}
.fm-input{width:100%;min-height:46px;border:0;border-bottom:1.5px solid #242222;border-radius:0;background:transparent;padding:0 2px;font:500 17px Poppins,Nunito,sans-serif;color:#242222;outline:none;transition:border-color .2s}
.fm-input::placeholder{color:#6b6b6b;font-style:italic}
.fm-input:focus{border-bottom-color:#F6B400}
.fm-label{display:flex;flex-direction:column;gap:4px;font:700 13.5px Poppins,Nunito,sans-serif;letter-spacing:.06em;text-transform:uppercase}
.fm-opt{font-weight:500;color:#6b7680;text-transform:none;letter-spacing:0}
.fm-btn{align-self:center;min-width:min(240px,100%)}
.fm-link{border:0;background:none;font:600 14.5px Poppins,Nunito,sans-serif;color:#1a4d82;text-decoration:underline;cursor:pointer;padding:8px 4px;min-height:44px}
.fm-inline{min-height:0;padding:0;font-size:inherit}
.fm-danger{color:#b3261e}
.fm-row{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.fm-row .fm-btn{min-width:0}
.fm-small{justify-content:space-between}
.fm-notice{max-height:240px;overflow:auto;background:#fff;border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.fm-notice p{font-size:15px!important;font-weight:600!important}
.fm-kids{display:flex;flex-wrap:nowrap;justify-content:center;gap:clamp(6px,1.6vw,12px);max-width:100%;overflow-x:auto;padding:4px 2px 8px;scrollbar-width:none}
.fm-kids > .fm-kid{flex:0 1 118px;min-width:84px}
.fm-kids .fm-portrait{width:100%;max-width:96px}
.fm-card.fm-wide{width:min(620px,calc(100% - 40px))}
.fm-center{text-align:center}
.fm-add{background:rgba(255,255,255,.6)}
.fm-plus{display:grid!important;place-items:center;aspect-ratio:1;background:#fff!important;border:3px dashed #9fc4e4;font:300 54px/1 Poppins,Nunito,sans-serif;color:#1a4d82}
.fm-kid{display:flex;flex-direction:column;align-items:center;gap:6px;border:3px solid transparent;border-radius:22px;background:#fff;padding:10px 6px 12px;cursor:pointer;font:700 16px Poppins,Nunito,sans-serif;color:#242222;box-shadow:0 4px 12px rgba(0,30,70,.12)}
.fm-kid:hover,.fm-kid.fm-on{border-color:#FFE600}
.fm-portrait{display:block;width:96px;border-radius:50%;overflow:hidden;background:radial-gradient(circle at 50% 40%,#fff,#d9ecf9)}
.fm-sm{width:52px;flex:none}
.fm-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.fm-li{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#fff;border-radius:16px;padding:8px 10px}
.fm-name{flex:1;min-width:120px;min-height:44px}
.fm-gate{position:fixed;inset:0;display:grid;place-items:center;background:rgba(13,30,60,.4);padding:18px}
.fm-gate-card{width:min(340px,100%)}
.fm-gate-card h3{margin:0;font:800 21px Poppins,Nunito,sans-serif;color:#1a4d82}
.fm-chip-wrap{position:fixed;left:max(14px,env(safe-area-inset-left));top:max(14px,env(safe-area-inset-top));z-index:2147482900;font-family:Nunito,system-ui,sans-serif}
/* zoomed in on the TV (its own Back / Close button sits in this corner): no profile chip */
body:has(.gs-zoomed) .fm-chip-wrap{display:none}
.fm-chip{display:flex;align-items:center;gap:8px;border:3px solid #fff;border-radius:999px;background:#FAF5ED;padding:3px 14px 3px 3px;cursor:pointer;font:700 14.5px Poppins,Nunito,sans-serif;color:#242222;box-shadow:0 5px 12px rgba(0,30,70,.25)}
.fm-chip-pic{padding:0;width:62px;height:62px;border-radius:50%;background:#fff;justify-content:center;overflow:hidden}
.fm-chip-pic .fm-portrait{width:100%;height:100%;background:#fff}
.fm-chip-pic:active{transform:scale(.96)}
.fm-menu{margin-top:8px;background:#fff;border-radius:16px;box-shadow:0 10px 24px rgba(0,30,70,.25);display:flex;flex-direction:column;overflow:hidden}
.fm-menu button{border:0;background:none;text-align:left;padding:12px 16px;font:800 15px Nunito,sans-serif;cursor:pointer;min-height:44px}
.fm-menu button:hover{background:#f3efe6}
.fm-out{display:block;margin:14px auto 0;font-size:13px;opacity:.8}
.fm-me{font-size:40px;line-height:1}
.fm-me-ico{display:grid;place-items:center;width:100%;height:100%;font-size:34px;color:#242222;background:#fff}
`

// ---------------------------------------------------------------- the bus: a tire screech when it stops, an engine zoom when it takes off
// (field-trip/sfx/bus-brake.m4a, bus-go.m4a). Web Audio, woken by the first tap, so they can start from timers on iPhones too.
let busCtx: AudioContext | null = null
const busBufs: Record<string, Promise<AudioBuffer | null>> = {}
function busAudio() {
    if (!busCtx && typeof window !== "undefined") {
        const C = window.AudioContext || (window as any).webkitAudioContext
        if (C) busCtx = new C()
    }
    return busCtx
}
if (typeof window !== "undefined") {
    const wake = () => {
        const c = busAudio()
        if (c && c.state !== "running") c.resume().catch(() => {})
    }
    window.addEventListener("pointerdown", wake, { capture: true, passive: true })
    window.addEventListener("keydown", wake, { capture: true })
}
function busLoad(url: string) {
    return (busBufs[url] ||= cdnFetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((b) => new Promise<AudioBuffer>((res, rej) => busAudio()!.decodeAudioData(b, res, rej)))
        .catch(() => (delete busBufs[url], null)))
}
/** The bus pulls away ("go") or stops ("brake"), after `delay` ms. Returns a cancel (a sound already playing fades out). */
export function busSfx(base: string, kind: "go" | "brake", opts: { sound?: boolean; delay?: number; vol?: number } = {}) {
    const c = opts.sound === false ? null : busAudio()
    if (!c) return () => {}
    let live = true
    const buf = busLoad(`${base}sfx/bus-${kind}.m4a`)
    const t = setTimeout(async () => {
        const b = await buf
        if (c.state !== "running") await c.resume().catch(() => {})
        if (!live || !b || c.state !== "running") return
        const s = c.createBufferSource()
        const g = c.createGain()
        s.buffer = b
        g.gain.value = opts.vol ?? 0.8
        s.connect(g).connect(c.destination)
        s.start()
        playing = { s, g }
    }, opts.delay || 0)
    let playing: { s: AudioBufferSourceNode; g: GainNode } | null = null
    // cancel: not started yet → never plays; playing → fades out quickly
    return () => {
        live = false
        clearTimeout(t)
        if (!playing) return
        const now = c.currentTime
        playing.g.gain.setValueAtTime(playing.g.gain.value, now)
        playing.g.gain.linearRampToValueAtTime(0, now + 0.25)
        try {
            playing.s.stop(now + 0.3)
        } catch {}
        playing = null
    }
}

// ---------------------------------------------------------------- Big Mama's voice-over (field-trip/vo/big-mama/<key>.m4a)
// One line at a time on one shared <audio>. It is unlocked on the first tap anywhere, so Safari lets later lines start
// from timers (arrivals, completions). Reactions ("There you go!") only speak into a quiet moment, and not too often.
let mamaEl: HTMLAudioElement | null = null
let mamaTok = 0
let mamaLive = false
let mamaLastReaction = 0
let mamaMuted = false
let mamaCut: (() => void) | null = null // settles the line in progress when she's cut off
const mamaLastPick: Record<string, number> = {}
const MAMA_POOLS = { yay: 7, try: 5, win: 4 } as const
function mamaAudio() {
    if (!mamaEl) {
        mamaEl = new Audio() // cdnPlay() steps through the CDN fallbacks for her lines
        mamaEl.preload = "auto"
    }
    return mamaEl
}
if (typeof window !== "undefined") {
    let unlocked = false
    const unlock = () => {
        if (unlocked) return
        unlocked = true
        const a = mamaAudio()
        if (mamaLive) return
        // a few milliseconds of silence, played inside the tap
        const n = 441
        const b = new DataView(new ArrayBuffer(44 + n * 2))
        const s = (o: number, t: string) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)))
        s(0, "RIFF"), b.setUint32(4, 36 + n * 2, true), s(8, "WAVEfmt "), b.setUint32(16, 16, true), b.setUint16(20, 1, true), b.setUint16(22, 1, true)
        b.setUint32(24, 44100, true), b.setUint32(28, 88200, true), b.setUint16(32, 2, true), b.setUint16(34, 16, true), s(36, "data"), b.setUint32(40, n * 2, true)
        a.src = URL.createObjectURL(new Blob([b.buffer], { type: "audio/wav" }))
        a.play().catch(() => (unlocked = false))
    }
    window.addEventListener("pointerdown", unlock, true)
    window.addEventListener("keydown", unlock, true)
}
/** The game's sound button: muting cuts her off mid-line and keeps her quiet until it's turned back on
 *  (games hold their own copy of the setting in timers, so this is the switch that always wins). */
export function mamaMute(muted: boolean) {
    mamaMuted = muted
    if (muted) mamaStop()
}
/** Is Big Mama talking right now? */
export const mamaTalking = () => mamaLive
export function mamaStop() {
    mamaTok++
    mamaLive = false
    const cut = mamaCut
    mamaCut = null
    cut?.()
    if (mamaEl) {
        mamaEl.onended = mamaEl.onerror = mamaEl.onpause = null
        mamaEl.pause()
    }
}
/** Say a line; resolves true when it finishes, false if it was cut off, muted or failed. */
export function mamaSay(base: string, key: string, opts: { sound?: boolean; ifQuiet?: boolean } = {}): Promise<boolean> {
    if (opts.sound === false || mamaMuted || typeof window === "undefined") return Promise.resolve(false)
    if (opts.ifQuiet && mamaLive) return Promise.resolve(false)
    mamaStop()
    const t = mamaTok
    const a = mamaAudio()
    mamaLive = true
    return new Promise((res) => {
        mamaCut = () => res(false)
        const end = (ok: boolean) => {
            if (t !== mamaTok) return res(false)
            mamaLive = false
            mamaCut = null
            a.onended = a.onerror = a.onpause = null
            res(ok)
        }
        a.onended = () => end(true)
        a.onerror = null
        // a refused CDN file is tried again, then fetched from GitHub, before the line counts as failed
        cdnPlay(a, `${base}vo/big-mama/${key}.m4a`).then((ok) => {
            if (t !== mamaTok) return
            if (!ok) return end(false)
            a.onerror = () => end(false)
            // a phone may pause her when a video with sound starts (iOS plays one at a time): then she is done, so
            // nothing waiting on the line is stranded (a pause at the very end is followed by `ended`)
            a.onpause = () => setTimeout(() => !a.ended && end(false), 250)
        })
    })
}
/** A short reaction from a pool (never the same one twice running); skipped while she's talking or if one played lately. */
export function mamaReact(base: string, pool: keyof typeof MAMA_POOLS, opts: { sound?: boolean; gapMs?: number } = {}) {
    const now = Date.now()
    if (opts.sound === false || mamaMuted || mamaLive || now - mamaLastReaction < (opts.gapMs ?? 7000)) return Promise.resolve(false)
    mamaLastReaction = now
    const n = MAMA_POOLS[pool]
    let i = 1 + Math.floor(Math.random() * n)
    if (i === mamaLastPick[pool]) i = (i % n) + 1
    mamaLastPick[pool] = i
    return mamaSay(base, `${pool}-${i}`, { sound: opts.sound })
}
