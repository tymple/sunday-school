// Sunday School landing page (tymple.com/sunday)
// Login gate (same magic link as tymple.com), logo with bouncing "school" letter cards,
// this week's video, "Hop to It, Tenny!" hopscotch game and the lesson notebook.
// Assets: github.com/tymple/sunday-school (served by jsDelivr, pinned to a commit).
import * as React from "react"
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react"
import { createPortal } from "react-dom"
import { RenderTarget } from "framer"
// tymple's shared Supabase client (the same one tymple.com's login uses; it also sets window.supabase)
import { supabase } from "https://framer.com/m/Supabase-XF1OWS.js@ePBT320b7KH1hadzQzwP"
import StickerPeel from "./StickerPeel.tsx"
import PaperCrumple from "./PaperCrumple.tsx"
import GenesisScene from "./GenesisScene.tsx"
import FieldTrip from "./FieldTrip.tsx"
import World3D from "./World3D.tsx"
import { fireTympleConfetti } from "./ChicagoGame.tsx"
import FamilyGate, { ProfileChip, usePlayer, playerAvatar, playerName, playerTag, Roll, CLOUD_CSS, sendSignInLink } from "./Family.tsx"
import { WavingPuppet, useAvatarManifest, cdnFetch, cssUrl, rescueMedia, useCdn } from "./Avatar.tsx"
import HaloBoard from "./HaloBoard.tsx"

// ---------------------------------------------------------------- settings
// moved from 7ec5e28 to pick up the ICB verse voice-overs (da2be09); everything else there is unchanged
const CDN = "https://cdn.jsdelivr.net/gh/tymple/sunday-school@ec98671"
const WEEK = `${CDN}/ten-commandments`
const GAME = `${WEEK}/game`
const ASPHALT = "https://cdn.jsdelivr.net/gh/tymple/sunday-school@055fd9e/ten-commandments/game/ground/asphalt-512.webp"
// the real lesson plan (22-page scrapbook), pinned to the commit that added it
const LESSON_PDF = "https://cdn.jsdelivr.net/gh/tymple/sunday-school@8601c20/ten-commandments/lesson/ten-commandments-lesson-plan.pdf"
// GENESIS landing scene assets (genesis/ in the repo), pinned to a commit so jsDelivr caches them for good.
// To ship new assets: commit + push them, then put the new commit hash here. The local preview overrides this.
const GENESIS_BASE: string = (typeof window !== "undefined" && (window as any).__SS_GENESIS_BASE) || "https://cdn.jsdelivr.net/gh/tymple/sunday-school@9f88a7b/"
// the landing page's white "Hop with Tenny!" button art (the empty sticker board reuses it)
const HOP_PIN = `${GENESIS_BASE}genesis/pins/hop.webp`
// Field Trip world (field-trip/ in the repo). Off for everyone until it's approved: the preview, or ?fieldtrip, turns it on.
const FIELD_TRIP_BASE: string = (typeof window !== "undefined" && (window as any).__SS_FIELDTRIP_BASE) || "https://cdn.jsdelivr.net/gh/tymple/sunday-school@2da5568/field-trip/"
// The Field Trip is live for everyone (2 Dec 2026). ?nofieldtrip brings back the old hopscotch page as a fallback.
const fieldTripOn = () => typeof window === "undefined" || !new URLSearchParams(window.location.search).has("nofieldtrip")
// The 3D world: where its files live, and who sees it. Live for everyone since 31 Dec 2026; ?world=painted brings back
// the painted world, which also opens by itself when a device can't show 3D. An empty address turns 3D off entirely.
const WORLD_3D: string = (typeof window !== "undefined" && (window as any).__SS_WORLD3D) || "https://sunday-world.tymplebackend.workers.dev/"
const world3dOn = () => typeof window !== "undefined" && !!WORLD_3D && new URLSearchParams(window.location.search).get("world") !== "painted"
// Boombox songs: the theme song plus the six original recordings (field-trip/music, approved for the site 2 Dec 2026).
function fieldTripMusic() {
    const music = `${FIELD_TRIP_BASE}music/`
    const songs = [
        { id: "ten-commandments", title: "Ten Commandments", kind: "tape" as const },
        { id: "books-of-the-bible", title: "Books of the Bible", kind: "tape" as const },
        { id: "jesus-loves-me", title: "Jesus Loves Me", kind: "tape" as const },
        { id: "good-neighbor", title: "Won’t You Be a Good Neighbor", kind: "tape" as const },
        { id: "dance-revival", title: "Dance Revival", kind: "cd" as const },
    ]
    return [
        { id: "theme", title: "Sunday School Song", kind: "cd" as const, src: `${CDN}/brand/music/sunday-school-song.mp3` },
        ...songs.map((s) => ({ ...s, src: `${music}${s.id}.m4a` })),
    ]
}
const LESSON_FILENAME = "Sunday School - Ten Commandments Lesson.pdf"
const SKY_IMG = "https://framerusercontent.com/images/OyR08073Bwni3d890Lpd2kmH174.jpg"
// the Stream page's cloud loop (24 s, 1280 wide): WebM first, MP4 fallback; a pre-blurred still behind the login
const SKY_WEBM = `${FIELD_TRIP_BASE}ui/sky.webm`
const SKY_MP4 = `${FIELD_TRIP_BASE}ui/sky.mp4`
const SKY_BLUR = `${FIELD_TRIP_BASE}ui/sky-blur.webp`
const PENCIL = `url("${CDN}/brand/pencil-cursor-40.png") 1 1, auto`
const ROUND_KEY = "ss-tc-round"
const VERSIONS = ["A", "B", "C", "D"]

// logo pieces, measured on the 1678x937 official logo (brand/logo-layout.json)
const LOGO_BOX = { x: 176, y: 122, w: 1324, h: 742 }
const LOGO_SUNDAY = { src: `${CDN}/brand/logo-sunday.webp`, x: 182, y: 129, w: 1312, h: 356 }
const LOGO_CARDS = [
    { k: "s", x: 206, y: 537, w: 235, h: 320 },
    { k: "c", x: 430, y: 551, w: 227, h: 272 },
    { k: "h", x: 655, y: 504, w: 250, h: 327 },
    { k: "o1", x: 896, y: 562, w: 226, h: 261 },
    { k: "o2", x: 1115, y: 564, w: 230, h: 260 },
    { k: "l", x: 1328, y: 483, w: 165, h: 360 },
].map((c) => ({ ...c, src: `${CDN}/brand/logo-school-${c.k}.webp` }))

// hopscotch board in "ground" units (y goes up the board as it gets more negative)
const SQ = 100
const BOARD: { n: number; x: number; y: number; color: string }[] = [
    { n: 1, x: 0, y: 0, color: "#2DBE4E" },
    { n: 2, x: -50, y: -100, color: "#1E9BE9" },
    { n: 3, x: 50, y: -100, color: "#F2463C" },
    { n: 4, x: 0, y: -200, color: "#F05BB5" },
    { n: 5, x: -50, y: -300, color: "#F7B500" },
    { n: 6, x: 50, y: -300, color: "#8E44C8" },
    { n: 7, x: 0, y: -400, color: "#35B94A" },
    { n: 8, x: -50, y: -500, color: "#E9433A" },
    { n: 9, x: 50, y: -500, color: "#1E9BE9" },
    { n: 10, x: 0, y: -600, color: "#F6B81B" },
]
const START = { x: 0, y: 135 }
// Camera for the ground and board (CSS 3D for the board, a canvas painted with the same math for the ground)
const CAM_D = 400 // perspective in px
const CAM_TILT = (65 * Math.PI) / 180
const BOARD_TURN = (70 * Math.PI) / 180
const TEX_WORLD = 240 // ground px covered by one 512px asphalt tile
const ease = (() => {
    // cubic-bezier(.5,0,.2,1)
    const x1 = 0.5, y1 = 0, x2 = 0.2, y2 = 1
    const bz = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
    return (x: number) => {
        let lo = 0, hi = 1
        for (let i = 0; i < 24; i++) {
            const m = (lo + hi) / 2
            if (bz(m, x1, x2) < x) lo = m
            else hi = m
        }
        return bz((lo + hi) / 2, y1, y2)
    }
})()
type Cam = { z: number; sx: number; sy: number }
const planeCss = (c: Cam) => `scale3d(${c.z}, ${c.z}, ${c.z}) rotateX(65deg) rotateZ(70deg) translate(${-c.sx}px, ${-c.sy}px)`

// Paints the asphalt in perspective, one screen row at a time (rows of a flat floor are horizontal lines).
function paintGround(cv: HTMLCanvasElement, img: HTMLImageElement | null, cam: Cam, ox: number, oy: number, ay: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const W = cv.clientWidth, H = cv.clientHeight
    if (!W || !H) return
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
        cv.width = Math.round(W * dpr)
        cv.height = Math.round(H * dpr)
    }
    const g = cv.getContext("2d")!
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, cv.width, cv.height)
    const d = CAM_D, sn = Math.sin(CAM_TILT), cs = Math.cos(CAM_TILT), z = cam.z
    const horizon = oy - (d * cs) / sn
    // texture slides with the camera (board moves by -spot in its 22deg-turned frame)
    const gx = -(cam.sx * Math.cos(BOARD_TURN) - cam.sy * Math.sin(BOARD_TURN))
    const gy = -(cam.sx * Math.sin(BOARD_TURN) + cam.sy * Math.cos(BOARD_TURN))
    const rho = 512 / TEX_WORLD
    const pat = img && img.complete && img.naturalWidth ? g.createPattern(img, "repeat") : null
    g.fillStyle = "#4a4a4c"
    const top = Math.max(0, Math.floor(horizon * dpr))
    g.fillRect(0, top, cv.width, cv.height - top)
    if (pat) {
        for (let py = top; py < cv.height; py++) {
            const y = (py + 0.5) / dpr
            const dyo = y - oy
            const den = z * (dyo * sn + d * cs)
            if (den <= 0) continue
            const v = (d * (dyo - (ay - oy))) / den // ground depth for this row (negative = far)
            if (v < -60000) continue
            const k = d / (d - z * v * sn)
            const a = (k * z) / rho
            const m = new DOMMatrix([a * dpr, 0, 0, dpr, (ox + k * z * gx) * dpr, (y - (v - gy) * rho) * dpr])
            pat.setTransform(m)
            g.fillStyle = pat
            g.fillRect(0, py, cv.width, 1)
        }
    }
    // haze along the horizon, like the reference photo
    const hz = horizon * dpr
    const grd = g.createLinearGradient(0, hz, 0, hz + 70 * dpr)
    grd.addColorStop(0, "rgba(198,212,226,1)")
    grd.addColorStop(0.12, "rgba(160,172,186,.6)")
    grd.addColorStop(1, "rgba(74,74,76,0)")
    g.fillStyle = grd
    g.fillRect(0, hz, cv.width, 70 * dpr)
}

// ---------------------------------------------------------------- types
type Clip = { file: string; text: string; seconds: number }
type Scenario = { name: string; prompt: Clip; choiceCorrect: Clip; choiceWrong: Clip }
type Commandment = {
    number: number
    id: string
    name: string
    title: Clip
    verse: Clip
    intro?: Clip | null
    correct: Clip
    reassurance?: Clip | null
    scenarios: Record<string, Scenario>
}
type Manifest = { commandments: Commandment[]; wrongAnswer: Clip[] }

const vo = (c?: Clip | null) => (c ? `${GAME}/vo/${c.file}` : "")
const scene = (n: number, v: string, kind: string) => `${GAME}/scenes/c${String(n).padStart(2, "0")}_${v}_${kind}.webp`

