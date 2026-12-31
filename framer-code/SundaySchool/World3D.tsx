// The 3D Field Trip world, shown inside the Sunday School page.
// The world itself is its own web page (web/ in the 3D project) in a full-screen frame. This side keeps everything that
// belongs to the family: sign-in, the child's face on the profile button, the sticker board, Halo Points and the admin
// page's counts. The world only says "this was finished"; the points are given here, by the same code as the painted world.
// If a device can't show it (no 3D, or it never finishes loading), onFail opens the painted world instead.
import * as React from "react"
import { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { FieldTripIntro, FIELD_TRIP_CSS, type GameAssets } from "./FieldTrip.tsx"
import HaloBoard from "./HaloBoard.tsx"
import { awardPlace, earnsOnServer, grantReward, playerAvatar, playerKey, syncFieldTrip, syncProgress, usePlayer, mamaMute, mamaSay } from "./Family.tsx"
import { Puppet, useAvatarManifest } from "./Avatar.tsx"

const PROGRESS = "ss-ft-progress"
const ROUND = "ss-tc-round"
const SETTINGS = "ss-ft-settings"
const PLACES = ["baa", "salt", "timbuktu", "bird-island", "palmas", "happy-valley"]
const STICKER: Record<string, { id: string; reward: string }> = {
    salt: { id: "feed-the-village", reward: "salt_feed_village" },
    timbuktu: { id: "all-66-books", reward: "" }, // comes with Timbuktu's points
}
const LOAD_LIMIT = 45000 // a world that hasn't appeared by now gives way to the painted one

const read = (k: string) => {
    try {
        return JSON.parse(localStorage.getItem(k) || "{}") || {}
    } catch {
        return {}
    }
}
const progress = () => ({ halo: 0, stickers: [] as string[], done: {} as any, places: {} as any, paid: [] as string[], ...read(playerKey(PROGRESS)) })
const keep = (p: any) => {
    try {
        localStorage.setItem(playerKey(PROGRESS), JSON.stringify(p))
    } catch {}
}
const round = () => {
    try {
        return parseInt(localStorage.getItem(playerKey(ROUND)) || "0", 10) || 0
    } catch {
        return 0
    }
}

/** A Hop with Tenny round finished (same rules as ChicagoGame): 1 point per round, the sticker after all four. */
function chicagoDone(r: number) {
    const p = progress()
    const d = p.done.chicago || (p.done.chicago = { first: new Date().toISOString(), rounds: [] })
    d.rounds = d.rounds || []
    const fresh = !d.rounds.includes(r)
    if (fresh) {
        d.rounds.push(r)
        p.halo = Math.min(100, p.halo + 1)
        if (d.rounds.length >= 4 && !p.stickers.includes("tenny")) p.stickers.push("tenny")
        keep(p)
        if (earnsOnServer())
            grantReward(`chicago_round_${r + 1}`).then(() => {
                if (d.rounds.length >= 4) grantReward("chicago_all_rounds")
            })
    }
    syncFieldTrip()
    let next = (r + 1) % 4
    for (let i = 0; i < 4; i++)
        if (!d.rounds.includes((r + 1 + i) % 4)) {
            next = (r + 1 + i) % 4
            break
        }
    try {
        localStorage.setItem(playerKey(ROUND), String(next))
    } catch {}
    syncProgress("chicago", { round: next })
}

/** Another place finished (same rules as Places and Palmas). */
function placeDone(id: string, ms?: number) {
    const p = progress()
    const rec: any = { ...(p.places[id] || {}), done: true, at: new Date().toISOString() }
    if (id === "salt" && typeof ms === "number" && ms > 0) rec.best = rec.best ? Math.min(rec.best, Math.round(ms)) : Math.round(ms)
    p.places = { ...p.places, [id]: rec }
    const st = STICKER[id]
    if (st && !p.stickers.includes(st.id)) p.stickers = [...p.stickers, st.id]
    keep(p)
    if (st?.reward && earnsOnServer()) grantReward(st.reward)
    awardPlace(id)
    syncFieldTrip()
}

type Hud = { on: boolean; x: number; y: number; w: number }
export default function World3D({
    src,
    base,
    open,
    game,
    goTo,
    onExit,
    onFail,
    onTrack,
}: {
    src: string // the world's own web address
    base: string // field-trip/ assets, for the entrance and the sticker board
    open: boolean
    game: GameAssets
    goTo?: "chicago" | null
    onExit: () => void
    onFail: () => void
    onTrack?: (e: string, d?: Record<string, any>) => void
}) {
    const who = usePlayer()
    const avatarM = useAvatarManifest(base)
    const frame = useRef<HTMLIFrameElement | null>(null)
    const ready = useRef(false)
    const [bus, setBus] = useState<{ x: number; y: number; w: number } | null>(null)
    const [intro, setIntro] = useState(true)
    const [up, setUp] = useState(false)
    const [hud, setHud] = useState<Hud>({ on: false, x: 0, y: 0, w: 0 })
    const [board, setBoard] = useState(false)
    const [sound, setSound] = useState(() => read(SETTINGS).sound !== false)
    const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
    const cb = useRef({ onExit, onFail, onTrack })
    cb.current = { onExit, onFail, onTrack }

    const send = useCallback(
        (t: string, d: any = {}) => {
            frame.current?.contentWindow?.postMessage({ ss3d: 1, t, ...d }, new URL(src, location.href).origin)
        },
        [src]
    )
    const sendPlayer = useCallback(() => send("player", { progress: progress(), round: round(), sound: read(SETTINGS).sound !== false }), [send])

    useEffect(() => {
        if (!open) return
        ready.current = false
        setIntro(true)
        setUp(false)
        setBoard(false)
        setHud((h) => ({ ...h, on: false }))
        const html = document.documentElement
        const was = html.style.overflow
        html.style.overflow = "hidden"
        const from = new URL(src, location.href).origin
        const late = setTimeout(() => {
            if (ready.current) return
            cb.current.onTrack?.("world3d_fail", { why: "slow" })
            cb.current.onFail()
        }, LOAD_LIMIT)
        const hear = (e: MessageEvent) => {
            const d = e.data
            if (e.source !== frame.current?.contentWindow || e.origin !== from || !d || d.ss3d !== 1) return
            if (d.t === "ready") {
                setBus(d.bus && d.bus.w > 0 ? d.bus : null)
                sendPlayer()
                ready.current = true
                cb.current.onTrack?.("world3d_ready")
            } else if (d.t === "fail") {
                cb.current.onTrack?.("world3d_fail", { why: String(d.why).slice(0, 80) })
                cb.current.onFail()
            } else if (d.t === "home") {
                mamaSay(base, "bye", { sound: read(SETTINGS).sound !== false })
                cb.current.onExit()
            } else if (d.t === "profile") setBoard(true)
            else if (d.t === "hud" && d.me) setHud({ on: !!d.me.on, x: +d.me.x || 0, y: +d.me.y || 0, w: +d.me.w || 0 })
            else if (d.t === "sound") {
                try {
                    localStorage.setItem(SETTINGS, JSON.stringify({ ...read(SETTINGS), sound: !!d.on }))
                } catch {}
                setSound(!!d.on)
            } else if (d.t === "track" && typeof d.e === "string") cb.current.onTrack?.(d.e, d.d || {})
            else if (d.t === "alive") window.dispatchEvent(new Event("scroll")) // someone is playing: the visit clock keeps counting
            else if (d.t === "chicago" && Number.isInteger(d.round) && d.round >= 0 && d.round < 4) {
                chicagoDone(d.round)
                sendPlayer()
            } else if (d.t === "place" && PLACES.includes(d.id)) {
                placeDone(d.id, d.ms)
                sendPlayer()
            }
        }
        window.addEventListener("message", hear)
        return () => {
            clearTimeout(late)
            window.removeEventListener("message", hear)
            html.style.overflow = was
        }
    }, [open, src, base, sendPlayer])

    // the server's totals arrived, or someone else is playing now
    useEffect(() => {
        if (!open) return
        window.addEventListener("ss-progress-loaded", sendPlayer)
        if (ready.current) sendPlayer()
        return () => window.removeEventListener("ss-progress-loaded", sendPlayer)
    }, [open, who, sendPlayer])

    useEffect(() => {
        mamaMute(!sound)
        return () => mamaMute(false)
    }, [sound])

    if (!open || typeof document === "undefined") return null
    const me = playerAvatar(who)
    const target = bus || { x: window.innerWidth / 2, y: window.innerHeight / 2, w: 150 }
    return createPortal(
        <div className={`ft-root ${calm ? "ft-calm" : ""}`} role="application" aria-label="Sunday School Field Trip">
            <style>{FIELD_TRIP_CSS}</style>
            {/* the frame waits in place behind the entrance's sky (browsers freeze a frame that is off the screen), then rises */}
            <style>{`.w3-frame{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#7cc4ee}
@keyframes w3-rise{from{transform:translateY(100%)}to{transform:none}}.w3-up{animation:w3-rise 1.9s cubic-bezier(.22,.8,.3,1) both}
.ft-calm .w3-up{animation:none}.w3-me{position:absolute!important;z-index:5}`}</style>
            <iframe
                ref={frame}
                className={`w3-frame ${up ? "w3-up" : ""}`}
                src={`${src}${src.includes("?") ? "&" : "?"}embed=1`}
                title="Sunday School Field Trip world"
                allow="autoplay; fullscreen"
            />
            {me && hud.on && !intro && !board && (
                <button type="button" className="ft-round ft-halo ft-me w3-me" style={{ left: hud.x, top: hud.y, width: hud.w, height: hud.w, margin: 0 }} aria-label="My profile, stickers and Halo Score" title="My profile" onClick={() => setBoard(true)}>
                    <Puppet base={base} m={avatarM} a={me} view="head" />
                </button>
            )}
            {intro && (
                <FieldTripIntro
                    base={base}
                    calm={calm}
                    ready={() => ready.current}
                    skipped={() => false}
                    target={target}
                    onReveal={() => setUp(true)}
                    kid={me ? <Puppet base={base} m={avatarM} a={me} /> : undefined}
                    say={() => mamaSay(base, "trip-loading", { sound })}
                    sound={sound}
                    onDone={() => {
                        setIntro(false)
                        sendPlayer()
                        send("start")
                        if (goTo) send("go", { id: goTo })
                        frame.current?.focus()
                    }}
                />
            )}
            {board && (
                <HaloBoard
                    base={base}
                    stickers={game.stickers}
                    onClose={() => {
                        setBoard(false)
                        sendPlayer()
                        frame.current?.focus()
                    }}
                    hopSrc={game.hopPin}
                    onHop={() => {
                        setBoard(false)
                        sendPlayer()
                        send("go", { id: "chicago" })
                    }}
                />
            )}
        </div>,
        document.body
    )
}
