// Sunday School landing page (tymple.com/sunday)
// Login gate (same magic link as tymple.com), logo with bouncing "school" letter cards,
// this week's video, "Hop to It, Tenny!" hopscotch game and the lesson notebook.
// Assets: github.com/tymple/sunday-school (served by jsDelivr, pinned to a commit).
import * as React from "react"
import { useEffect, useMemo, useRef, useState, useCallback } from "react"
import { createPortal } from "react-dom"
import { RenderTarget } from "framer"
import { SpecularButton } from "../Auth/MagicLogin.tsx"
import StickerPeel from "./StickerPeel.tsx"
import PaperCrumple from "./PaperCrumple.tsx"

// ---------------------------------------------------------------- settings
const CDN = "https://cdn.jsdelivr.net/gh/tymple/sunday-school@7ec5e28"
const WEEK = `${CDN}/ten-commandments`
const GAME = `${WEEK}/game`
const ASPHALT = "https://cdn.jsdelivr.net/gh/tymple/sunday-school@055fd9e/ten-commandments/game/ground/asphalt-512.webp"
const YOUTUBE_ID = "MheHPCtmi7g" // placeholder video until the real release is up
const LESSON_PDF = `${WEEK}/lesson/ten-commandments-lesson-placeholder.pdf`
const SONG = "https://cdn.jsdelivr.net/gh/tymple/sunday-school@dca2374/brand/music/sunday-school-song.mp3"
const TENNY_WAVE = `https://cdn.jsdelivr.net/gh/tymple/sunday-school@807c76d/ten-commandments/game/tenny/tenny-wave`
const LESSON_FILENAME = "Sunday School - Ten Commandments Lesson.pdf"
const REDIRECT = "https://tymple.com/sunday"
const SKY_IMG = "https://framerusercontent.com/images/NaNYRgsOuHTA9dCzrF0Hvn1RUA.jpg"
const SKY_VIDEO = "https://framerusercontent.com/assets/ciVjgfNGgOz1aqdbNl3R4SlD0U.mp4"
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

// ---------------------------------------------------------------- confetti (same as the rest of tymple.com)
const TYMPLE_CONFETTI_CODE = `U2FsdGVkX19nWlRiQ5M/sOL/y3Efq+PCSOYhQubYFJhXIbtjy4zMlvqSLFPVpWf1toRbLmNND6kRSRWBJjrZuOw6JxmZSzjC2HIzULChJW268dBFPgpCZ/aF4MGBCqHi37S1nuVrp8lLMDbQiP3ZoSg4bsvoipa6q+RCQd4PKvRCREWdCzmS9e3dz691LY8DWonLDdSIbTgmTTY8sCP4QJve0DxcDDRwNizuUXhdm+RNKYhkZfHmB/1BxrRyhWOn+a40BlT7pp/8Pnzon4DWf6cj1BLvTv4VEzsLK/9IOQv0cajHHA9reY4pXXC1pYnS8aBnCRRb4t5YCrLj3IhluTX70HnCtn7BH/AXLqshV//uNVDNe0mB6R0NKTqoueWsntE175kqqq+yrYQHauNT+LIrnSLDngPssmsH0z8v+Qz/EeKdmcquVPmVQr+xNMhTikrMv/zX9zRSI43iLksZddEQYsqppfYeT2AEqaqJsQlHjH3X1ZJP3O+CZaXr5B/3i6KVOjHj/KqF1cgVX+Gd24bCRlQjUMxEgr9CGoGu1kyFD9rf+g+6kpvXznz85u+62c+ZhTd1OnH7WYOKu2cD5Zt+FVEEEtOfT4sFg7AK2EswZrCGfaif0XwPiC2pWGTmZCyxz1XQv90lPn1KyYcgKdNsGPPoa2yC2QIpiBz67jkw1VwZLDiob9kva9ZCbrDehnW817q1utqA/f6y9B1ws4kPlQPv+WlD9TvbjpHz+x5kFmQXYIhca/NlZyTRNJYDbPE4T/N/Cq8Y56rErtKV4YeLYMKoybflCLvZM/4psq4Q6tI8OlYGElydfJO6aFnH`
function fireTympleConfetti() {
    try {
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
        document.querySelectorAll('script[data-tymple-confetti="sunday"]').forEach((e) => e.remove())
        const s = document.createElement("script")
        s.src = `https://run.confettipage.com/here.js?t=${Date.now()}`
        s.setAttribute("data-confetticode", TYMPLE_CONFETTI_CODE)
        s.setAttribute("data-tymple-confetti", "sunday")
        document.body.appendChild(s)
    } catch {}
}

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
function deviceKind() {
    const w = window.innerWidth
    const touch = (navigator.maxTouchPoints || 0) > 0
    return w < 600 ? "phone" : touch && w < 1100 ? "tablet" : "desktop"
}
const tracked = new Set<string>()
function track(event: string, detail: Record<string, any> = {}, once = false) {
    try {
        if (once) {
            if (tracked.has(event)) return
            tracked.add(event)
        }
        const sb = (window as any).supabase
        if (!sb?.from) return
        sb.from("sunday_events")
            .insert({ session_id: sessionId(), event, detail, device: deviceKind() })
            .then(() => {}, () => {})
    } catch {}
}