// ---------------------------------------------------------------- analytics
// One row per thing that happens, read on tymple.com/admin > Macro Edits > Growth > Sunday School.
// Fire-and-forget: a failed insert never affects the page.
function sessionId() {
    try {
        let s = sessionStorage.getItem("ss-sid")
        if (!s) {
            s = Math.random().toString(36).slice(2) + Date.now().toString(36)
            sessionStorage.setItem("ss-sid", s)
        }
        return s
    } catch {
        return "nostore-" + Math.random().toString(36).slice(2, 12)
    }
}
// by the device, not the window: a phone held sideways is still a phone, an iPad Pro held sideways still a tablet,
// and an iPad asking for desktop sites (it calls itself a Mac) is still a tablet
function deviceKind() {
    const ua = navigator.userAgent || ""
    const touch = (navigator.maxTouchPoints || 0) > 1
    const coarse = !!window.matchMedia?.("(pointer: coarse)").matches
    const short = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight)
    if (/iPhone|iPod|Android.+Mobile|Windows Phone/i.test(ua)) return "phone"
    if (/iPad|Tablet|Silk|Kindle|Android/i.test(ua) || (/Macintosh/.test(ua) && touch)) return "tablet"
    if (coarse && short < 600) return "phone"
    if (coarse && touch) return "tablet"
    return "desktop"
}
// one id per device, kept between visits, so the admin page counts people rather than browser tabs
function visitorId() {
    try {
        let v = localStorage.getItem("ss-vid")
        if (!v) {
            v = Math.random().toString(36).slice(2) + Date.now().toString(36)
            localStorage.setItem("ss-vid", v)
        }
        return v
    } catch {
        return undefined
    }
}
const sb = (): any => (typeof window !== "undefined" && (window as any).supabase) || supabase
const tracked = new Set<string>()
function track(event: string, detail: Record<string, any> = {}, once = false) {
    try {
        if (once) {
            if (tracked.has(event)) return
            tracked.add(event)
        }
        const db = sb()
        if (!db?.from) return
        db.from("sunday_events")
            .insert({ session_id: sessionId(), event, detail: { ...detail, vid: visitorId(), ...(playerTag() ? { pl: playerTag() } : {}) }, device: deviceKind() })
            .then(() => {}, () => {})
    } catch {}
}

// Time on the page: the seconds it's on screen and in use (no tap, key, scroll or video for 15 minutes counts as away),
// sent as one small row each time the page is hidden or closed. Nothing runs while it's open: it only notes the clock
// when the page shows, hides, or is touched. The row goes with fetch's keepalive, so the browser finishes sending it
// after the page has gone, and nobody waits for it.
const IDLE_MS = 15 * 60e3
function startVisitClock() {
    let from = document.visibilityState === "visible" ? performance.now() : 0 // when the current stretch began
    let last = performance.now() // last sign of someone there
    let acc = 0 // ms not yet sent
    const close = (now: number) => {
        if (from) acc += Math.max(0, Math.min(now, last + IDLE_MS) - from)
        from = 0
    }
    const active = () => {
        const now = performance.now()
        if (from && now - last > IDLE_MS) {
            close(now)
            from = now
        } else if (!from && document.visibilityState === "visible") from = now
        last = now
    }
    const send = () => {
        close(performance.now())
        const s = Math.round(acc / 1000)
        acc = 0
        if (s < 1) return
        const row = { session_id: sessionId(), event: "time_on_page", detail: { s, vid: visitorId(), ...(playerTag() ? { pl: playerTag() } : {}) }, device: deviceKind() }
        try {
            const db = sb()
            const url = db?.supabaseUrl, key = db?.supabaseKey
            if (url && key) {
                fetch(`${url}/rest/v1/sunday_events`, {
                    method: "POST",
                    keepalive: true,
                    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
                    body: JSON.stringify(row),
                }).catch(() => {})
            } else track("time_on_page", { s })
        } catch {}
    }
    const vis = () => {
        if (document.visibilityState === "hidden") send()
        else (last = performance.now()), (from = last)
    }
    const evs = ["pointerdown", "keydown", "scroll", "wheel", "touchstart"]
    evs.forEach((e) => window.addEventListener(e, active, { passive: true, capture: true }))
    document.addEventListener("play", active, true) // a video or song starting
    document.addEventListener("visibilitychange", vis)
    window.addEventListener("pagehide", send)
    return () => {
        send()
        evs.forEach((e) => window.removeEventListener(e, active, { capture: true } as any))
        document.removeEventListener("play", active, true)
        document.removeEventListener("visibilitychange", vis)
        window.removeEventListener("pagehide", send)
    }
}

// ---------------------------------------------------------------- shared helpers
function useFonts() {
    useEffect(() => {
        if (document.getElementById("ss-fonts")) return
        const l = document.createElement("link")
        l.id = "ss-fonts"
        l.rel = "stylesheet"
        l.href = "https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Gochi+Hand&family=Patrick+Hand&family=Poppins:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,500&family=Nunito:wght@700;800;900&display=swap"
        document.head.appendChild(l)
    }, [])
}

function useSession() {
    const [state, setState] = useState<"loading" | "in" | "out">("loading")
    useEffect(() => {
        const client = sb()
        if (!client?.auth) return setState("out")
        let stop = false
        client.auth.getSession().then(({ data }: any) => !stop && setState(data?.session ? "in" : "out"), () => !stop && setState("out"))
        const r = client.auth.onAuthStateChange((_e: string, s: any) => !stop && setState(s ? "in" : "out"))
        return () => {
            stop = true
            r?.data?.subscription?.unsubscribe?.()
        }
    }, [])
    return state
}

function useReducedMotion() {
    const [r, setR] = useState(false)
    useEffect(() => {
        const m = window.matchMedia("(prefers-reduced-motion: reduce)")
        setR(m.matches)
        const f = () => setR(m.matches)
        m.addEventListener?.("change", f)
        return () => m.removeEventListener?.("change", f)
    }, [])
    return r
}

function Portal({ children }: { children: React.ReactNode }) {
    const [el, setEl] = useState<HTMLElement | null>(null)
    useEffect(() => setEl(document.body), [])
    return el ? createPortal(children, el) : null
}

// One voice track at a time. play() resolves when the list finishes (false if interrupted).
let SOUND_OFF = false
class Voice {
    el: HTMLAudioElement | null = null
    token = 0
    muted = false
    busy = false
    waiters: (() => void)[] = []
    setMuted(m: boolean) {
        this.muted = m
        SOUND_OFF = m
        if (m) this.el?.pause()
        else {
            if (this.busy && this.el && this.el.paused) this.el.play().catch(() => {})
            const w = this.waiters
            this.waiters = []
            w.forEach((f) => f())
        }
    }
    ensure() {
        if (!this.el) {
            this.el = rescueMedia(new Audio())
            this.el.preload = "auto"
        }
        return this.el
    }
    unlock() {
        const a = this.ensure()
        a.muted = true
        a.src = `${GAME}/sfx/ding.mp3`
        a.play().then(() => {
            a.pause()
            a.muted = false
        }).catch(() => (a.muted = false))
    }
    stop() {
        this.token++
        this.busy = false
        if (this.el) {
            this.el.pause()
            this.el.onended = null
        }
        const w = this.waiters
        this.waiters = []
        w.forEach((f) => f())
    }
    async play(items: { src: string; onStart?: () => void; gap?: number }[]) {
        this.stop()
        const t = this.token
        const a = this.ensure()
        for (const it of items) {
            if (!it.src) continue
            // muted = paused: wait here until Big Mama is turned back on
            if (this.muted) await new Promise<void>((r) => this.waiters.push(r))
            if (t !== this.token) return false
            it.onStart?.()
            this.busy = true
            const ok = await new Promise<boolean>((res) => {
                a.onended = () => res(true)
                a.onerror = () => res(true)
                a.src = it.src
                a.currentTime = 0
                if (!this.muted) a.play().catch(() => res(true))
            })
            this.busy = false
            if (!ok || t !== this.token) return false
            if (it.gap) await new Promise((r) => setTimeout(r, it.gap))
        }
        return t === this.token
    }
}
const sfx = (name: string, volume = 0.7) => {
    if (SOUND_OFF) return
    try {
        const a = rescueMedia(new Audio(`${GAME}/sfx/${name}.mp3`))
        a.volume = volume
        a.play().catch(() => {})
    } catch {}
}

// ---------------------------------------------------------------- styles
const CSS = `
.ss-root{position:relative;width:100%;min-height:100vh;font-family:Fredoka,"Patrick Hand",system-ui,sans-serif;color:#fff;overflow-x:clip;-webkit-tap-highlight-color:transparent}
.ss-root.ss-in, .ss-root.ss-in *{cursor:${PENCIL}}
.ss-bg{position:fixed;inset:0;z-index:0;pointer-events:none;background:#7fb7e6}
/* moving makes the page its own layer: keep it above the sky (.ss-bg is added to <body> after it) */
.ss-falling,.ss-back{z-index:1}
.ss-falling{animation:ssDrop .95s cubic-bezier(.55,0,.8,.35) forwards;pointer-events:none}
@keyframes ssDrop{to{transform:translateY(-120vh)}}
.ss-back{animation:ssBack .8s cubic-bezier(.2,.8,.3,1) backwards}
@keyframes ssBack{from{transform:translateY(-45vh);opacity:0}}
.ss-bg img,.ss-bg video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ss-bg-blur{transform:scale(1.04)}
.ss-login{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;align-items:center;justify-content:safe center;gap:0;padding:20px;font-family:Poppins,Nunito,system-ui,sans-serif;overflow-x:hidden;overflow-y:auto}
.ss-login-logo{flex:none;width:min(380px,78vw,46vh);--logoW:100%;filter:drop-shadow(0 10px 22px rgba(10,30,70,.35));animation:ssSunIn .8s cubic-bezier(.2,1.4,.4,1) both}
/* the cotton cloud is drawn larger than the form (::before) so the words sit inside its puffy middle */
.ss-login-card{position:relative;isolation:isolate;box-sizing:border-box;flex:none;width:min(330px,70vw);margin:clamp(70px,15vh,128px) 0 clamp(34px,8vh,66px);display:flex;flex-direction:column;gap:18px;animation:ssCloudIn .6s .15s cubic-bezier(.3,1.3,.5,1) both}
.ss-login-card::before{content:"";position:absolute;inset:-38% -26% -30%;z-index:-1;pointer-events:none;background:var(--cloud) center/100% 100% no-repeat;filter:drop-shadow(0 16px 22px rgba(0,40,90,.28))}
@keyframes ssCloudIn{from{opacity:0;transform:scale(.88) translateY(10px)}}
.ss-login-card label{color:#1E1B16;font:700 14px Poppins,Nunito,sans-serif;letter-spacing:.04em;text-transform:uppercase}
.ss-login-field{position:relative;display:flex;align-items:center}
.ss-login-card input{width:100%;padding:8px 34px 8px 0;border:none;border-bottom:1.5px solid #242222;font:400 17px/1.3 Poppins,Nunito,system-ui,sans-serif;outline:none;background:transparent;color:#1E1B16;box-sizing:border-box;transition:border-color .2s}
.ss-login-card input::placeholder{color:#6b6b6b;font-style:italic;opacity:1}
.ss-login-card input:focus{border-bottom-color:#F6B400}
.ss-login-card input:-webkit-autofill{-webkit-text-fill-color:#1E1B16 !important;-webkit-box-shadow:0 0 0 1000px transparent inset !important;transition:background-color 600000s 0s !important}
.ss-login-go{align-self:center;min-width:min(220px,100%)}
.ss-login-msg{margin:0;padding:10px 14px;border-radius:14px;background:rgba(46,125,50,.1);color:#1E5E24;font-size:14.5px;font-weight:600;display:flex;gap:10px;align-items:center}
.ss-login-again{border:0;background:none;padding:0;font:inherit;font-weight:700;color:#1a4d82;text-decoration:underline;cursor:pointer}
@media (max-height:600px){.ss-login-card{gap:12px;margin:clamp(56px,13vh,96px) 0 clamp(26px,6vh,48px)}.ss-login-card label{font-size:12px}}
.ss-login-err{margin:0;color:#B3261E;font-size:14px;font-weight:500;text-align:center}
@media (max-width:600px){
 .ss-login{padding:16px}
 .ss-login-logo{width:84vw}
 .ss-login-card{width:66vw;gap:20px}
 .ss-login-card::before{inset:-85% -24% -42%}
 .ss-login-card label{font-size:15px}
 .ss-login-card input{font-size:18px}
 .ss-login-go{font-size:19px;min-height:56px}
 .ss-login-msg{font-size:15px}
}

/* logo */
.ss-logo{position:relative;width:var(--logoW);aspect-ratio:${LOGO_BOX.w}/${LOGO_BOX.h};user-select:none;-webkit-user-select:none;touch-action:manipulation}
.ss-logo img{position:absolute;display:block;pointer-events:none;-webkit-user-drag:none}
.ss-sunday{filter:drop-shadow(0 6px 14px rgba(20,40,90,.28));animation:ssSunIn .8s cubic-bezier(.2,1.4,.4,1) both}
.ss-card{position:absolute;transform-origin:50% 100%;will-change:transform}
.ss-card img{position:relative;width:100%;height:100%;filter:drop-shadow(0 8px 10px rgba(20,40,90,.28))}
.ss-spot{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;mix-blend-mode:screen;
 background:radial-gradient(circle at var(--mx,50%) var(--my,50%),rgba(255,255,255,.95) 0%,rgba(255,255,255,.45) 22%,rgba(255,255,255,0) 52%);
 -webkit-mask-size:100% 100%;mask-size:100% 100%}
.ss-card.ss-lit .ss-spot{opacity:.75}
@keyframes ssSunIn{from{opacity:0;transform:translateY(-30px) scale(.9)}to{opacity:1;transform:none}}

/* glass card + video */
.ss-glass{position:relative;background:rgba(13,20,36,.42);backdrop-filter:blur(18px) saturate(1.2);-webkit-backdrop-filter:blur(18px) saturate(1.2);border:1px solid rgba(255,255,255,.22);border-radius:28px;box-shadow:0 20px 60px rgba(10,25,60,.25)}
.ss-video{position:relative;width:100%;aspect-ratio:16/9;border-radius:18px;overflow:hidden;background:#000}
.ss-video iframe{position:absolute;inset:0;width:100%;height:100%;border:0}

/* notebook overlay */
.ss-nb-layer{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(10,20,45,.0);transition:background .35s;pointer-events:none}
.ss-nb-layer.ss-open{background:rgba(10,20,45,.45);pointer-events:auto}
.ss-nb{position:relative;width:min(1040px,94vw);aspect-ratio:1536/1024;transition:transform .55s cubic-bezier(.2,1.2,.35,1),opacity .3s;perspective:2200px}
.ss-nb-spread{position:absolute;inset:0;border-radius:14px;background:#161616;box-shadow:0 30px 80px rgba(0,0,0,.45);clip-path:inset(0 0 0 50% round 14px)}
.ss-nb-spread.ss-spread-open{clip-path:inset(0 0 0 0 round 14px)}
.ss-cover-b .ss-cover-page{position:absolute;flex:none;left:3.2%;right:0;top:1.8%;bottom:1.8%;border-radius:8px 2px 2px 8px;box-shadow:inset -14px 0 22px -12px rgba(0,0,0,.35)}
.ss-nb-pages{position:absolute;inset:1.8% 1.6%;display:flex;gap:0}
.ss-page{position:relative;flex:1;background:#fdfdf8;overflow:hidden;
 background-image:linear-gradient(90deg,transparent 11%,#9fc8ef 11%,#9fc8ef 11.4%,transparent 11.4%),repeating-linear-gradient(180deg,transparent 0,transparent calc(var(--line) - 1px),#b9d6ef calc(var(--line) - 1px),#b9d6ef var(--line));
 background-position:0 0,0 calc(var(--line) * 2.2)}
.ss-page-l{border-radius:8px 2px 2px 8px;box-shadow:inset -14px 0 22px -12px rgba(0,0,0,.35)}
.ss-page-r{border-radius:2px 8px 8px 2px;box-shadow:inset 14px 0 22px -12px rgba(0,0,0,.35)}
.ss-cover{position:absolute;top:0;bottom:0;right:0;width:50%;transform-origin:0 50%;transform-style:preserve-3d;transition:transform .9s cubic-bezier(.45,.05,.25,1);z-index:5;pointer-events:none}
.ss-cover.ss-flip{transform:rotateY(-178deg)}
.ss-cover-f,.ss-cover-b{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:10px;overflow:hidden}
.ss-cover-f img{position:absolute;left:-3.03%;top:-4.44%;width:105.87%;height:107.7%;max-width:none;object-fit:fill;display:block}
/* (the cover art has a transparent margin around the book; this crops it so nothing behind can peek out) */
.ss-cover-b{transform:rotateY(180deg);background:#161616}
.ss-lesson-title{position:absolute;left:11%;right:0;text-align:center;font:400 32px/1 "Gochi Hand","Patrick Hand",cursive;color:#151515;pointer-events:none;z-index:3;transition:opacity .2s}
.ss-dl{position:absolute;left:50%;top:54%;transform:translate(-50%,-50%) rotate(-4deg);width:74%;aspect-ratio:1.45;display:flex;align-items:center;justify-content:center;text-decoration:none;z-index:4;transition:opacity .2s}
.ss-dl svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.ss-dl svg path{fill:none;stroke:#F4B400;stroke-width:5;stroke-linecap:round;transition:filter .3s,stroke .3s;stroke-dasharray:1;stroke-dashoffset:1;animation:ssCircle .9s .55s ease-out forwards}
@keyframes ssCircle{to{stroke-dashoffset:0}}
.ss-dl b{position:relative;font:400 clamp(30px,5.4vw,66px)/.98 "Gochi Hand","Patrick Hand",cursive;color:#F4B400;-webkit-text-stroke:1.5px #3a2a00;paint-order:stroke fill;text-align:center;transition:text-shadow .3s,transform .3s}
.ss-dl:hover b,.ss-dl:focus-visible b{text-shadow:0 0 10px rgba(255,214,60,.95),0 0 26px rgba(255,196,0,.85),0 0 48px rgba(255,180,0,.6);transform:scale(1.04)}
.ss-dl:hover svg path,.ss-dl:focus-visible svg path{stroke:#FFC81F;filter:drop-shadow(0 0 6px rgba(255,214,60,1)) drop-shadow(0 0 16px rgba(255,190,0,.9))}
.ss-dl-busy{cursor:progress}
.ss-dl-busy b,.ss-dl-busy svg{filter:grayscale(1) opacity(.5)}
.ss-dl-busy b{animation:ssDlPulse 1s ease-in-out infinite alternate}
.ss-dl-busy:hover b{text-shadow:none;transform:none}
.ss-dl-busy:hover svg path{stroke:#F4B400;filter:none}
@keyframes ssDlPulse{to{opacity:.55}}
.ss-dl-done b{color:#2E7D32;-webkit-text-stroke:1.5px #12391a}
.ss-dl-done svg path{stroke:#2E7D32}
.ss-nb-x{position:absolute;top:-16px;right:-16px;width:44px;height:44px;border-radius:50%;border:0;background:#fff;color:#222;font:700 20px/1 Fredoka,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.3);z-index:9}
.ss-crumple-hint{position:absolute;left:11%;right:0;text-align:center;font:400 16px/1 "Patrick Hand",cursive;color:#6a7b8c;z-index:3;pointer-events:none}

/* game */
.ss-game{position:relative;z-index:1;width:100%;height:max(100vh,720px);height:max(100svh,720px);overflow:hidden;touch-action:manipulation}
.ss-ground{display:none;position:absolute;left:0;right:0;bottom:0;top:22%;
 background-color:#3b3b3e;
 background-image:radial-gradient(ellipse at 50% 0%,rgba(255,255,255,.08),transparent 60%),url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E"),url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='m'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.018' numOctaves='3'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .7 0'/%3E%3C/filter%3E%3Crect width='300' height='300' filter='url(%23m)' opacity='.35'/%3E%3C/svg%3E");
 box-shadow:0 -18px 40px 6px rgba(70,90,120,.35)}
.ss-ground::before{content:"";position:absolute;left:0;right:0;top:-2px;height:22px;background:linear-gradient(180deg,rgba(160,190,220,.55),rgba(59,59,62,0));filter:blur(3px)}
.ss-stage{position:absolute;inset:0;perspective:400px;perspective-origin:50% calc(50% + 186px);overflow:hidden}
.ss-anchor{position:absolute;left:50%;top:80%;width:0;height:0;transform-style:preserve-3d}
.ss-plane{position:absolute;left:0;top:0;width:0;height:0;transform-style:preserve-3d}
.ss-groundcv{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity 1s}
.ss-game.ss-land .ss-groundcv{opacity:1}
.ss-board{position:absolute;overflow:visible}
.ss-board .ss-out{fill:none;stroke:#f2f2ee;stroke-width:7;stroke-linejoin:miter;stroke-dasharray:1;stroke-dashoffset:1}
.ss-game.ss-chalk .ss-board .ss-out{animation:ssDraw .5s ease-out forwards}
.ss-board .ss-fill{opacity:0;transition:opacity .4s}
.ss-game.ss-chalk .ss-board .ss-fill{opacity:1}
.ss-board .ss-grainov{opacity:0;transition:opacity .4s}
.ss-game.ss-chalk .ss-board .ss-grainov{opacity:.28}
.ss-board .ss-num{opacity:0;font:700 56px/1 Fredoka,"Arial Rounded MT Bold",sans-serif;fill:#ffffff;transform-box:fill-box;transform-origin:center;transition:opacity .35s, transform .45s cubic-bezier(.2,1.6,.4,1);transform:scale(.4)}
.ss-game.ss-chalk .ss-board .ss-num{opacity:1;transform:none}
@keyframes ssDraw{to{stroke-dashoffset:0}}
.ss-sqhit{cursor:inherit}
.ss-glow{opacity:0;fill:none;stroke:#fffbd0;stroke-width:16;filter:url(#ss-blur)}
.ss-target .ss-glow{animation:ssGlow 1.1s ease-in-out infinite}
.ss-target .ss-fill{animation:ssFillGlow 1.1s ease-in-out infinite}
@keyframes ssGlow{0%,100%{opacity:.35}50%{opacity:1}}
@keyframes ssFillGlow{0%,100%{filter:brightness(1)}50%{filter:brightness(1.45)}}
.ss-done .ss-fill{filter:saturate(1.15) brightness(1.08)}

.ss-tenny{position:absolute;left:50%;top:80%;height:clamp(240px,36vh,400px);aspect-ratio:420/520;transform:translate(-50%,-94.23%);z-index:4;pointer-events:none}
.ss-tenny video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transition:opacity .08s}
.ss-tenny.ss-tap{pointer-events:auto;cursor:pointer}
.ss-tenny-shadow{position:absolute;left:50%;top:92.5%;width:34%;height:5%;transform:translateX(-50%);background:radial-gradient(closest-side,rgba(0,0,0,.45),transparent);filter:blur(2px);transition:opacity .3s}

.ss-panel{--ph:clamp(66px,calc(50vh - 300px),165px);position:absolute;left:50%;top:clamp(12px,2vw,22px);transform:translateX(-50%);width:min(1060px,calc(100vw - 150px));max-height:calc(50% - 34px);overflow:auto;padding:clamp(10px,1.4vw,16px) clamp(12px,1.6vw,20px);z-index:6;transition:opacity .35s,transform .35s;scrollbar-width:thin}
.ss-qhead{display:flex;align-items:center;gap:12px;margin-bottom:6px}
.ss-badge{flex:none;width:46px;height:46px;border-radius:12px;display:grid;place-items:center;font:700 26px/1 Fredoka,sans-serif;color:#fff;box-shadow:inset 0 0 0 3px rgba(255,255,255,.85)}
.ss-qtitle{font:700 clamp(18px,2.2vw,26px)/1.05 Fredoka,sans-serif;letter-spacing:.02em}
.ss-qverse{font:500 clamp(13px,1.4vw,15px)/1.25 Fredoka,sans-serif;opacity:.82;font-style:italic;margin-top:3px}
.ss-mama{flex:none;margin-left:auto;border:0;background:none;padding:0;width:clamp(62px,6.5vw,86px);transition:transform .2s}
.ss-mama img{width:100%;display:block;filter:drop-shadow(0 4px 8px rgba(0,0,0,.3))}
.ss-mama:hover{transform:scale(1.06) rotate(-3deg)}
.ss-mama.ss-talking img{animation:ssTalk .5s ease-in-out infinite}
@keyframes ssTalk{0%,100%{transform:none}50%{transform:scale(1.05) rotate(-2deg)}}
.ss-prompt{font:600 clamp(14px,1.5vw,18px)/1.28 Fredoka,sans-serif;margin:0 0 10px}
.ss-prompt em{display:block;font-style:normal;font-size:.8em;letter-spacing:.08em;text-transform:uppercase;color:#FFE14A;margin-bottom:3px}
.ss-qgrid{display:flex;gap:12px;align-items:stretch;justify-content:center}
.ss-qgrid .ss-pic{height:var(--ph);width:auto;aspect-ratio:502/246}
.ss-qgrid .ss-choice{width:calc(var(--ph) * 2.04 + 16px)}
.ss-qgrid .ss-choice span{font-size:clamp(13px,1.3vw,16px)}
.ss-or{align-self:center;font:700 16px/1 Fredoka,sans-serif;opacity:.85}
.ss-pic{border-radius:14px;overflow:hidden;background:#fff;aspect-ratio:502/246}
.ss-pic img{width:100%;height:100%;object-fit:cover;display:block}
.ss-situ{display:flex;flex-direction:column;gap:6px}
.ss-situ small{font:600 12px/1 Fredoka,sans-serif;letter-spacing:.1em;text-transform:uppercase;opacity:.75}
.ss-choice{position:relative;display:flex;flex-direction:column;gap:8px;border:0;text-align:left;padding:8px 8px 12px;border-radius:18px;background:rgba(255,255,255,.12);color:#fff;
 box-shadow:inset 0 0 0 2px rgba(255,255,255,.25);transition:transform .18s, box-shadow .2s, background .2s, opacity .3s}
.ss-choice:hover:not(:disabled){transform:translateY(-3px);background:rgba(255,255,255,.2);box-shadow:inset 0 0 0 3px #FFE14A}
.ss-choice.ss-reading{box-shadow:inset 0 0 0 3px #FFE14A,0 0 24px rgba(255,225,74,.55)}
.ss-choice span{font:600 clamp(14px,1.45vw,17px)/1.25 Fredoka,sans-serif;padding:0 4px}
.ss-choice.ss-wrong{opacity:.45;animation:ssShake .45s}
.ss-choice.ss-right{box-shadow:inset 0 0 0 4px #5BE36C,0 0 30px rgba(91,227,108,.6);background:rgba(91,227,108,.18)}
.ss-choice:disabled{cursor:inherit}
.ss-spk{position:absolute;top:12px;right:12px;width:34px;height:34px;border-radius:50%;background:#FFD21F;display:grid;place-items:center;box-shadow:0 3px 8px rgba(0,0,0,.3)}
.ss-spk svg{width:18px;height:18px}
@keyframes ssShake{0%,100%{transform:none}20%{transform:translateX(-10px)}40%{transform:translateX(9px)}60%{transform:translateX(-6px)}80%{transform:translateX(3px)}}
.ss-pill{position:absolute;left:50%;top:clamp(16px,4vh,40px);transform:translateX(-50%);padding:14px 26px;border-radius:999px;font:700 clamp(18px,2.2vw,26px)/1.1 Fredoka,sans-serif;z-index:6;text-align:center;animation:ssPop .5s cubic-bezier(.2,1.5,.4,1) both;max-width:92vw}
@keyframes ssPop{from{opacity:0;transform:translate(-50%,-14px) scale(.85)}to{opacity:1;transform:translate(-50%,0)}}
/* "Tap Tenny to play!" beside Tenny (camera left), with a little pointer toward him. Tenny stands at left 50%, feet at 80%. */
@media (min-width:761px){
 .ss-pill.ss-pill-side{--th:clamp(240px,36vh,400px);left:auto;right:calc(50% + var(--th) * .36);top:calc(80% - var(--th) * .3);transform:translateY(-50%);animation:ssPopSide .5s cubic-bezier(.2,1.5,.4,1) both;overflow:visible}
 .ss-pill.ss-pill-side::after{content:"";position:absolute;right:-9px;top:50%;width:18px;height:18px;transform:translateY(-50%) rotate(45deg);background:inherit;border-top:1px solid rgba(255,255,255,.22);border-right:1px solid rgba(255,255,255,.22);backdrop-filter:inherit;-webkit-backdrop-filter:inherit;clip-path:polygon(0 0,100% 0,100% 100%)}
}
@keyframes ssPopSide{from{opacity:0;transform:translate(-14px,-50%) scale(.85)}to{opacity:1;transform:translateY(-50%)}}
.ss-round{position:absolute;right:clamp(10px,2vw,24px);bottom:clamp(10px,2vh,22px);z-index:6;font:600 14px/1 Fredoka,sans-serif;padding:10px 14px;border-radius:999px}
.ss-gbtn{position:absolute;top:clamp(12px,2vw,22px);z-index:8;width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,255,255,.4);background:rgba(13,20,36,.45);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:grid;place-items:center;color:#fff;box-shadow:0 6px 18px rgba(0,0,0,.2);transition:transform .2s;padding:0}
.ss-gbtn:hover{transform:scale(1.08)}
.ss-gbtn svg{width:24px;height:24px}
.ss-gback{left:clamp(12px,2vw,22px)}
.ss-gsound{right:clamp(12px,2vw,22px)}
.ss-gsound.ss-off{background:rgba(160,40,40,.55)}
.ss-finale{position:absolute;left:50%;top:clamp(20px,6vh,60px);transform:translateX(-50%);z-index:7;padding:24px 30px;text-align:center;width:min(560px,92vw);animation:ssPop .6s both}
.ss-finale h3{margin:0 0 6px;font:700 clamp(26px,3.4vw,40px)/1.05 Fredoka,sans-serif}
.ss-finale p{margin:0 0 18px;font:500 17px/1.35 Fredoka,sans-serif;opacity:.9}
.ss-finale .ss-row{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
.ss-btn2{border:0;border-radius:999px;padding:14px 22px;font:700 18px/1 Fredoka,sans-serif;background:#FFE14A;color:#3a2a00;box-shadow:0 5px 0 #D9A400}
.ss-btn2.ss-ghost{background:rgba(255,255,255,.18);color:#fff;box-shadow:inset 0 0 0 2px rgba(255,255,255,.5)}

@media (max-width:760px){
 .ss-stage{perspective-origin:38% calc(61% + 186px)}
 .ss-anchor,.ss-tenny{top:89%;left:38%}
 .ss-tenny{height:clamp(200px,27vh,300px)}
 .ss-panel{top:70px;width:94vw;max-height:calc(61% - 80px);padding:10px 12px}
 .ss-qtitle{font-size:17px}
 .ss-qverse{font-size:12px}
 .ss-prompt{font-size:14px;margin-bottom:8px}
 .ss-badge{width:38px;height:38px;font-size:21px}
 .ss-mama{width:58px}
 .ss-qgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
 .ss-qgrid .ss-situ{grid-column:1 / -1}
 .ss-qgrid .ss-pic{height:auto;width:100%}
 .ss-qgrid .ss-situ .ss-pic{width:auto;height:min(15vh,120px);margin:0 auto}
 .ss-qgrid .ss-choice{width:auto;padding:6px 6px 8px}
 .ss-qgrid .ss-choice span{font-size:13px}
 .ss-spk{width:28px;height:28px;top:8px;right:8px}
 .ss-or{display:none}
}
`