// ---------------------------------------------------------------- shared helpers
function useFonts() {
    useEffect(() => {
        if (document.getElementById("ss-fonts")) return
        const l = document.createElement("link")
        l.id = "ss-fonts"
        l.rel = "stylesheet"
        l.href = "https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Gochi+Hand&family=Patrick+Hand&display=swap"
        document.head.appendChild(l)
    }, [])
}

function useSession() {
    const [state, setState] = useState<"loading" | "in" | "out">("loading")
    useEffect(() => {
        let unsub: any = null
        let tries = 0
        let stop = false
        const attach = () => {
            const sb = (window as any).supabase
            if (!sb?.auth) {
                if (tries++ < 50 && !stop) setTimeout(attach, 100)
                else setState("out")
                return
            }
            sb.auth.getSession().then(({ data }: any) => !stop && setState(data?.session ? "in" : "out"))
            const r = sb.auth.onAuthStateChange((_e: string, s: any) => !stop && setState(s ? "in" : "out"))
            unsub = r?.data?.subscription
        }
        attach()
        return () => {
            stop = true
            unsub?.unsubscribe?.()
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
            this.el = new Audio()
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
        const a = new Audio(`${GAME}/sfx/${name}.mp3`)
        a.volume = volume
        a.play().catch(() => {})
    } catch {}
}

// ---------------------------------------------------------------- styles
const CSS = `
.ss-root{position:relative;width:100%;min-height:100vh;font-family:Fredoka,"Patrick Hand",system-ui,sans-serif;color:#fff;overflow-x:clip;-webkit-tap-highlight-color:transparent}
.ss-root.ss-in, .ss-root.ss-in *{cursor:${PENCIL}}
.ss-bg{position:fixed;inset:0;z-index:0;pointer-events:none;background:#7fb7e6}
.ss-bg img,.ss-bg video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ss-bg.ss-blur{filter:blur(14px) saturate(1.05);transform:scale(1.06)}
.ss-login{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(14px,3vh,28px);padding:20px;font-family:Inter,system-ui,sans-serif}
.ss-login-logo{width:min(380px,78vw);filter:drop-shadow(0 10px 22px rgba(10,30,70,.35));animation:ssSunIn .8s cubic-bezier(.2,1.4,.4,1) both}
.ss-login-card{position:relative;box-sizing:border-box;width:min(380px,92vw);padding:28px 28px 26px;border-radius:26px;background:rgba(9,17,34,.66);backdrop-filter:blur(22px) saturate(1.3);-webkit-backdrop-filter:blur(22px) saturate(1.3);border:1px solid rgba(255,255,255,.22);box-shadow:0 24px 60px rgba(6,18,44,.35);display:flex;flex-direction:column;gap:20px}
.ss-login-card label{color:rgba(255,255,255,.92);font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase}
.ss-login-field{position:relative;display:flex;align-items:center}
.ss-login-card input{width:100%;padding:10px 40px 10px 0;border:none;border-bottom:1.5px solid rgba(255,255,255,.55);font:500 18px/1.3 Inter,system-ui,sans-serif;font-style:italic;outline:none;background:transparent;color:#fff;box-sizing:border-box;transition:border-color .2s}
.ss-login-card input::placeholder{color:rgba(255,255,255,.72);opacity:1}
.ss-login-card input:focus{border-bottom-color:#D7F49A}
.ss-login-card input:-webkit-autofill{-webkit-text-fill-color:#fff !important;-webkit-box-shadow:0 0 0 1000px transparent inset !important;transition:background-color 600000s 0s !important}
.ss-login-msg{margin:0;padding:11px 14px;border-radius:14px;background:rgba(215,244,154,.14);color:#EAFBC6;font-size:15px;font-weight:600;display:flex;gap:10px;align-items:center}
.ss-login-err{margin:0;color:#FFD0D0;font-size:14px}
@media (max-width:600px){
 .ss-login{gap:22px;padding:16px}
 .ss-login-logo{width:88vw}
 .ss-login-card{width:92vw;padding:30px 24px 28px;gap:24px;border-radius:28px}
 .ss-login-card label{font-size:15px}
 .ss-login-card input{font-size:21px;padding:12px 40px 12px 0}
 .ss-login-card .specular-button{font-size:22px !important;padding:20px 14px !important}
 .ss-login-msg{font-size:17px}
}
.ss-music{position:fixed;right:clamp(12px,2vw,22px);top:clamp(12px,2vw,22px);z-index:60;width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,255,255,.4);background:rgba(13,20,36,.45);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:grid;place-items:center;color:#fff;box-shadow:0 6px 18px rgba(0,0,0,.2);transition:transform .2s}
.ss-music:hover{transform:scale(1.08)}
.ss-music svg{width:24px;height:24px}
.ss-music.ss-on svg .ss-wave{animation:ssWaveIcon 1.2s ease-in-out infinite;transform-origin:center}
@keyframes ssWaveIcon{0%,100%{opacity:.5}50%{opacity:1}}
.ss-wrap{--logoW:min(520px,80vw,38vh);--gap:clamp(12px,2.2vh,26px);position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;min-height:100vh;min-height:100svh;padding:clamp(14px,2.4vh,30px) 16px 40px;gap:var(--gap)}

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
.ss-feature{width:min(820px,46vw,calc((100vh - var(--logoW) * 0.5604 - 150px) * 1.7778 + 30px));width:min(820px,46vw,calc((100svh - var(--logoW) * 0.5604 - 150px) * 1.7778 + 30px));padding:clamp(10px,1.4vh,18px)}
.ss-feature-head{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;padding:0 6px 10px}
.ss-chip{font:600 12px/1 Fredoka,sans-serif;letter-spacing:.12em;text-transform:uppercase;background:#FFE14A;color:#3a2a00;padding:7px 11px;border-radius:999px}
.ss-feature h2{margin:0;font:700 clamp(22px,3vw,32px)/1.1 Fredoka,sans-serif;text-shadow:0 2px 10px rgba(0,0,0,.25)}
.ss-feature-sub{font:500 15px/1.2 Fredoka,sans-serif;opacity:.8}
.ss-video{position:relative;width:100%;aspect-ratio:16/9;border-radius:18px;overflow:hidden;background:#000}
.ss-video iframe{position:absolute;inset:0;width:100%;height:100%;border:0}

/* action row */
.ss-mainrow{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:clamp(10px,2vw,34px);width:min(1500px,98vw)}
.ss-mainrow .ss-feature{justify-self:center}
.ss-tplay{justify-self:end;position:relative;border:0;background:none;padding:0;cursor:pointer;color:inherit;font:inherit}
.ss-tplay-frame{--th:clamp(255px,min(39vh,27vw),480px);position:relative;display:block;height:var(--th);width:calc(var(--th) * 1.0625);overflow:hidden;filter:drop-shadow(0 10px 14px rgba(20,40,80,.28));transition:transform .3s cubic-bezier(.2,1.6,.4,1)}
.ss-tplay-frame video{position:absolute;height:calc(var(--th) * 1.625);width:auto;left:calc(var(--th) * -0.125);top:calc(var(--th) * -0.625)}
.ss-tplay-ring{position:absolute;left:calc(var(--th) * 0.2);top:calc(var(--th) * 0.328);width:calc(var(--th) * 0.15);height:calc(var(--th) * 0.15);transform:translate(-50%,-50%);border-radius:50%;box-shadow:0 0 0 3px rgba(255,214,60,.9),0 0 18px 6px rgba(255,190,0,.7);animation:ssRing 1.6s ease-in-out infinite;pointer-events:none}
@keyframes ssRing{0%,100%{opacity:.35;transform:translate(-50%,-50%) scale(.9)}50%{opacity:1;transform:translate(-50%,-50%) scale(1.15)}}
.ss-tplay:hover .ss-tplay-frame,.ss-tplay:focus-visible .ss-tplay-frame{transform:translateY(-4px) scale(1.04)}
.ss-cloud{position:absolute;left:12%;top:-4%;transform:translate(-10%,-60%) scale(.6);opacity:0;pointer-events:none;white-space:nowrap;background:#fff;color:#1d4f8a;font:700 clamp(17px,1.6vw,22px)/1 Fredoka,sans-serif;padding:16px 22px;border-radius:40px;box-shadow:0 10px 24px rgba(20,60,120,.25);transition:opacity .25s,transform .35s cubic-bezier(.2,1.6,.4,1);z-index:3}
.ss-cloud::before,.ss-cloud::after{content:"";position:absolute;background:#fff;border-radius:50%}
.ss-cloud::before{width:34px;height:34px;left:18px;top:-14px;box-shadow:30px -6px 0 6px #fff,62px 2px 0 -2px #fff}
.ss-cloud::after{width:14px;height:14px;left:8px;bottom:-16px;box-shadow:-8px 12px 0 -3px #fff}
.ss-tplay:hover .ss-cloud,.ss-tplay:focus-visible .ss-cloud{opacity:1;transform:translate(-10%,-60%) scale(1)}
@media (hover:none){.ss-cloud{opacity:1;transform:translate(-10%,-60%) scale(1)}}
.ss-tplay:focus{outline:none}
.ss-tplay:focus-visible{outline:3px solid #FFE14A;outline-offset:6px;border-radius:16px}
.ss-oldactions{display:flex;gap:clamp(18px,4vw,56px);align-items:center;justify-content:center;flex-wrap:wrap;width:min(980px,94vw)}
.ss-playwrap{position:relative;display:flex;align-items:flex-end;gap:0;border:0;background:none;padding:0;font:inherit;color:inherit}
.ss-playwrap video,.ss-playwrap .ss-tposter{height:clamp(120px,16vh,168px);width:auto;display:block;margin-right:-26px;position:relative;z-index:2;filter:drop-shadow(0 8px 10px rgba(20,40,80,.25));pointer-events:none}
.ss-play{position:relative;display:flex;align-items:center;gap:16px;padding:0 14px 0 46px;height:clamp(74px,9vh,88px);border-radius:999px;margin-bottom:10px;
 background:linear-gradient(180deg,#FFF07A 0%,#FFD21C 48%,#FFB800 100%);color:#5a2d00;
 box-shadow:inset 0 3px 0 rgba(255,255,255,.75),inset 0 -5px 0 rgba(214,120,0,.35),0 8px 0 #D98A00,0 18px 30px rgba(120,70,0,.32);
 transition:transform .18s cubic-bezier(.2,1.6,.4,1),box-shadow .15s;overflow:hidden;isolation:isolate}
.ss-play::before{content:"";position:absolute;left:-40%;top:0;bottom:0;width:35%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.65),transparent);transform:skewX(-18deg);animation:ssSheen 3.8s ease-in-out infinite;z-index:-1}
.ss-play b{font:700 clamp(36px,4.6vh,46px)/1 Fredoka,sans-serif;letter-spacing:.12em;text-shadow:0 2px 0 rgba(255,255,255,.6)}
.ss-play i{flex:none;width:clamp(52px,6.4vh,62px);height:clamp(52px,6.4vh,62px);border-radius:50%;display:grid;place-items:center;background:linear-gradient(180deg,#7CF08A,#2FBF4A);box-shadow:inset 0 2px 0 rgba(255,255,255,.6),0 4px 0 #1E8A33}
.ss-play i svg{width:42%;height:42%;margin-left:8%}
.ss-playwrap:hover .ss-play{transform:translateY(-3px) scale(1.04)}
.ss-playwrap:hover .ss-play i{animation:ssPulse .9s ease-in-out infinite}
.ss-playwrap:active .ss-play{transform:translateY(6px);box-shadow:inset 0 3px 0 rgba(255,255,255,.75),0 2px 0 #D98A00,0 8px 16px rgba(120,70,0,.3)}
@keyframes ssSheen{0%,55%{left:-40%}85%,100%{left:120%}}
@keyframes ssPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}
@keyframes ssBob{0%,100%{translate:0 0}50%{translate:0 -6px}}
@keyframes ssWave{0%,100%{rotate:-6deg}50%{rotate:6deg}}
.ss-nbbtn{position:relative;border:0;background:none;padding:0;display:flex;flex-direction:column;align-items:center;gap:10px;color:#fff;font:600 17px/1 Fredoka,sans-serif}
.ss-mainrow .ss-nbbtn{justify-self:start}
.ss-nbbtn img{width:clamp(180px,26vh,320px);display:block;filter:drop-shadow(0 12px 18px rgba(10,25,60,.35));transition:transform .35s cubic-bezier(.2,1.6,.4,1),filter .35s}
.ss-nbbtn:hover img{transform:rotate(-9deg) translateY(-4px) scale(1.06);filter:drop-shadow(0 18px 22px rgba(10,25,60,.4))}
.ss-nbbtn span{text-shadow:0 2px 8px rgba(0,0,0,.35)}
.ss-nbbtn:focus,.ss-playwrap:focus{outline:none}
.ss-nbbtn:focus-visible,.ss-playwrap:focus-visible{outline:3px solid #FFE14A;outline-offset:6px;border-radius:12px}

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
.ss-cover-f img{width:100%;height:100%;object-fit:fill;display:block}
.ss-cover-b{transform:rotateY(180deg);background:#161616}
.ss-lesson-title{position:absolute;left:11%;right:0;text-align:center;font:400 32px/1 "Gochi Hand","Patrick Hand",cursive;color:#151515;pointer-events:none;z-index:3;transition:opacity .2s}
.ss-dl{position:absolute;left:50%;top:54%;transform:translate(-50%,-50%) rotate(-4deg);width:74%;aspect-ratio:1.45;display:flex;align-items:center;justify-content:center;text-decoration:none;z-index:4;transition:opacity .2s}
.ss-dl svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.ss-dl svg path{fill:none;stroke:#F4B400;stroke-width:5;stroke-linecap:round;transition:filter .3s,stroke .3s;stroke-dasharray:1;stroke-dashoffset:1;animation:ssCircle .9s .55s ease-out forwards}
@keyframes ssCircle{to{stroke-dashoffset:0}}
.ss-dl b{position:relative;font:400 clamp(30px,5.4vw,66px)/.98 "Gochi Hand","Patrick Hand",cursive;color:#F4B400;-webkit-text-stroke:1.5px #3a2a00;paint-order:stroke fill;text-align:center;transition:text-shadow .3s,transform .3s}
.ss-dl:hover b,.ss-dl:focus-visible b{text-shadow:0 0 10px rgba(255,214,60,.95),0 0 26px rgba(255,196,0,.85),0 0 48px rgba(255,180,0,.6);transform:scale(1.04)}
.ss-dl:hover svg path,.ss-dl:focus-visible svg path{stroke:#FFC81F;filter:drop-shadow(0 0 6px rgba(255,214,60,1)) drop-shadow(0 0 16px rgba(255,190,0,.9))}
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
@keyframes ssShadowIn{0%,55%{opacity:0;transform:translateX(-50%) scale(.3)}62%,100%{opacity:1;transform:translateX(-50%) scale(1)}}
@keyframes ssIdle{0%,100%{transform:translateY(0) rotate(0)}25%{transform:translateY(-3%) rotate(-2deg)}50%{transform:translateY(0) scale(1.02,.98)}75%{transform:translateY(-3%) rotate(2deg)}}
@keyframes ssHop{0%{transform:none}14%{transform:scale(1.12,.84)}50%{transform:translateY(-55%) scale(.94,1.08) rotate(-4deg)}84%{transform:translateY(0) scale(1.14,.84)}100%{transform:none}}
@keyframes ssTwirl{0%{transform:none}14%{transform:scale(1.1,.86)}50%{transform:translateY(-62%) rotateY(180deg)}84%{transform:translateY(0) rotateY(360deg) scale(1.12,.86)}100%{transform:rotateY(360deg)}}
@keyframes ssSkip{0%{transform:none}20%{transform:translateY(-28%) rotate(10deg)}40%{transform:translateY(0) rotate(0) scale(1.06,.94)}62%{transform:translateY(-42%) rotate(-10deg)}86%{transform:translateY(0) scale(1.1,.88)}100%{transform:none}}
@keyframes ssStar{0%{transform:none}14%{transform:scale(1.14,.82)}50%{transform:translateY(-60%) scale(1.18,1.12)}84%{transform:translateY(0) scale(1.12,.86)}100%{transform:none}}
@keyframes ssShadowHop{0%,100%{transform:translateX(-50%) scale(1);opacity:1}50%{transform:translateX(-50%) scale(.55);opacity:.5}}
@keyframes ssCheer{0%,100%{transform:none}30%{transform:translateY(-22%) rotate(-6deg)}60%{transform:translateY(0) scale(1.08,.92)}80%{transform:translateY(-8%) rotate(5deg)}}
@keyframes ssOops{0%,100%{transform:none}20%{transform:rotate(-9deg)}40%{transform:rotate(8deg)}60%{transform:rotate(-6deg)}80%{transform:rotate(3deg)}}
@keyframes ssFinale{0%,100%{transform:none}25%{transform:translateY(-30%) rotate(-8deg) scale(1.05)}50%{transform:translateY(0) scale(1.1,.9)}75%{transform:translateY(-30%) rotate(8deg) rotateY(180deg)}}

.ss-panel{--ph:clamp(66px,calc(50vh - 300px),165px);position:absolute;left:50%;top:clamp(12px,2vw,22px);transform:translateX(-50%);width:min(1060px,calc(100vw - 150px));max-height:calc(50% - 34px);overflow:auto;padding:clamp(10px,1.4vw,16px) clamp(12px,1.6vw,20px);z-index:6;transition:opacity .35s,transform .35s;scrollbar-width:thin}
.ss-panel.ss-hide{opacity:0;transform:translate(-50%,-30px);pointer-events:none}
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
.ss-round{position:absolute;right:clamp(10px,2vw,24px);bottom:clamp(10px,2vh,22px);z-index:6;font:600 14px/1 Fredoka,sans-serif;padding:10px 14px;border-radius:999px}
.ss-gbtn{position:absolute;top:clamp(12px,2vw,22px);z-index:8;width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,255,255,.4);background:rgba(13,20,36,.45);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:grid;place-items:center;color:#fff;box-shadow:0 6px 18px rgba(0,0,0,.2);transition:transform .2s;padding:0}
.ss-gbtn:hover{transform:scale(1.08)}
.ss-gbtn svg{width:24px;height:24px}
.ss-gback{left:clamp(12px,2vw,22px)}
.ss-gsound{right:clamp(12px,2vw,22px)}
.ss-gsound.ss-off{background:rgba(160,40,40,.55)}
.ss-oldstart{position:absolute;left:50%;top:30%;transform:translate(-50%,-50%);z-index:7;border:0;border-radius:999px;padding:20px 40px;background:linear-gradient(180deg,#7CF08A,#2FBF4A);color:#063d14;font:700 clamp(24px,3vw,34px)/1 Fredoka,sans-serif;box-shadow:0 8px 0 #1E8A33,0 18px 30px rgba(0,60,20,.35);animation:ssPop .5s both, ssBob 2.4s 0.5s ease-in-out infinite}
.ss-finale{position:absolute;left:50%;top:clamp(20px,6vh,60px);transform:translateX(-50%);z-index:7;padding:24px 30px;text-align:center;width:min(560px,92vw);animation:ssPop .6s both}
.ss-finale h3{margin:0 0 6px;font:700 clamp(26px,3.4vw,40px)/1.05 Fredoka,sans-serif}
.ss-finale p{margin:0 0 18px;font:500 17px/1.35 Fredoka,sans-serif;opacity:.9}
.ss-finale .ss-row{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
.ss-btn2{border:0;border-radius:999px;padding:14px 22px;font:700 18px/1 Fredoka,sans-serif;background:#FFE14A;color:#3a2a00;box-shadow:0 5px 0 #D9A400}
.ss-btn2.ss-ghost{background:rgba(255,255,255,.18);color:#fff;box-shadow:inset 0 0 0 2px rgba(255,255,255,.5)}
.ss-confetti{position:absolute;inset:0;pointer-events:none;z-index:5;overflow:hidden}
.ss-confetti i{position:absolute;top:-4%;width:10px;height:16px;border-radius:2px;animation:ssFall linear forwards}
@keyframes ssFall{to{transform:translateY(115vh) rotate(720deg)}}
.ss-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}

@media (max-width:760px){
 .ss-mainrow{grid-template-columns:1fr;justify-items:center;gap:22px}
 .ss-mainrow .ss-feature{order:1;width:94vw}
 .ss-mainrow .ss-nbbtn{order:2;justify-self:center}
 .ss-nbbtn img{width:min(56vw,260px)}
 .ss-tplay{order:3;justify-self:center}
 .ss-tplay-frame{--th:min(88vw,440px)}
 .ss-cloud{left:56%;top:6%;font-size:16px;padding:12px 16px}
 .ss-tplay{margin-top:26px}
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
@media (prefers-reduced-motion: reduce){
 .ss-play::before,.ss-startbtn,.ss-tplay-ring{animation:none}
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
                    <div className="ss-spot" style={{ WebkitMaskImage: `url(${c.src})`, maskImage: `url(${c.src})` } as any} />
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
    { src: "sticker-10.webp", w: 0.4, x: -0.21, y: -0.32, rot: -3, peel: 135, finish: "gloss" },
    { src: "sticker-tenny.webp", w: 0.49, x: 0.18, y: -0.03, rot: 4, peel: 200, finish: "matte" },
    { src: "sticker-commandments.webp", w: 0.83, x: 0.01, y: 0.39, rot: -3, peel: 45, finish: "holo" },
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
                    <div className={`ss-nb-spread ${opened ? "ss-spread-open" : ""}`} />
                    <div className="ss-nb-pages" style={{ ["--line" as any]: `${line || 20}px` }}>
                        <div ref={setLeft} className="ss-page ss-page-l" style={{ opacity: opened ? 1 : 0 }}>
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
                        <div className="ss-page ss-page-r" style={{ ["--line" as any]: `${line || 20}px` }}>
                            {paper && size.w > 0 && (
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
                            )}
                            <div ref={titleRef} className="ss-lesson-title" style={{ opacity: held ? 0 : 1, fontSize: line * 1.7, top: line * 3.2 - line * 1.7 * 0.84 + nudge.t }}>Lesson</div>
                            <a
                                className="ss-dl"
                                href={LESSON_PDF}
                                download={LESSON_FILENAME}
                                target="_blank"
                                rel="noopener"
                                style={{ opacity: held ? 0 : 1, pointerEvents: held ? "none" : "auto" }}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                    // cross-origin files ignore the download attribute, so fetch it as a blob
                                    e.preventDefault()
                                    track("lesson_download")
                                    fetch(LESSON_PDF)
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
                                        })
                                        .catch(() => window.open(LESSON_PDF, "_blank"))
                                }}
                            >
                                <svg viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true">
                                    <path pathLength={1} d="M150 14 C 236 10, 292 52, 290 104 C 288 158, 222 190, 146 188 C 66 186, 10 152, 12 100 C 14 52, 70 16, 160 18 C 196 20, 226 28, 246 40" />
                                </svg>
                                <b>Download<br />Lesson</b>
                            </a>
                            <div ref={hintRef} className="ss-crumple-hint" style={{ opacity: held ? 0 : 1, fontSize: line * 0.82, top: line * 20.2 - line * 0.82 * 0.8 + nudge.h }}>psst… press and hold the paper</div>
                        </div>
                    </div>
                    <div className={`ss-cover ${flip ? "ss-flip" : ""}`} style={{ visibility: coverGone ? "hidden" : "visible" }}>
                        <div className="ss-cover-f">
                            <img src={`${WEEK}/art/notebook-cover.webp`} alt="" />
                        </div>
                        <div className="ss-cover-b">
                            <div className="ss-page ss-cover-page" style={{ ["--line" as any]: `${line || 20}px` }}>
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
    const [wrongPicked, setWrongPicked] = useState(false)
    const [rightPicked, setRightPicked] = useState(false)
    const [reading, setReading] = useState<string>("")
    const [talking, setTalking] = useState(false)
    const [confetti, setConfetti] = useState(0)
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
        fetch(`${GAME}/vo/manifest.json`).then((r) => r.json()).then(setManifest).catch(() => {})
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
        setTimeout(() => {
            voice
                .play([{ src: vo(C.correct), gap: 300 }, ...(C.reassurance ? [{ src: vo(C.reassurance) }] : [])])
                .then((done) => {
                    setTalking(false)
                    if (!done) return
                    setPhase("solved")
                })
        }, 650)
        // let kids hop right away if they don't want to wait for Big Mama
        setTimeout(() => setPhase((p) => (p === "question" ? "solved" : p)), 2600)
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

    const confettiPieces = useMemo(() => {
        if (!confetti) return []
        const cols = ["#FFE14A", "#2DBE4E", "#1E9BE9", "#F2463C", "#F05BB5", "#8E44C8", "#F7B500"]
        return Array.from({ length: 90 }, (_, i) => ({
            left: Math.random() * 100,
            delay: Math.random() * 0.8,
            dur: 2.4 + Math.random() * 2,
            color: cols[i % cols.length],
            rot: Math.random() * 360,
        }))
    }, [confetti])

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

            {phase === "ready" && <div className="ss-pill ss-glass">Tap Tenny to play!</div>}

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

            {confettiPieces.length > 0 && (
                <div className="ss-confetti" key={confetti}>
                    {confettiPieces.map((p, i) => (
                        <i key={i} style={{ left: `${p.left}%`, background: p.color, animationDuration: `${p.dur}s`, animationDelay: `${p.delay}s`, transform: `rotate(${p.rot}deg)` }} />
                    ))}
                </div>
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
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    const send = async () => {
        if (!valid || sending) return
        const sb = (window as any).supabase
        if (!sb?.auth) return setErr("Please try again in a moment.")
        setSending(true)
        setErr("")
        const inApp = typeof navigator !== "undefined" && navigator.userAgent.includes("TympleMobile")
        const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: inApp ? "tymple://auth/callback" : REDIRECT } })
        setSending(false)
        if (error) setErr(error.message)
        else {
            track("login_request")
            setSent(true)
        }
    }
    return (
        <div className="ss-login">
            <img className="ss-login-logo" src={`${CDN}/brand/logo.png`} alt="Sunday School" />
            <div className="ss-login-card">
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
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
                                <circle cx="12" cy="12" r="10" stroke="#D7F49A" strokeWidth="1.8" />
                                <path d="M7.5 12.5l3 3 6-6" stroke="#D7F49A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        )}
                    </div>
                </div>
                <SpecularButton
                    onClick={send}
                    radius={14}
                    lineColor="#ffffff"
                    baseColor="#8a94a6"
                    thickness={2.6}
                    intensity={1.4}
                    shineSize={14}
                    glow={1.3}
                    idleIntensity={0.5}
                    tintOpacity={0}
                    style={{ width: "100%", padding: "15px 14px", borderRadius: 14, border: "none", backgroundColor: "rgba(255,255,255,.06)", color: "white", fontSize: 18, fontWeight: 700, letterSpacing: "0.02em", cursor: "pointer", fontFamily: "Inter, sans-serif", fontStyle: "italic", boxShadow: "none", display: "block", lineHeight: "normal" }}
                >
                    {sending ? "Sending..." : "I need Sunday!"}
                </SpecularButton>
                {sent && (
                    <p className="ss-login-msg" role="status">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D7F49A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="5" width="18" height="14" rx="2.5" />
                            <path d="M4 7l8 6 8-6" />
                        </svg>
                        Check your email to continue
                    </p>
                )}
                {err && <p className="ss-login-err">{err}</p>}
            </div>
        </div>
    )
}

function SundaySchoolPage() {
    useFonts()
    const session = useSession()
    const voice = useMemo(() => new Voice(), [])
    const [startSignal, setStartSignal] = useState(0)
    const [nbOpen, setNbOpen] = useState(false)
    const [nbOrigin, setNbOrigin] = useState<DOMRect | null>(null)
    const nbBtn = useRef<HTMLButtonElement>(null)
    const inside = session === "in"
    useEffect(() => {
        if (session !== "loading") track("page_view", { logged_in: session === "in" }, true)
    }, [session])
    useEffect(() => {
        if (!inside) return
        const onMsg = (e: MessageEvent) => {
            if (typeof e.origin !== "string" || !e.origin.includes("youtube.com")) return
            let d: any = e.data
            try {
                if (typeof d === "string") d = JSON.parse(d)
            } catch {
                return
            }
            const st = d?.event === "onStateChange" ? d.info : d?.event === "infoDelivery" ? d.info?.playerState : undefined
            if (st === 1) track("video_play", {}, true)
        }
        const onBlur = () =>
            setTimeout(() => {
                const el = document.activeElement
                if (el && el.tagName === "IFRAME" && el.closest(".ss-video")) track("video_play", {}, true)
            }, 0)
        window.addEventListener("message", onMsg)
        window.addEventListener("blur", onBlur)
        return () => {
            window.removeEventListener("message", onMsg)
            window.removeEventListener("blur", onBlur)
        }
    }, [inside])

    const openNotebook = () => {
        track("notebook_open")
        setNbOrigin(nbBtn.current?.getBoundingClientRect() || null)
        setNbOpen(true)
    }
    const closeNotebook = useCallback(() => setNbOpen(false), [])

    useEffect(() => () => voice.stop(), [voice])

    return (
        <div className={`ss-root ${inside ? "ss-in" : ""}`}>
            <style>{CSS}</style>
            <Portal>
                <div className={`ss-bg ${session === "out" ? "ss-blur" : ""}`} aria-hidden="true">
                    <img src={SKY_IMG} alt="" />
                    <video src={SKY_VIDEO} autoPlay muted loop playsInline poster={SKY_IMG} />
                </div>
            </Portal>

            {session === "out" && <SundayLogin />}

            {inside && (
                <>
                    <div className="ss-wrap">
                        <Logo />

                        <div className="ss-mainrow">
                            <button
                                className="ss-tplay"
                                aria-label="Play Hop to It, Tenny!"
                                onClick={() => {
                                    voice.unlock()
                                    setStartSignal((s) => s + 1)
                                }}
                            >
                                <span className="ss-tplay-frame">
                                    <video autoPlay muted loop playsInline poster={`${CLIPS}/controller-first.webp`} aria-hidden="true">
                                        <source src={`${CLIPS}/controller.mov`} type='video/quicktime; codecs="hvc1"' />
                                        <source src={`${CLIPS}/controller.webm`} type="video/webm" />
                                    </video>
                                    <i className="ss-tplay-ring" aria-hidden="true" />
                                </span>
                                <span className="ss-cloud" aria-hidden="true">Hop with Tenny!</span>
                            </button>
                            <section className="ss-feature ss-glass" aria-label="This week's release">
                            <div className="ss-feature-head">
                                <span className="ss-chip">This week</span>
                                <h2>The Ten Commandments</h2>
                                <span className="ss-feature-sub">Music video</span>
                            </div>
                            <div className="ss-video">
                                <iframe
                                    src={`https://www.youtube.com/embed/${YOUTUBE_ID}?rel=0&playsinline=1&enablejsapi=1${typeof window !== "undefined" ? `&origin=${encodeURIComponent(window.location.origin)}` : ""}`}
                                    onLoad={(e) => {
                                        // ask the player to send its play/pause events (counted on the admin page)
                                        const w = (e.currentTarget as HTMLIFrameElement).contentWindow
                                        const hello = () => w?.postMessage(JSON.stringify({ event: "listening", id: "ss-yt", channel: "widget" }), "*")
                                        hello()
                                        setTimeout(hello, 800)
                                        setTimeout(() => w?.postMessage(JSON.stringify({ event: "command", func: "addEventListener", args: ["onStateChange"], id: "ss-yt", channel: "widget" }), "*"), 1000)
                                    }}
                                    title="The Ten Commandments music video"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                    referrerPolicy="strict-origin-when-cross-origin"
                                    allowFullScreen
                                />
                            </div>
                        </section>
                            <button ref={nbBtn} className="ss-nbbtn" onClick={openNotebook} aria-label="Open the lesson notebook">
                                <img src={`${WEEK}/art/notebook-cover.webp`} alt="" />
                                <span>Lesson Plan</span>
                            </button>
                        </div>
                    </div>

                    <Game startSignal={startSignal} voice={voice} />
                    <Notebook open={nbOpen} onClose={closeNotebook} origin={nbOrigin} />
                </>
            )}
        </div>
    )
}