// ---------------------------------------------------------------- logo
function Logo() {
    const boxRef = useRef<HTMLDivElement>(null)
    const cardRefs = useRef<(HTMLDivElement | null)[]>([])
    const sim = useRef(LOGO_CARDS.map(() => ({ s: 0, v: 0, target: 1, y: 0, vy: 0, ty: 0 })))
    const reduced = useReducedMotion()

    useEffect(() => {
        // pop the cards in one after another
        const timers = LOGO_CARDS.map((_, i) => setTimeout(() => {
            const c = sim.current[i]
            c.v = 9
        }, 350 + i * 110))
        sim.current.forEach((c) => (c.s = 0.001))
        let raf = 0
        let last = performance.now()
        const tick = (now: number) => {
            const dt = Math.min(0.033, (now - last) / 1000)
            last = now
            sim.current.forEach((c, i) => {
                const el = cardRefs.current[i]
                if (!el) return
                // springy scale (bounce) and lift
                const k = 320, d = 15
                const started = now - (performance.timeOrigin ? 0 : 0) > 0
                const tgt = c.s === 0.001 && c.v === 0 ? 0.001 : c.target
                c.v += (k * (tgt - c.s) - d * c.v) * dt
                c.s += c.v * dt
                c.vy += (k * (c.ty - c.y) - d * c.vy) * dt
                c.y += c.vy * dt
                el.style.transform = `translateY(${c.y.toFixed(2)}%) scale(${Math.max(0.001, c.s).toFixed(4)})`
                el.style.zIndex = c.s > 1.04 ? String(Math.round(c.s * 100)) : "1"
                void started
            })
            raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        // little wave across the letters every few seconds while idle
        let idle = 0
        const wave = setInterval(() => {
            if (reduced || Date.now() - idle < 4000) return
            sim.current.forEach((c, i) => setTimeout(() => (c.vy -= 70), i * 90))
        }, 6500)
        const mark = () => (idle = Date.now())
        window.addEventListener("pointermove", mark, { passive: true })
        return () => {
            cancelAnimationFrame(raf)
            clearInterval(wave)
            timers.forEach(clearTimeout)
            window.removeEventListener("pointermove", mark)
        }
    }, [reduced])

    const onMove = (e: React.PointerEvent) => {
        const box = boxRef.current
        if (!box) return
        const bw = box.getBoundingClientRect().width
        const dist = bw * 0.3
        cardRefs.current.forEach((el, i) => {
            if (!el) return
            const r = el.getBoundingClientRect()
            const base = r.width / Math.max(0.001, sim.current[i].s)
            const cx = r.left + r.width / 2
            const d = Math.abs(e.clientX - cx)
            const f = Math.max(0, 1 - d / dist)
            const eased = Math.sin((f * Math.PI) / 2)
            sim.current[i].target = 1 + 0.42 * eased
            sim.current[i].ty = -10 * eased
            const lit = e.clientY > r.top - 60 && e.clientY < r.bottom + 40 && d < base * 0.9
            el.classList.toggle("ss-lit", lit)
            el.style.setProperty("--mx", `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`)
            el.style.setProperty("--my", `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`)
        })
    }
    const onLeave = () => {
        sim.current.forEach((c) => {
            c.target = 1
            c.ty = 0
        })
        cardRefs.current.forEach((el) => el?.classList.remove("ss-lit"))
    }
    const pos = (p: { x: number; y: number; w: number; h: number }): React.CSSProperties => ({
        left: `${((p.x - LOGO_BOX.x) / LOGO_BOX.w) * 100}%`,
        top: `${((p.y - LOGO_BOX.y) / LOGO_BOX.h) * 100}%`,
        width: `${(p.w / LOGO_BOX.w) * 100}%`,
        height: `${(p.h / LOGO_BOX.h) * 100}%`,
    })
    return (
        <h1 className="ss-logo" ref={boxRef as any} onPointerMove={onMove} onPointerLeave={onLeave} onPointerDown={onMove} aria-label="Sunday School" style={{ margin: 0 }}>
            <img className="ss-sunday" src={LOGO_SUNDAY.src} alt="" style={pos(LOGO_SUNDAY)} draggable={false} />
            {LOGO_CARDS.map((c, i) => (
                <div key={c.k} className="ss-card" ref={(el) => (cardRefs.current[i] = el)} style={{ ...pos(c), transform: "scale(0.001)" }}>
                    <img src={c.src} alt="" draggable={false} style={{ position: "relative" }} />
                    <div className="ss-spot" style={{ WebkitMaskImage: cssUrl(`${c.src}`), maskImage: cssUrl(`${c.src}`) } as any} />
                </div>
            ))}
        </h1>
    )
}

// ---------------------------------------------------------------- notebook
function linedPaper(w: number, h: number) {
    const c = document.createElement("canvas")
    c.width = w
    c.height = h
    const g = c.getContext("2d")!
    g.fillStyle = "#fdfdf8"
    g.fillRect(0, 0, w, h)
    const line = h / 22
    g.strokeStyle = "#b9d6ef"
    g.lineWidth = Math.max(1, h / 700)
    for (let y = line * 3.2; y < h - line * 0.4; y += line) {
        g.beginPath()
        g.moveTo(0, y)
        g.lineTo(w, y)
        g.stroke()
    }
    g.strokeStyle = "#9fc8ef"
    g.lineWidth = Math.max(1.5, h / 450)
    g.beginPath()
    g.moveTo(w * 0.11, 0)
    g.lineTo(w * 0.11, h)
    g.stroke()
    return c.toDataURL("image/jpeg", 0.92)
}

const STICKERS = [
    // widths include the even white die-cut border (tools/sticker_outline.py, 2 Dec 2026)
    { src: "sticker-10.webp", w: 0.436, x: -0.21, y: -0.32, rot: -3, peel: 135, finish: "gloss" },
    { src: "sticker-tenny.webp", w: 0.544, x: 0.18, y: -0.03, rot: 4, peel: 200, finish: "matte" },
    { src: "sticker-commandments.webp", w: 0.856, x: 0.01, y: 0.39, rot: -3, peel: 45, finish: "holo" },
] as const

function Notebook({ open, onClose, origin }: { open: boolean; onClose: () => void; origin: DOMRect | null }) {
    const nbRef = useRef<HTMLDivElement>(null)
    const leftRef = useRef<HTMLDivElement>(null)
    const [flip, setFlip] = useState(false)
    const [opened, setOpened] = useState(false)
    const [coverGone, setCoverGone] = useState(false)
    const [paper, setPaper] = useState("")
    const [held, setHeld] = useState(false)
    const [size, setSize] = useState({ w: 0, h: 0 })
    const [visible, setVisible] = useState(false)
    // the lesson download takes a few seconds (12 MB): the button greys out and says so, and ignores more clicks
    const [dl, setDl] = useState<"idle" | "busy" | "done">("idle")

    // paper image drawn at the page's exact shape so its ruled lines match the words placed on them
    useEffect(() => {
        if (size.w > 0) setPaper(linedPaper(Math.round(size.w * 2), Math.round(size.h * 2)))
    }, [size.w, size.h])
    // snap "Lesson" and the hint onto the ruled lines using the font's real baseline
    const titleRef = useRef<HTMLDivElement>(null)
    const hintRef = useRef<HTMLDivElement>(null)
    const [nudge, setNudge] = useState({ t: 0, h: 0 })
    useEffect(() => {
        if (!opened || !size.h) return
        let dead = false
        const measure = () => {
            const ln = size.h / 22
            const base = (el: HTMLElement | null) => {
                if (!el) return 0
                const s = document.createElement("span")
                s.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline"
                el.appendChild(s)
                const y = s.getBoundingClientRect().top - (el.parentElement as HTMLElement).getBoundingClientRect().top
                s.remove()
                return y
            }
            setNudge((n) => ({ t: n.t + (ln * 3.2 - base(titleRef.current)), h: n.h + (ln * 20.2 - base(hintRef.current)) }))
        }
        ;(document as any).fonts?.ready?.then(() => !dead && requestAnimationFrame(measure))
        return () => {
            dead = true
        }
    }, [opened, size.h])
    useEffect(() => {
        if (open) {
            setVisible(true)
            const t1 = setTimeout(() => setFlip(true), 420)
            const t2 = setTimeout(() => setOpened(true), 1300)
            const t3 = setTimeout(() => setCoverGone(true), 1650)
            return () => {
                clearTimeout(t1)
                clearTimeout(t2)
                clearTimeout(t3)
            }
        }
        setFlip(false)
        setOpened(false)
        setCoverGone(false)
        const t = setTimeout(() => setVisible(false), 450)
        return () => clearTimeout(t)
    }, [open])
    const roRef = useRef<ResizeObserver | null>(null)
    const setLeft = useCallback((el: HTMLDivElement | null) => {
        ;(leftRef as any).current = el
        roRef.current?.disconnect()
        if (!el) return
        const measure = () => setSize({ w: el.offsetWidth, h: el.offsetHeight })
        measure()
        roRef.current = new ResizeObserver(measure)
        roRef.current.observe(el)
    }, [])
    useEffect(() => {
        if (!visible) return
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
        window.addEventListener("keydown", onKey)
        return () => {
            window.removeEventListener("keydown", onKey)
        }
    }, [visible, onClose])

    if (!visible) return null
    // grow out of the little notebook button
    let from = "scale(.2)"
    if (origin && typeof window !== "undefined") {
        const cx = origin.left + origin.width / 2 - window.innerWidth / 2
        const cy = origin.top + origin.height / 2 - window.innerHeight / 2
        from = `translate(${cx}px, ${cy}px) scale(.18)`
    }
    const shown = open
    const line = size.h / 22
    // the left page (and the back of the cover) use the very same paper drawing as the right page, so the ruled lines and header match
    const paperBg: React.CSSProperties = paper ? { backgroundImage: cssUrl(`${paper}`), backgroundSize: "100% 100%", backgroundPosition: "0 0" } : {}
    return (
        <Portal>
            <div
                className={`ss-nb-layer ${shown ? "ss-open" : ""}`}
                onPointerDown={(e) => e.target === e.currentTarget && onClose()}
                style={{ cursor: PENCIL } as any}
            >
                <div
                    ref={nbRef}
                    className="ss-nb"
                    style={{ transform: shown ? "none" : from, opacity: shown ? 1 : 0 }}
                >
                    <div className={`ss-nb-spread ${opened ? "ss-spread-open" : ""}`} style={{ visibility: flip ? "visible" : "hidden" }} />
                    <div className="ss-nb-pages" style={{ ["--line" as any]: `${line || 20}px` }}>
                        <div ref={setLeft} className="ss-page ss-page-l" style={{ opacity: opened ? 1 : 0, ...paperBg }}>
                            {opened && size.w > 0 &&
                                STICKERS.map((s) => (
                                    <StickerPeel
                                        key={s.src}
                                        imageSrc={`${WEEK}/art/stickers/${s.src}`}
                                        width={size.w * s.w}
                                        rotate={s.rot}
                                        peelDirection={s.peel}
                                        initialPosition={{ x: size.w * s.x, y: size.h * s.y }}
                                        finish={s.finish as any}
                                        intro={false}
                                    />
                                ))}
                        </div>
                        <div className="ss-page ss-page-r" style={{ ["--line" as any]: `${line || 20}px`, visibility: flip ? "visible" : "hidden", ...paperBg }}>
                            {/* the crumple paper draws its own canvas 24px past the page on every side, so it stays invisible until the cover opens */}
                            {paper && size.w > 0 && (
                                <div style={{ opacity: flip ? 1 : 0 }}>
                                <PaperCrumple
                                    src={paper}
                                    alt="Lesson page"
                                    width={size.w}
                                    height={size.h}
                                    sceneHeight={size.h + 48}
                                    imageFit="cover"
                                    releaseBehavior="restore"
                                    paperColor="#fdfdf8"
                                    draggable={false}
                                    shadow={false}
                                    onStateChange={(s) => setHeld(s === "holding" || s === "crumpled")}
                                    style={{ position: "absolute", left: -24, top: -24, width: size.w + 48, height: size.h + 48 }}
                                />
                                </div>
                            )}
                            <div ref={titleRef} className="ss-lesson-title" style={{ opacity: held ? 0 : 1, fontSize: line * 1.7, top: line * 3.2 - line * 1.7 * 0.84 + nudge.t }}>Lesson</div>
                            <a
                                className={`ss-dl ${dl !== "idle" ? `ss-dl-${dl}` : ""}`}
                                aria-busy={dl === "busy"}
                                href={LESSON_PDF}
                                download={LESSON_FILENAME}
                                target="_blank"
                                rel="noopener"
                                style={{ opacity: held ? 0 : 1, pointerEvents: held ? "none" : "auto" }}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                    // cross-origin files ignore the download attribute, so fetch it as a blob
                                    e.preventDefault()
                                    if (dl === "busy") return
                                    setDl("busy")
                                    track("lesson_download")
                                    const finish = () => (setDl("done"), setTimeout(() => setDl("idle"), 3000))
                                    cdnFetch(LESSON_PDF)
                                        .then((r) => r.blob())
                                        .then((b) => {
                                            const u = URL.createObjectURL(b)
                                            const a = document.createElement("a")
                                            a.href = u
                                            a.download = LESSON_FILENAME
                                            document.body.appendChild(a)
                                            a.click()
                                            a.remove()
                                            setTimeout(() => URL.revokeObjectURL(u), 4000)
                                            finish()
                                        })
                                        .catch(() => (window.open(LESSON_PDF, "_blank"), finish()))
                                }}
                            >
                                <svg viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true">
                                    <path pathLength={1} d="M150 14 C 236 10, 292 52, 290 104 C 288 158, 222 190, 146 188 C 66 186, 10 152, 12 100 C 14 52, 70 16, 160 18 C 196 20, 226 28, 246 40" />
                                </svg>
                                <b>{dl === "busy" ? <>Downloading…</> : dl === "done" ? <>Downloaded!</> : <>Download<br />Lesson</>}</b>
                            </a>
                            <div ref={hintRef} className="ss-crumple-hint" style={{ opacity: held ? 0 : 1, fontSize: line * 0.82, top: line * 20.2 - line * 0.82 * 0.8 + nudge.h }}>psst… press and hold the paper</div>
                        </div>
                    </div>
                    <div className={`ss-cover ${flip ? "ss-flip" : ""}`} style={{ visibility: coverGone ? "hidden" : "visible" }}>
                        <div className="ss-cover-f">
                            <img src={`${WEEK}/art/notebook-cover.webp`} alt="" />
                        </div>
                        {/* the back of the cover stays hidden until it flips: while the book fades in, browsers flatten the 3D cover and its back would show through */}
                        <div className="ss-cover-b" style={{ visibility: flip && !coverGone ? "visible" : "hidden" }}>
                            <div className="ss-page ss-cover-page" style={{ ["--line" as any]: `${line || 20}px`, ...paperBg }}>
                                {size.w > 0 &&
                                    STICKERS.map((s) => (
                                        <img
                                            key={s.src}
                                            src={`${WEEK}/art/stickers/${s.src}`}
                                            alt=""
                                            style={{ position: "absolute", left: size.w * (0.5 + s.x), top: size.h * (0.5 + s.y), width: size.w * s.w, transform: `translate(-50%,-50%) rotate(${s.rot}deg)`, filter: "drop-shadow(0 3px 4px rgba(0,0,0,.22))" }}
                                        />
                                    ))}
                            </div>
                        </div>
                    </div>
                    {opened && (
                        <button className="ss-nb-x" onClick={onClose} aria-label="Close notebook">
                            {"✕"}
                        </button>
                    )}
                </div>
            </div>
        </Portal>
    )
}

// ---------------------------------------------------------------- Tenny (3D puppet clips, keyed to see-through video)
// Every clip shares one 420x520 canvas with Tenny's feet at (210, 490), so clips swap without a jump.
const CLIPS = "https://cdn.jsdelivr.net/gh/tymple/sunday-school@dd88e98/ten-commandments/game/tenny/clips"
const HOP_FOR_SQUARE = ["hop-bunny", "hop-skip", "hop-star", "hop-twirl", "hop-scissor", "hop-onefoot", "hop-heelclick", "hop-tuck", "hop-bunny", "hop-ballet"]
// seconds into each hop clip when his feet leave and touch the ground (measured from the clips)
const AIR: Record<string, [number, number]> = {
    "hop-bunny": [1.42, 2.42], "hop-skip": [1.33, 2.67], "hop-star": [1.33, 2.83], "hop-twirl": [1.17, 2.83], "hop-scissor": [1.08, 2.33],
    "hop-onefoot": [1.2, 2.4], "hop-heelclick": [1.0, 2.5], "hop-tuck": [1.0, 2.17], "hop-ballet": [1.33, 2.92],
}
const CLIP_NAMES = ["idle", "thinking", "wave", "cheer", "oops", ...Array.from(new Set(HOP_FOR_SQUARE))]
const LOOPING = new Set(["idle", "thinking", "finale", "wave"])
type TennyAction = string // "hidden" | clip name | "finale"
const clipOf = (a: TennyAction) => (a === "finale" ? "cheer" : a)

function TennyClips({ action, actionKey, onDone, onTap, tappable }: { action: TennyAction; actionKey: number; onDone: (a: TennyAction) => void; onTap?: () => void; tappable?: boolean }) {
    const vids = useRef<Record<string, HTMLVideoElement | null>>({})
    const doneRef = useRef(onDone)
    doneRef.current = onDone
    useEffect(() => {
        const cur = clipOf(action)
        Object.entries(vids.current).forEach(([k, v]) => {
            if (!v) return
            if (k === cur) {
                v.loop = LOOPING.has(action)
                try {
                    v.currentTime = 0
                } catch {}
                v.play().catch(() => {})
            } else v.pause()
        })
    }, [action, actionKey])
    const cur = clipOf(action)
    return (
        <div className={`ss-tenny ${tappable ? "ss-tap" : ""}`} aria-hidden={tappable ? undefined : true} role={tappable ? "button" : undefined} aria-label={tappable ? "Start the game" : undefined} onClick={tappable ? onTap : undefined}>
            <div className="ss-tenny-shadow" style={{ opacity: action === "hidden" ? 0 : 1 }} />
            {CLIP_NAMES.map((n) => (
                <video
                    key={n}
                    ref={(el) => (vids.current[n] = el)}
                    muted
                    playsInline
                    preload="auto"
                    poster={n === "idle" ? `${CLIPS}/idle-first.webp` : undefined}
                    style={{ opacity: action !== "hidden" && n === cur ? 1 : 0 }}
                    onEnded={() => {
                        if (n === clipOf(action) && !LOOPING.has(action)) doneRef.current(action)
                    }}
                >
                    <source src={`${CLIPS}/${n}.mov`} type='video/quicktime; codecs="hvc1"' />
                    <source src={`${CLIPS}/${n}.webm`} type="video/webm" />
                </video>
            ))}
        </div>
    )
}

// ---------------------------------------------------------------- hopscotch board
function Board({ target, reached, onTap }: { target: number; reached: number; onTap: (n: number) => void }) {
    const minX = -170, maxX = 170, minY = -680, maxY = 80
    return (
        <svg className="ss-board" viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} style={{ left: minX, top: minY, width: maxX - minX, height: maxY - minY }}>
            <defs>
                <filter id="ss-blur" x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="7" />
                </filter>
                {/* asphalt grain showing through the paint */}
                <pattern id="ss-grain" patternUnits="userSpaceOnUse" width="130" height="130">
                    <image href={ASPHALT} width="130" height="130" />
                </pattern>
                <filter id="ss-numshadow" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="1.5" stdDeviation="1.2" floodColor="#000" floodOpacity=".35" />
                </filter>
            </defs>
            {BOARD.map((b, i) => {
                const x = b.x - SQ / 2, y = b.y - SQ / 2
                const isT = target === b.n
                return (
                    <g key={b.n} className={`ss-sqhit ${isT ? "ss-target" : ""} ${reached >= b.n ? "ss-done" : ""}`} onClick={() => isT && onTap(b.n)} role={isT ? "button" : undefined} aria-label={isT ? `Hop to ${b.n}` : undefined}>
                        <rect className="ss-glow" x={x - 4} y={y - 4} width={SQ + 8} height={SQ + 8} />
                        <rect className="ss-fill" x={x + 15} y={y + 15} width={SQ - 30} height={SQ - 30} fill={b.color} style={{ transitionDelay: `${0.25 + i * 0.1}s` }} />
                        <rect className="ss-out" pathLength={1} x={x + 3.5} y={y + 3.5} width={SQ - 7} height={SQ - 7} style={{ animationDelay: `${i * 0.1}s` }} />
                        <text className="ss-num" x={b.x} y={b.y + (b.n === 10 ? 16 : 20)} textAnchor="middle" filter="url(#ss-numshadow)" style={{ transitionDelay: `${0.35 + i * 0.1}s`, fontSize: b.n === 10 ? 44 : 56 }}>
                            {b.n}
                        </text>
                        <rect className="ss-grainov" x={x} y={y} width={SQ} height={SQ} fill="url(#ss-grain)" style={{ mixBlendMode: "multiply", transitionDelay: `${0.25 + i * 0.1}s` }} pointerEvents="none" />
                        {/* bigger invisible tap area */}
                        <rect x={x - 22} y={y - 22} width={SQ + 44} height={SQ + 44} fill="transparent" />
                    </g>
                )
            })}
        </svg>
    )
}

function Speaker() {
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9v6h4l5 4V5L8 9H4z" fill="#111" />
            <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="#111" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
    )
}

// ---------------------------------------------------------------- the game
type Phase = "waiting" | "landing" | "ready" | "question" | "solved" | "hopping" | "finale"

function Game({ startSignal, voice }: { startSignal: number; voice: Voice }) {
    const ref = useRef<HTMLDivElement>(null)
    const [landed, setLanded] = useState(false)
    const [chalk, setChalk] = useState(false)
    const [phase, setPhase] = useState<Phase>("waiting")
    const [manifest, setManifest] = useState<Manifest | null>(null)
    const [round, setRound] = useState(0)
    const [n, setN] = useState(1) // commandment being asked / square being earned
    const [at, setAt] = useState(0) // square Tenny stands on (0 = start)
    const [tAction, setTAction] = useState<TennyAction>("hidden")
    const [bmMuted, setBmMuted] = useState(false)
    const camDur = useRef(1000)
    const [tKey, setTKey] = useState(0)
    const [order, setOrder] = useState<("correct" | "wrong")[]>(["correct", "wrong"])
    const qRef = useRef(0) // which question is up
    const [wrongPicked, setWrongPicked] = useState(false)
    const [rightPicked, setRightPicked] = useState(false)
    const [reading, setReading] = useState<string>("")
    const [talking, setTalking] = useState(false)
    const pendingStart = useRef(false)
    const introsHeard = useRef<Set<number>>(new Set())
    const reduced = useReducedMotion()

    const phaseRef = useRef<Phase>("waiting")
    phaseRef.current = phase
    const act = useCallback((a: TennyAction) => {
        setTAction(a)
        setTKey((k) => k + 1)
    }, [])

    useEffect(() => {
        cdnFetch(`${GAME}/vo/manifest.json`).then((r) => r.json()).then(setManifest).catch(() => {})
        const r = parseInt(localStorage.getItem(ROUND_KEY) || "0", 10)
        setRound(isNaN(r) ? 0 : r % 4)
    }, [])

    // the page "lands": blacktop slides up, chalk draws, Tenny drops from the sky
    useEffect(() => {
        const el = ref.current
        if (!el) return
        const io = new IntersectionObserver(
            (ents) => {
                if (ents.some((e) => e.isIntersecting && e.intersectionRatio > 0.35)) {
                    io.disconnect()
                    setLanded(true)
                    setTimeout(() => setChalk(true), reduced ? 0 : 700)
                    // Tenny is already on the blacktop, waving, while the chalk draws
                    act("wave")
                    setPhase("ready")
                }
            },
            { threshold: [0, 0.35, 0.6] }
        )
        io.observe(el)
        return () => io.disconnect()
    }, [act, reduced])

    // the yellow button at the top asks us to start
    useEffect(() => {
        if (!startSignal) return
        ref.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" })
        if (phaseRef.current === "ready" && manifest) setTimeout(() => phaseRef.current === "ready" && begin(), 700)
        else if (phaseRef.current === "waiting" || phaseRef.current === "landing") pendingStart.current = true
    }, [startSignal, reduced])
    useEffect(() => {
        if (phase === "ready" && pendingStart.current && manifest) {
            pendingStart.current = false
            begin()
        }
    }, [phase, manifest])

    const C = manifest?.commandments[n - 1]
    const V = VERSIONS[round]
    const S = C?.scenarios[V]

    const ask = (num: number) => {
        const cm = manifest?.commandments[num - 1]
        if (!cm) return
        const sc = cm.scenarios[V]
        qRef.current++
        const ord: ("correct" | "wrong")[] = Math.random() < 0.5 ? ["correct", "wrong"] : ["wrong", "correct"]
        setOrder(ord)
        setWrongPicked(false)
        setRightPicked(false)
        setPhase("question")
        act("thinking")
        // preload the next question's pictures
        if (num < 10) ["situation", "choice-correct", "choice-wrong"].forEach((k) => (new Image().src = scene(num + 1, V, k)))
        const withIntro = cm.intro && !introsHeard.current.has(num)
        if (withIntro) introsHeard.current.add(num)
        setTalking(true)
        voice
            .play([
                { src: vo(cm.title), gap: 150 },
                { src: vo(cm.verse), gap: 250 },
                ...(withIntro ? [{ src: vo(cm.intro), gap: 250 }] : []),
                { src: vo(sc.prompt), gap: 250, onStart: () => setReading("") },
                { src: vo(ord[0] === "correct" ? sc.choiceCorrect : sc.choiceWrong), gap: 350, onStart: () => setReading(ord[0]) },
                { src: vo(ord[1] === "correct" ? sc.choiceCorrect : sc.choiceWrong), onStart: () => setReading(ord[1]) },
            ])
            .finally(() => {
                setReading("")
                setTalking(false)
            })
    }

    const begin = () => {
        track("game_start", { round: round + 1 })
        voice.unlock()
        setN(1)
        setAt(0)
        ask(1)
    }

    const replay = () => {
        if (!C || !S) return
        setTalking(true)
        voice
            .play([
                { src: vo(S.prompt), gap: 250, onStart: () => setReading("") },
                { src: vo(order[0] === "correct" ? S.choiceCorrect : S.choiceWrong), gap: 350, onStart: () => setReading(order[0]) },
                { src: vo(order[1] === "correct" ? S.choiceCorrect : S.choiceWrong), onStart: () => setReading(order[1]) },
            ])
            .finally(() => {
                setReading("")
                setTalking(false)
            })
    }
    const sayChoice = (k: "correct" | "wrong") => {
        if (!S) return
        setTalking(true)
        voice.play([{ src: vo(k === "correct" ? S.choiceCorrect : S.choiceWrong), onStart: () => setReading(k) }]).finally(() => {
            setReading("")
            setTalking(false)
        })
    }

    const pick = (k: "correct" | "wrong") => {
        if (!C || !manifest || rightPicked) return
        track("answer", { n, v: V, correct: k === "correct" })
        voice.stop()
        setReading("")
        if (k === "wrong") {
            sfx("buzz", 0.55)
            setWrongPicked(true)
            act("oops")
            const w = manifest.wrongAnswer[Math.floor(Math.random() * manifest.wrongAnswer.length)]
            setTalking(true)
            setTimeout(() => voice.play([{ src: vo(w) }]).finally(() => setTalking(false)), 450)
            return
        }
        sfx("ding", 0.75)
        setRightPicked(true)
        act("cheer")
        setTalking(true)
        const q = qRef.current // a later question is never moved along by this one's line or timer
        setTimeout(() => {
            if (qRef.current !== q) return
            voice
                .play([{ src: vo(C.correct), gap: 300 }, ...(C.reassurance ? [{ src: vo(C.reassurance) }] : [])])
                .then((done) => {
                    setTalking(false)
                    if (!done || qRef.current !== q) return
                    setPhase((p) => (p === "question" ? "solved" : p))
                })
        }, 650)
        // let kids hop right away if they don't want to wait for Big Mama
        setTimeout(() => qRef.current === q && setPhase((p) => (p === "question" ? "solved" : p)), 2600)
    }

    const hopTo = (sq: number) => {
        if (phase !== "solved" || sq !== n) return
        voice.stop()
        setTalking(false)
        setPhase("hopping")
        const clip = HOP_FOR_SQUARE[sq - 1]
        const [t0, t1] = AIR[clip] || [0.3, 1.3]
        act(clip)
        // the camera glides while his feet are off the ground
        setTimeout(() => {
            camDur.current = reduced ? 1 : Math.max(500, (t1 - t0) * 1000)
            setAt(sq)
        }, reduced ? 0 : t0 * 1000)
        setTimeout(() => {
            camDur.current = 1000
            if (sq === 10) {
                track("game_complete", { round: round + 1 })
                setPhase("finale")
                act("finale")
                fireTympleConfetti()
                sfx("ding-double", 0.8)
                const next = (round + 1) % 4
                localStorage.setItem(ROUND_KEY, String(next))
                return
            }
            setN(sq + 1)
            ask(sq + 1)
        }, reduced ? 300 : (t1 + 0.5) * 1000)
    }

    const onTennyDone = (a: TennyAction) => {
        if (a === "drop") {
            act("idle")
            if (phaseRef.current === "landing") setPhase("ready")
        } else if (a === "oops" || a === "cheer") act(phaseRef.current === "question" ? "thinking" : "idle")
    }

    const toggleBigMama = () => {
        const m = !bmMuted
        setBmMuted(m)
        voice.setMuted(m)
        track("voice_mute", { muted: m })
    }

    const goBack = () => {
        voice.stop()
        setTalking(false)
        setReading("")
        window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })
    }

    const playAgain = (nextRound: boolean) => {
        track("game_start", { round: (nextRound ? (round + 1) % 4 : round) + 1, again: true })
        voice.unlock()
        const r = nextRound ? (round + 1) % 4 : round
        setRound(r)
        localStorage.setItem(ROUND_KEY, String(r))
        setAt(0)
        setN(1)
        act("idle")
        setTimeout(() => {
            const cm = manifest?.commandments[0]
            if (!cm) return
            // re-run ask with the new round's version
            const sc = cm.scenarios[VERSIONS[r]]
            qRef.current++
            const ord: ("correct" | "wrong")[] = Math.random() < 0.5 ? ["correct", "wrong"] : ["wrong", "correct"]
            setOrder(ord)
            setWrongPicked(false)
            setRightPicked(false)
            setPhase("question")
            act("idle")
            setTalking(true)
            voice
                .play([
                    { src: vo(cm.title), gap: 150 },
                    { src: vo(cm.verse), gap: 250 },
                    { src: vo(sc.prompt), gap: 250 },
                    { src: vo(ord[0] === "correct" ? sc.choiceCorrect : sc.choiceWrong), gap: 350, onStart: () => setReading(ord[0]) },
                    { src: vo(ord[1] === "correct" ? sc.choiceCorrect : sc.choiceWrong), onStart: () => setReading(ord[1]) },
                ])
                .finally(() => {
                    setReading("")
                    setTalking(false)
                })
        }, 900)
    }

    // camera: put the square Tenny stands on at the anchor point, and creep forward as he climbs
    const spot = at === 0 ? START : BOARD[at - 1]
    const isPhone = typeof window !== "undefined" && window.innerWidth < 760
    const target: Cam = { z: (isPhone ? 1.0 : 1.35) + at * 0.08, sx: spot.x, sy: spot.y }
    const camRef = useRef<Cam>(target)
    const planeRef = useRef<HTMLDivElement>(null)
    const groundRef = useRef<HTMLCanvasElement>(null)
    const stageRef = useRef<HTMLDivElement>(null)
    const anchorRef = useRef<HTMLDivElement>(null)
    const texRef = useRef<HTMLImageElement | null>(null)
    const draw = useCallback(() => {
        const cv = groundRef.current, st = stageRef.current, an = anchorRef.current
        if (planeRef.current) planeRef.current.style.transform = planeCss(camRef.current)
        if (!cv || !st || !an) return
        const sr = st.getBoundingClientRect(), ar = an.getBoundingClientRect()
        const po = getComputedStyle(st).perspectiveOrigin.split(" ").map(parseFloat)
        paintGround(cv, texRef.current, camRef.current, po[0], po[1], ar.top - sr.top)
    }, [])
    useEffect(() => {
        const im = new Image()
        im.crossOrigin = "anonymous"
        im.onload = () => draw()
        im.src = ASPHALT
        texRef.current = im
        const onR = () => draw()
        window.addEventListener("resize", onR)
        const ro = new ResizeObserver(onR)
        if (stageRef.current) ro.observe(stageRef.current)
        draw()
        return () => {
            window.removeEventListener("resize", onR)
            ro.disconnect()
        }
    }, [draw])
    useEffect(() => draw(), [landed, draw])
    // glide the camera to the new square (board and ground move together)
    useEffect(() => {
        const from = { ...camRef.current }
        const to = target
        if (from.z === to.z && from.sx === to.sx && from.sy === to.sy) return draw()
        const dur = reduced ? 1 : camDur.current
        const t0 = performance.now()
        let raf = 0
        const step = (now: number) => {
            const p = Math.min(1, (now - t0) / dur)
            const e = ease(p)
            camRef.current = { z: from.z + (to.z - from.z) * e, sx: from.sx + (to.sx - from.sx) * e, sy: from.sy + (to.sy - from.sy) * e }
            draw()
            if (p < 1) raf = requestAnimationFrame(step)
        }
        raf = requestAnimationFrame(step)
        return () => cancelAnimationFrame(raf)
    }, [target.z, target.sx, target.sy, draw, reduced])
    const boardColor = BOARD[(n - 1) % 10].color

    return (
        <section ref={ref} className={`ss-game ${landed ? "ss-land" : ""} ${chalk ? "ss-chalk" : ""}`} aria-label="Hop to It, Tenny! game">
            <div className="ss-ground" />
            <canvas ref={groundRef} className="ss-groundcv" aria-hidden="true" />
            <div className="ss-stage" ref={stageRef}>
                <div className="ss-anchor" ref={anchorRef}>
                    <div className="ss-plane" ref={planeRef} style={{ transform: planeCss(camRef.current) }}>
                        <Board target={phase === "solved" ? n : -1} reached={at} onTap={hopTo} />
                    </div>
                </div>
            </div>
            <TennyClips action={tAction} actionKey={tKey} onDone={onTennyDone} tappable={phase === "ready" || phase === "solved"} onTap={() => (phase === "ready" ? begin() : hopTo(n))} />

            <button className="ss-gbtn ss-gback" onClick={goBack} aria-label="Back to the top">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button className={`ss-gbtn ss-gsound ${bmMuted ? "ss-off" : ""}`} onClick={toggleBigMama} aria-label={bmMuted ? "Turn Big Mama back on" : "Pause Big Mama"} title={bmMuted ? "Sound on" : "Sound off"}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none" />
                    {bmMuted ? <path d="M16.5 9.5l5 5m0-5l-5 5" /> : (<><path d="M16 8.5a5 5 0 0 1 0 7" /><path d="M18.5 6a8.5 8.5 0 0 1 0 12" /></>)}
                </svg>
            </button>

            {phase === "ready" && <div className="ss-pill ss-pill-side ss-glass">Tap Tenny to play!</div>}

            {C && S && (phase === "question" || (phase === "hopping" && false)) && (
                <div className="ss-panel ss-glass" role="dialog" aria-label={`Commandment ${n}`}>
                    <div className="ss-qhead">
                        <div className="ss-badge" style={{ background: boardColor }}>{n}</div>
                        <div>
                            <div className="ss-qtitle">{C.name}</div>
                            <div className="ss-qverse">{C.verse.text}</div>
                        </div>
                        <button className={`ss-mama ${talking && !bmMuted ? "ss-talking" : ""}`} onClick={() => (bmMuted ? toggleBigMama() : replay())} aria-label={bmMuted ? "Turn Big Mama back on" : "Hear Big Mama read it again"}>
                            <img src={`${WEEK}/art/big-mama-sound-button.webp`} alt="" />
                        </button>
                    </div>
                    <p className="ss-prompt">
                        <em>{S.name}</em>
                        {S.prompt.text}
                    </p>
                    <div className="ss-qgrid">
                        <div className="ss-situ">
                            <div className="ss-pic">
                                <img src={scene(n, V, "situation")} alt="" />
                            </div>
                        </div>
                        {order.map((k, i) => {
                            const clip = k === "correct" ? S.choiceCorrect : S.choiceWrong
                            const cls = [
                                "ss-choice",
                                reading === k ? "ss-reading" : "",
                                k === "wrong" && wrongPicked ? "ss-wrong" : "",
                                k === "correct" && rightPicked ? "ss-right" : "",
                            ].join(" ")
                            return (
                                <React.Fragment key={k}>
                                    {i === 1 && <div className="ss-or">Or…</div>}
                                    <button className={cls} disabled={(k === "wrong" && wrongPicked) || rightPicked} onClick={() => pick(k)}>
                                        <div className="ss-pic">
                                            <img src={scene(n, V, k === "correct" ? "choice-correct" : "choice-wrong")} alt="" />
                                        </div>
                                        <span>{clip.text}</span>
                                        <i
                                            className="ss-spk"
                                            role="button"
                                            aria-label="Hear this answer"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                sayChoice(k)
                                            }}
                                        >
                                            <Speaker />
                                        </i>
                                    </button>
                                </React.Fragment>
                            )
                        })}
                    </div>
                </div>
            )}

            {phase === "solved" && (
                <div className="ss-pill ss-glass" key={`pill-${n}`}>
                    {n === 10 ? "Last one! Tap the glowing 10 (or Tenny) to hop!" : `Yay! Tap the glowing ${n} (or Tenny) to hop!`}
                </div>
            )}

            {phase === "finale" && (
                <div className="ss-finale ss-glass">
                    <h3>You hopped all ten!</h3>
                    <p>Tenny says thank you for helping him choose God's way. Round {round + 1} of 4 is done!</p>
                    <div className="ss-row">
                        <button className="ss-btn2" onClick={() => playAgain(true)}>
                            Play Round {((round + 1) % 4) + 1}
                        </button>
                        <button className="ss-btn2 ss-ghost" onClick={() => playAgain(false)}>
                            Play this round again
                        </button>
                    </div>
                </div>
            )}

            {(phase === "question" || phase === "solved" || phase === "hopping") && (
                <div className="ss-round ss-glass">Round {round + 1} of 4</div>
            )}
        </section>
    )
}

// ---------------------------------------------------------------- page
/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight auto
 */
export default function SundaySchool() {
    // In the Framer editor, show a still placeholder (the real page uses fixed full-screen layers)
    if (RenderTarget.current() === RenderTarget.canvas || RenderTarget.current() === RenderTarget.thumbnail) {
        return (
            <div style={{ width: "100%", minHeight: 900, background: `url(${SKY_IMG}) center/cover`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 24, fontFamily: "Inter, sans-serif", color: "#fff" }}>
                <img src={`${CDN}/brand/logo.png`} alt="Sunday School" style={{ width: "min(640px, 80%)" }} />
                <div style={{ background: "rgba(13,20,36,.5)", padding: "12px 20px", borderRadius: 14, fontSize: 18 }}>Sunday School page: preview or publish to see it live (login, video, game, notebook)</div>
            </div>
        )
    }
    return <SundaySchoolPage />
}

function SundayLogin() {
    const [email, setEmail] = useState("")
    const [sending, setSending] = useState(false)
    const [sent, setSent] = useState(false)
    const [err, setErr] = useState("")
    // an expired or already-used email link comes back as #error=...&error_description=...: say so, then clear it
    useEffect(() => {
        try {
            const h = new URLSearchParams(location.hash.replace(/^#/, "") || location.search)
            const d = h.get("error_description") || h.get("error")
            if (d) {
                setErr(/expired|invalid/i.test(d) ? "That sign-in link has expired or was already used. Enter your email to get a new one." : d.replace(/\+/g, " "))
                history.replaceState(null, "", location.pathname)
            }
        } catch {}
    }, [])
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    const send = async () => {
        if (!valid || sending) return
        const client = sb()
        if (!client?.auth) return setErr("Please try again in a moment.")
        setSending(true)
        setErr("")
        try {
            await sendSignInLink(email.trim())
            track("login_request")
            setSent(true)
        } catch (e: any) {
            setErr(e.message || "Please try again in a moment.")
        }
        setSending(false)
    }
    return (
        <div className="ss-login" style={{ ["--cloud" as any]: cssUrl(`${FIELD_TRIP_BASE}ui/simple-cloud-wide.webp`) }}>
            <style>{CLOUD_CSS}</style>
            {/* the landing page's live logo: the letter cards pop in, swell under the pointer and wave now and then */}
            <div className="ss-login-logo">
                <Logo />
            </div>
            <div className="ss-login-card">
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <label htmlFor="ss-email">Email</label>
                    <div className="ss-login-field">
                        <input
                            id="ss-email"
                            type="email"
                            autoComplete="email"
                            placeholder="you@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && send()}
                        />
                        {valid && (
                            <svg style={{ position: "absolute", right: 0 }} width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                <circle cx="12" cy="12" r="10" stroke="#2E7D32" strokeWidth="1.8" />
                                <path d="M7.5 12.5l3 3 6-6" stroke="#2E7D32" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        )}
                    </div>
                </div>
                <button type="button" className="ss-tile ss-yellow ss-login-go" onClick={send} disabled={sending}>
                    <Roll>{sending ? "Sending..." : "Let’s Go!"}</Roll>
                </button>
                {sent && (
                    <p className="ss-login-msg" role="status">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2E7D32" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="5" width="18" height="14" rx="2.5" />
                            <path d="M4 7l8 6 8-6" />
                        </svg>
                        <span>
                            Check your inbox or spam folder at <b>{email.trim()}</b> for your sign-in link.{" "}
                            <button type="button" className="ss-login-again" onClick={() => (setSent(false), setEmail(""))}>
                                Use a different email
                            </button>
                        </span>
                    </p>
                )}
                {err && <p className="ss-login-err">{err}</p>}
            </div>
        </div>
    )
}

/** The sky loop: paused while the tab is hidden, so it never decodes in the background. */
function SkyVideo() {
    const ref = React.useRef<HTMLVideoElement | null>(null)
    useEffect(() => {
        const f = () => {
            const v = ref.current
            if (!v) return
            if (document.hidden) v.pause()
            else v.play().catch(() => {})
        }
        document.addEventListener("visibilitychange", f)
        return () => document.removeEventListener("visibilitychange", f)
    }, [])
    return (
        <video ref={ref} autoPlay muted loop playsInline preload="auto" poster={SKY_IMG}>
            <source src={SKY_WEBM} type="video/webm" />
            <source src={SKY_MP4} type="video/mp4" />
        </video>
    )
}
function MyWave({ base, a, name }: { base: string; a: any; name: string }) {
    const m = useAvatarManifest(base)
    return <WavingPuppet base={base} m={m} a={a} label={`${name} waving, holding the game controller`} />
}

const BOARD_STICKERS = [
    { id: "tenny", label: "Tenny", src: `${WEEK}/art/stickers/sticker-tenny.webp`, w: 0.244 },
    { id: "feed-the-village", label: "Feed the Village", src: `${FIELD_TRIP_BASE}halo/sticker-feed-the-village.webp`, w: 0.26 },
    { id: "all-66-books", label: "All 66 Books", src: `${FIELD_TRIP_BASE}halo/sticker-all-66-books.webp`, w: 0.3 },
]

// The /sunday page only has a desktop layout in Framer, so Framer tells phones the page is 1440px wide and the
// browser shrinks the whole thing to about a quarter (tiny buttons and words). This page is one full-screen
// component that lays itself out for any screen, so ask for the real device width (and the notch/toolbar safe areas).
function useDeviceViewport() {
    useLayoutEffect(() => {
        let m = document.querySelector('meta[name="viewport"]') as HTMLMetaElement | null
        const made = !m
        if (!m) {
            m = document.createElement("meta")
            m.name = "viewport"
            document.head.appendChild(m)
        }
        const was = m.getAttribute("content")
        m.setAttribute("content", "width=device-width, initial-scale=1, viewport-fit=cover")
        return () => {
            if (made) m!.remove()
            else if (was !== null) m!.setAttribute("content", was)
        }
    }, [])
}

function SundaySchoolPage() {
    useDeviceViewport()
    useCdn() // a CDN file that needed its fallback re-renders the page with it
    useFonts()
    const session = useSession()
    const voice = useMemo(() => new Voice(), [])
    const [startSignal, setStartSignal] = useState(0)
    const [nbOpen, setNbOpen] = useState(false)
    const [nbOrigin, setNbOrigin] = useState<DOMRect | null>(null)
    const [tripOpen, setTripOpen] = useState(false)
    const [in3d, setIn3d] = useState(false) // decided after mount; goes off if this device can't show the 3D world
    useEffect(() => setIn3d(world3dOn()), [])
    // "Hop with Tenny!": we fall through the sky, so the page drops away upward (the sky stays; FieldTrip's clouds
    // rise from below), and floats back down into place on the way home
    const [fall, setFall] = useState<"" | "ss-falling" | "ss-back">("")
    const openTrip = (goTo: "chicago" | null) => {
        track("field_trip_open")
        setTripGoTo(goTo)
        if (!reduceMotion) setFall("ss-falling")
        setTripOpen(true)
    }
    const [tripGoTo, setTripGoTo] = useState<"chicago" | null>(null)
    const who = usePlayer()
    const reduceMotion = useReducedMotion()
    const [choose, setChoose] = useState(0)
    const [meOpen, setMeOpen] = useState(false)
    const [gateOpen, setGateOpen] = useState(true)
    const inside = session === "in"
    useEffect(() => {
        if (session !== "loading") track("page_view", { logged_in: session === "in" }, true)
    }, [session])
    useEffect(() => startVisitClock(), [])
    const openNotebook =(from: DOMRect | null) => {
        track("notebook_open")
        setNbOrigin(from)
        setNbOpen(true)
    }
    const closeNotebook = useCallback(() => setNbOpen(false), [])

    useEffect(() => () => voice.stop(), [voice])

    return (
        <div className={`ss-root ${inside ? "ss-in" : ""} ${fall}`}>
            <style>{CSS}</style>
            <Portal>
                <div className="ss-bg" aria-hidden="true">
                    {session === "out" ? (
                        <img src={SKY_BLUR} alt="" className="ss-bg-blur" />
                    ) : (
                        <>
                            <img src={SKY_IMG} alt="" />
                            {!reduceMotion && <SkyVideo />}
                        </>
                    )}
                </div>
            </Portal>

            {/* on body, not in .ss-root: during the field trip the page has fallen off-screen, and Edit Profile opens from inside the trip */}
            {session !== "loading" && (
                <Portal>
                    <FamilyGate base={FIELD_TRIP_BASE} signedIn={session === "in"} onSignInScreen={<SundayLogin />} mustChoose={choose} onOpen={setGateOpen} />
                </Portal>
            )}
            {inside && !gateOpen && !meOpen && <ProfileChip base={FIELD_TRIP_BASE} onOpenProfile={() => setMeOpen(true)} onSwitch={() => setChoose((c) => c + 1)} />}
            {meOpen && !gateOpen && (
                <div style={{ position: "fixed", inset: 0, zIndex: 2147482950 }}>
                    <HaloBoard
                        base={FIELD_TRIP_BASE}
                        stickers={BOARD_STICKERS}
                        onClose={() => setMeOpen(false)}
                        hopSrc={HOP_PIN}
                        onHop={() => {
                            setMeOpen(false)
                            voice.unlock()
                            if (fieldTripOn()) openTrip("chicago")
                            else setStartSignal((s) => s + 1)
                        }}
                    />
                </div>
            )}

            {inside && !gateOpen && (
                <>
                    <GenesisScene
                        base={GENESIS_BASE}
                        tennyClips={CLIPS}
                        notebookSrc={`${WEEK}/art/notebook-cover.webp`}
                        skyImg={SKY_IMG}
                        logo={<Logo />}
                        tennyAvatar={playerAvatar(who) ? <MyWave base={FIELD_TRIP_BASE} a={playerAvatar(who)} name={playerName(who)} /> : undefined}
                        onHop={() => {
                            voice.unlock()
                            if (fieldTripOn()) openTrip(null)
                            else setStartSignal((s) => s + 1)
                        }}
                        onLesson={openNotebook}
                        onTrack={track}
                    />

                    {!fieldTripOn() && <Game startSignal={startSignal} voice={voice} />}
                    <Notebook open={nbOpen} onClose={closeNotebook} origin={nbOrigin} />
                </>
            )}
            {/* stays mounted while a family window (Edit Profile) covers it, so the trip picks up where it was */}
            {inside && in3d && (
                <World3D
                    src={WORLD_3D}
                    base={FIELD_TRIP_BASE}
                    open={tripOpen}
                    goTo={tripGoTo}
                    game={{ game: GAME, clips: CLIPS, bigMama: `${WEEK}/art/big-mama-sound-button.webp`, stickers: BOARD_STICKERS, hopPin: HOP_PIN }}
                    onExit={() => (setTripOpen(false), setTripGoTo(null), setFall((f) => (f ? "ss-back" : "")))}
                    onFail={() => setIn3d(false)}
                    onTrack={(e, d) => track(`ft_${e}`, d)}
                />
            )}
            {inside && !in3d && (
                <FieldTrip
                    base={FIELD_TRIP_BASE}
                    open={tripOpen}
                    preview={!!(window as any).__SS_FIELD_TRIP_PREVIEW}
                    onExit={() => (setTripOpen(false), setTripGoTo(null), setFall((f) => (f ? "ss-back" : "")))}
                    goTo={tripGoTo}
                    game={{
                        game: GAME,
                        clips: CLIPS,
                        bigMama: `${WEEK}/art/big-mama-sound-button.webp`,
                        stickers: BOARD_STICKERS,
                        hopPin: HOP_PIN,
                    }}
                    music={fieldTripMusic()}
                    onTrack={(e, d) => track(`ft_${e}`, d)}
                />
            )}
        </div>
    )
}
