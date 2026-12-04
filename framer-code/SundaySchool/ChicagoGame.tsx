// Chicago: "Hop with Tenny" in the courtyard (Field Trip phase 3).
// Same content and rules as the original "Hop to It, Tenny!" game: Big Mama's voice-over, the ten commandments,
// rounds A–D (scenario versions), the illustrated situation and two illustrated choices, gentle retry on a wrong
// answer, Tenny's keyed clips. New: the courtyard plate, the painted board is the progress tracker (gray until
// passed), the question sits on a cotton cloud. Each round finished for the first time earns 1 Halo Point; finishing
// all four rounds earns the Tenny sticker. Playing again always starts the next round not yet finished.
import * as React from "react"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { activeChild, earnsOnServer, grantReward, playerKey, syncFieldTrip, syncProgress, mamaSay, mamaReact, mamaStop, busSfx } from "./Family.tsx"
import { cdnFetch, cssUrl, rescueMedia } from "./Avatar.tsx"

// ---------------------------------------------------------------- data (same files as the original game)
type Clip = { file: string; text: string; seconds?: number }
type Scenario = { name: string; prompt: Clip; choiceCorrect: Clip; choiceWrong: Clip }
type Commandment = { number: number; id: string; name: string; title: Clip; verse: Clip; correct: Clip; intro?: Clip; reassurance?: Clip; scenarios: Record<string, Scenario> }
type Manifest = { commandments: Commandment[]; wrongAnswer: Clip[] }
const VERSIONS = ["A", "B", "C", "D"]
const ROUND_KEY = "ss-tc-round" // shared with the original game, so a child's round carries over
const PROGRESS_KEY = "ss-ft-progress"

// Tenny clips: every clip shares one 420x520 canvas with his feet at (210, 490)
const HOP_FOR_SQUARE = ["hop-bunny", "hop-skip", "hop-star", "hop-twirl", "hop-scissor", "hop-onefoot", "hop-heelclick", "hop-tuck", "hop-bunny", "hop-ballet"]
const AIR: Record<string, [number, number]> = {
    "hop-bunny": [1.42, 2.42], "hop-skip": [1.33, 2.67], "hop-star": [1.33, 2.83], "hop-twirl": [1.17, 2.83], "hop-scissor": [1.08, 2.33],
    "hop-onefoot": [1.2, 2.4], "hop-heelclick": [1.0, 2.5], "hop-tuck": [1.0, 2.17], "hop-ballet": [1.33, 2.92],
}
const CLIP_NAMES = ["idle", "thinking", "wave", "cheer", "oops", ...Array.from(new Set(HOP_FOR_SQUARE))]
const LOOPING = new Set(["idle", "thinking", "wave", "finale"])
const clipOf = (a: string) => (a === "finale" ? "cheer" : a)

// ---------------------------------------------------------------- the courtyard plate (1536x864) and its painted board
export const PLATE = { w: 1536, h: 864 }
// board units (100 per square, 1 at the origin, 10 at y = -600) -> plate px; fitted to the painted squares (max error 3 px)
const HB = [1.02522188, -0.7232216, 868.86993156, 0.10245605, 0.08969785, 643.83505067, 2.691e-5, -0.0004708, 1]
const toPlate = (x: number, y: number) => {
    const w = HB[6] * x + HB[7] * y + HB[8]
    return { x: (HB[0] * x + HB[1] * y + HB[2]) / w, y: (HB[3] * x + HB[4] * y + HB[5]) / w }
}
// how big things are at a board point, relative to square 1 (for Tenny's size as he hops back)
const depthScale = (x: number, y: number) => {
    const a = toPlate(x - 20, y), b = toPlate(x + 20, y)
    const a1 = toPlate(-20, 0), b1 = toPlate(20, 0)
    return Math.hypot(b.x - a.x, b.y - a.y) / Math.hypot(b1.x - a1.x, b1.y - a1.y)
}
const BOARD_MATRIX = `matrix3d(${HB[0]},${HB[3]},0,${HB[6]},${HB[1]},${HB[4]},0,${HB[7]},0,0,1,0,${HB[2]},${HB[5]},0,${HB[8]})`
const SQUARES: { n: number; x: number; y: number; color: string }[] = [
    { n: 1, x: 0, y: 0, color: "#2DBE4E" },
    { n: 2, x: -50, y: -100, color: "#1E9BE9" },
    { n: 3, x: 50, y: -100, color: "#F2463C" },
    { n: 4, x: 0, y: -200, color: "#F05BB5" },
    { n: 5, x: -50, y: -300, color: "#F7C600" },
    { n: 6, x: 50, y: -300, color: "#8E44C8" },
    { n: 7, x: 0, y: -400, color: "#2DBE4E" },
    { n: 8, x: -50, y: -500, color: "#F2463C" },
    { n: 9, x: 50, y: -500, color: "#1E9BE9" },
    { n: 10, x: 0, y: -600, color: "#F7C600" },
]
const START = { x: -118, y: 18 } // beside square 1
const TENNY_H = 262 // plate px from his head to his feet at square 1's depth
const TENNY_SCALE = TENNY_H / 265 // Tenny stands about 265 px tall inside his 420x520 clip canvas
// the approved bus (passenger side, heading right) parked on the black road, all wheels off the courtyard
const BUS = { src: "bus/side-right.webp", x: -14, bottom: 752, w: 452 }

// ---------------------------------------------------------------- voice (one track at a time; muted = paused)
// ---------------------------------------------------------------- confetti (same as the rest of tymple.com)
const TYMPLE_CONFETTI_CODE = `U2FsdGVkX19nWlRiQ5M/sOL/y3Efq+PCSOYhQubYFJhXIbtjy4zMlvqSLFPVpWf1toRbLmNND6kRSRWBJjrZuOw6JxmZSzjC2HIzULChJW268dBFPgpCZ/aF4MGBCqHi37S1nuVrp8lLMDbQiP3ZoSg4bsvoipa6q+RCQd4PKvRCREWdCzmS9e3dz691LY8DWonLDdSIbTgmTTY8sCP4QJve0DxcDDRwNizuUXhdm+RNKYhkZfHmB/1BxrRyhWOn+a40BlT7pp/8Pnzon4DWf6cj1BLvTv4VEzsLK/9IOQv0cajHHA9reY4pXXC1pYnS8aBnCRRb4t5YCrLj3IhluTX70HnCtn7BH/AXLqshV//uNVDNe0mB6R0NKTqoueWsntE175kqqq+yrYQHauNT+LIrnSLDngPssmsH0z8v+Qz/EeKdmcquVPmVQr+xNMhTikrMv/zX9zRSI43iLksZddEQYsqppfYeT2AEqaqJsQlHjH3X1ZJP3O+CZaXr5B/3i6KVOjHj/KqF1cgVX+Gd24bCRlQjUMxEgr9CGoGu1kyFD9rf+g+6kpvXznz85u+62c+ZhTd1OnH7WYOKu2cD5Zt+FVEEEtOfT4sFg7AK2EswZrCGfaif0XwPiC2pWGTmZCyxz1XQv90lPn1KyYcgKdNsGPPoa2yC2QIpiBz67jkw1VwZLDiob9kva9ZCbrDehnW817q1utqA/f6y9B1ws4kPlQPv+WlD9TvbjpHz+x5kFmQXYIhca/NlZyTRNJYDbPE4T/N/Cq8Y56rErtKV4YeLYMKoybflCLvZM/4psq4Q6tI8OlYGElydfJO6aFnH`
export function fireTympleConfetti() {
    try {
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
        if (!/(^|\.)tymple\.com$/.test(location.hostname)) return // the confetti code is licensed to tymple.com only (elsewhere it shows a notice)
        document.querySelectorAll('script[data-tymple-confetti="sunday"]').forEach((e) => e.remove())
        const s = document.createElement("script")
        s.src = `https://run.confettipage.com/here.js?t=${Date.now()}`
        s.setAttribute("data-confetticode", TYMPLE_CONFETTI_CODE)
        s.setAttribute("data-tymple-confetti", "sunday")
        document.body.appendChild(s)
    } catch {}
}

class Voice {
    el: HTMLAudioElement | null = null
    token = 0
    muted = false
    waiters: (() => void)[] = []
    setMuted(m: boolean) {
        this.muted = m
        if (m) this.el?.pause()
        else {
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
    unlock(src: string) {
        const a = this.ensure()
        a.muted = true
        a.src = src
        a.play().then(() => {
            a.pause()
            a.muted = false
        }).catch(() => (a.muted = false))
    }
    stop() {
        this.token++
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
            if (this.muted) await new Promise<void>((r) => this.waiters.push(r))
            if (t !== this.token) return false
            it.onStart?.()
            const ok = await new Promise<boolean>((res) => {
                a.onended = () => res(true)
                a.onerror = () => res(true)
                a.src = it.src
                a.currentTime = 0
                if (!this.muted) a.play().catch(() => res(true))
            })
            if (!ok || t !== this.token) return false
            if (it.gap) await new Promise((r) => setTimeout(r, it.gap))
        }
        return t === this.token
    }
}

// ---------------------------------------------------------------- rewards (device-only until the server table exists)
type Progress = { halo: number; stickers: string[]; done: Record<string, { first: string; rounds: number[] }> }
export function loadProgress(): Progress {
    try {
        const p = JSON.parse(localStorage.getItem(playerKey(PROGRESS_KEY)) || "null")
        if (p && typeof p.halo === "number") return p
    } catch {}
    return { halo: 0, stickers: [], done: {} }
}
export type RoundAward = { points: number; sticker: string | null; rounds: number }
/** A round finished: 1 Halo Point the first time each round is finished, the sticker once all four are. Null on a replay. */
function completeRound(id: string, round: number, sticker: string): RoundAward | null {
    const p = loadProgress()
    const d = p.done[id] || (p.done[id] = { first: new Date().toISOString(), rounds: [] })
    if (d.rounds.includes(round)) return null
    d.rounds.push(round)
    p.halo = Math.min(100, p.halo + 1)
    let got: string | null = null
    if (d.rounds.length >= VERSIONS.length && !p.stickers.includes(sticker)) {
        p.stickers.push(sticker)
        got = sticker
    }
    try {
        localStorage.setItem(playerKey(PROGRESS_KEY), JSON.stringify(p))
    } catch {}
    return { points: 1, sticker: got, rounds: d.rounds.length }
}
/** The round to play next: the saved one, moved on past any round already finished (while some are still left). */
function nextOpenRound(from: number) {
    const done = loadProgress().done.chicago?.rounds || []
    for (let i = 0; i < VERSIONS.length; i++) {
        const r = (from + i) % VERSIONS.length
        if (!done.includes(r)) return r
    }
    return from % VERSIONS.length
}
function savedRound() {
    const r = parseInt(localStorage.getItem(playerKey(ROUND_KEY)) || "0", 10)
    return nextOpenRound(isNaN(r) ? 0 : r)
}

// ---------------------------------------------------------------- Tenny
function Tenny({ clips, action, actionKey, onDone, at, hopMs, onTap, tappable }: { clips: string; action: string; actionKey: number; onDone: (a: string) => void; at: { x: number; y: number }; hopMs: number; onTap: () => void; tappable: boolean }) {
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
    const p = toPlate(at.x, at.y)
    const s = TENNY_SCALE * depthScale(at.x, at.y)
    const cur = clipOf(action)
    return (
        <div
            className={`cg-tenny ${tappable ? "cg-tap" : ""}`}
            style={{ transform: `translate(${p.x}px, ${p.y}px) scale(${s}) translate(-210px, -490px)`, transitionDuration: `${hopMs}ms` }}
            role={tappable ? "button" : undefined}
            aria-label={tappable ? "Hop, Tenny!" : undefined}
            aria-hidden={tappable ? undefined : true}
            onClick={tappable ? onTap : undefined}
        >
            <div className="cg-tenny-shadow" />
            {CLIP_NAMES.map((n) => (
                <video
                    key={n}
                    ref={(el) => {
                        vids.current[n] = el
                    }}
                    muted
                    playsInline
                    preload="auto"
                    poster={n === "wave" ? `${clips}/wave-first.webp` : undefined}
                    style={{ opacity: n === cur ? 1 : 0 }}
                    onEnded={() => {
                        if (n === clipOf(action) && !LOOPING.has(action)) doneRef.current(action)
                    }}
                >
                    <source src={`${clips}/${n}.mov`} type='video/quicktime; codecs="hvc1"' />
                    <source src={`${clips}/${n}.webm`} type="video/webm" />
                </video>
            ))}
        </div>
    )
}

// ---------------------------------------------------------------- the painted board, now the progress tracker
function Board({ passed, target, onTap }: { passed: number; target: number; onTap: (n: number) => void }) {
    return (
        <div className="cg-board" style={{ transform: BOARD_MATRIX }}>
            <svg viewBox="-190 -700 380 820" style={{ left: -190, top: -700, width: 380, height: 820 }} aria-label={`Hopscotch board: ${passed} of 10 squares`}>
                {/* one white paint base under every square so none of the painted original shows through */}
                {SQUARES.map((q) => (
                    <rect key={`w${q.n}`} x={q.x - 61} y={q.y - 61} width={122} height={122} fill="#F4F1EA" />
                ))}
                {SQUARES.map((q, i) => {
                    const lit = passed >= q.n
                    const isT = target === q.n
                    return (
                        <g key={q.n} className={`cg-sq ${lit ? "cg-lit" : ""} ${isT ? "cg-target" : ""}`} onClick={() => isT && onTap(q.n)} role={isT ? "button" : undefined} aria-label={isT ? `Hop to ${q.n}` : undefined}>
                            <rect x={q.x - 48} y={q.y - 48} width={96} height={96} fill="#5f5d5a" />
                            <rect className="cg-fill" x={q.x - 38} y={q.y - 38} width={76} height={76} style={{ ["--c" as any]: q.color, transitionDelay: `${i * 0.03}s` }} />
                            <text x={q.x} y={q.y + (q.n === 10 ? 15 : 19)} textAnchor="middle" fontSize={q.n === 10 ? 44 : 54}>
                                {q.n}
                            </text>
                            {isT && <circle className="cg-glow" cx={q.x} cy={q.y} r={56} />}
                            <rect x={q.x - 60} y={q.y - 60} width={120} height={120} fill="transparent" />
                        </g>
                    )
                })}
            </svg>
        </div>
    )
}

function Speaker() {
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
            <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
    )
}

// ---------------------------------------------------------------- the game
type Phase = "arriving" | "start" | "question" | "solved" | "hopping" | "finale"

// How the courtyard sits on screen before a game (the school's last video ends on exactly this framing)
export function startStage(vp: { w: number; h: number }) {
    const cover = Math.max(vp.w / PLATE.w, vp.h / PLATE.h)
    if (vp.w / vp.h >= 0.9) return { s: cover, x: (vp.w - PLATE.w * cover) / 2, y: (vp.h - PLATE.h * cover) / 2 }
    // phones: centre on Tenny + the board
    const s = Math.max(cover, Math.min(vp.w / 470, (vp.h * 0.42) / 300))
    const fx = 880, fy = 520
    const x = Math.min(0, Math.max(vp.w - PLATE.w * s, vp.w / 2 - fx * s))
    const y = Math.min(0, Math.max(vp.h - PLATE.h * s, vp.h * 0.62 - fy * s))
    return { s, x, y }
}

export default function ChicagoGame({
    base,
    game,
    clips,
    bigMama,
    sound,
    quick,
    landing,
    cloudBg,
    onTrack,
    onMap,
    onSchool,
    onBoard,
    parked = false,
    PlayButton,
}: {
    base: string
    game: string // .../ten-commandments/game
    clips: string // Tenny clip folder
    bigMama: string // Big Mama portrait (sound button art)
    sound: boolean
    quick: boolean
    landing: boolean
    cloudBg: string
    onTrack?: (e: string, d?: Record<string, any>) => void
    onMap: () => void
    onBoard?: () => void // open My Stickers, where a new sticker peels onto the corkboard
    onSchool?: () => void // turn around: the Sunday School building across the road
    parked?: boolean // we came out of the school's back doors: the bus is already parked, straight to PLAY
    PlayButton: React.ComponentType<{ base: string; onClick: () => void; label?: string }>
}) {
    const vo = (c?: Clip | null) => (c ? `${game}/vo/${c.file}` : "")
    const scene = (n: number, v: string, kind: string) => `${game}/scenes/c${String(n).padStart(2, "0")}_${v}_${kind}.webp`
    const sfx = (name: string, volume = 0.7) => {
        if (!sound) return
        try {
            const a = rescueMedia(new Audio(`${game}/sfx/${name}.mp3`))
            a.volume = volume
            a.play().catch(() => {})
        } catch {}
    }
    const track = (e: string, d: Record<string, any> = {}) => onTrack?.(e, { place: "chicago", ...d })

    const voice = useMemo(() => new Voice(), [])
    useEffect(() => () => voice.stop(), [voice])
    useEffect(() => voice.setMuted(!sound), [sound, voice])

    const [manifest, setManifest] = useState<Manifest | null>(null)
    const [round, setRound] = useState(0)
    useEffect(() => {
        cdnFetch(`${game}/vo/manifest.json`).then((r) => r.json()).then(setManifest).catch(() => {})
        setRound(savedRound())
    }, [game])

    const [phase, setPhase] = useState<Phase>(quick || parked ? "start" : "arriving")
    const phaseRef = useRef(phase)
    phaseRef.current = phase
    const [n, setN] = useState(1)
    const [at, setAt] = useState(0) // square Tenny stands on (0 = beside the board)
    const [hopMs, setHopMs] = useState(0)
    const [tAction, setTAction] = useState("wave")
    const [tKey, setTKey] = useState(0)
    const act = useCallback((a: string) => {
        setTAction(a)
        setTKey((k) => k + 1)
    }, [])
    const [order, setOrder] = useState<("correct" | "wrong")[]>(["correct", "wrong"])
    const [wrongPicked, setWrongPicked] = useState(false)
    const [rightPicked, setRightPicked] = useState(false)
    const [reading, setReading] = useState("")
    const [talking, setTalking] = useState(false)
    const [award, setAward] = useState<RoundAward | null>(null)
    const [busIn, setBusIn] = useState(quick || parked)
    const introsHeard = useRef<Set<number>>(new Set())
    // which question is up: a timer or a line from an earlier question never moves a later one along
    const qRef = useRef(0)

    // Big Mama's welcome, only on a real arrival from the map (not when coming back out of the school)
    const fromMap = useRef(landing)
    useEffect(() => {
        if (landing || !fromMap.current) return
        fromMap.current = false
        const t = setTimeout(() => mamaSay(base, "chicago-arrive", { sound }), quick ? 0 : 700)
        return () => clearTimeout(t)
    }, [landing])
    // arrival: Big Mama pulls up on the road, brakes, Tenny waves; then the start screen (scene + PLAY only)
    useEffect(() => {
        if (quick || parked) return
        if (landing) return
        const a = setTimeout(() => setBusIn(true), 150)
        const b = setTimeout(() => setPhase((p) => (p === "arriving" ? "start" : p)), 2000)
        const screech = busSfx(base, "brake", { sound, delay: 1050 }) // it rocks on its brakes at 1.4 s
        return () => {
            screech()
            clearTimeout(a)
            clearTimeout(b)
        }
    }, [landing, quick])

    const V = VERSIONS[round]
    const C = manifest?.commandments[n - 1]
    const S = C?.scenarios[V]

    const ask = (num: number, r = round) => {
        const cm = manifest?.commandments[num - 1]
        if (!cm) return
        const v = VERSIONS[r]
        const sc = cm.scenarios[v]
        qRef.current++
        mamaStop() // Tenny's turn
        const ord: ("correct" | "wrong")[] = Math.random() < 0.5 ? ["correct", "wrong"] : ["wrong", "correct"]
        setOrder(ord)
        setWrongPicked(false)
        setRightPicked(false)
        setPhase("question")
        act("thinking")
        if (num < 10) ["situation", "choice-correct", "choice-wrong"].forEach((k) => (new Image().src = scene(num + 1, v, k)))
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

    const begin = (r?: number) => {
        if (!manifest) return
        if (r === undefined) {
            // from the start screen: the next round not yet finished (a sign-in may have loaded newer progress)
            r = savedRound()
            setRound(r)
        }
        track("game_start", { round: r + 1 })
        voice.unlock(`${game}/sfx/ding.mp3`)
        setAward(null)
        setN(1)
        setHopMs(0)
        setAt(0)
        ask(1, r)
    }

    const replay = () => {
        if (!S) return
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

    const hopTo = (sq: number) => {
        if (phaseRef.current !== "solved" || sq !== n) return
        voice.stop()
        setTalking(false)
        setPhase("hopping")
        const clip = HOP_FOR_SQUARE[sq - 1]
        const [t0, t1] = AIR[clip] || [0.3, 1.3]
        act(clip)
        // he travels while his feet are off the ground
        setTimeout(() => {
            setHopMs(quick ? 0 : Math.max(450, (t1 - t0) * 1000))
            setAt(sq)
        }, quick ? 0 : t0 * 1000)
        setTimeout(() => {
            setHopMs(0)
            if (sq === 10) {
                track("game_complete", { round: round + 1 })
                setPhase("finale")
                act("finale")
                fireTympleConfetti()
                sfx("ding-double", 0.8)
                const got = completeRound("chicago", round, "tenny")
                setAward(got)
                ;(async () => {
                    const heard = await mamaReact(base, "win", { sound, gapMs: 0 })
                    if (got && heard) await mamaSay(base, "school-halo", { sound }) // Halo Points went up (the sticker line plays when it's peeled onto the board)
                })()
                // a signed-in child: the server grants each round's point once, and the sticker only once it holds all four
                if (earnsOnServer() && got)
                    grantReward(`chicago_round_${round + 1}`).then(async (r) => {
                        if (r && !r.granted) setAward(null)
                        if (got.rounds >= VERSIONS.length) {
                            const s = await grantReward("chicago_all_rounds")
                            if (s && s.granted) setAward((a) => (a ? { ...a, sticker: "tenny" } : a))
                        }
                    })
                syncFieldTrip()
                const next = nextOpenRound((round + 1) % 4)
                localStorage.setItem(playerKey(ROUND_KEY), String(next))
                syncProgress("chicago", { round: next })
                return
            }
            setN(sq + 1)
            ask(sq + 1)
        }, quick ? 350 : (t1 + 0.45) * 1000)
    }

    const pick = (k: "correct" | "wrong") => {
        if (!C || !manifest || rightPicked || phaseRef.current !== "question") return
        track("answer", { n, v: V, correct: k === "correct" })
        voice.stop()
        setReading("")
        if (k === "wrong") {
            sfx("buzz", 0.5)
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
        let moved = false
        const q = qRef.current
        const goHop = () => {
            if (moved || qRef.current !== q) return
            moved = true
            setPhase("solved")
            setTimeout(() => hopToRef.current(n), quick ? 50 : 700)
        }
        setTimeout(() => {
            voice
                .play([{ src: vo(C.correct), gap: 250 }, ...(C.reassurance ? [{ src: vo(C.reassurance) }] : [])])
                .then((done) => {
                    setTalking(false)
                    if (done) goHop()
                })
        }, 600)
        // with sound off there's no line to wait for: hop after the cheer
        if (!sound) setTimeout(goHop, 1500)
        // a long line: the square lights up so they can tap it (or Tenny) to hop sooner
        else setTimeout(() => qRef.current === q && setPhase((p) => (p === "question" ? "solved" : p)), 2600)
    }
    const hopToRef = useRef(hopTo)
    hopToRef.current = hopTo

    const onTennyDone = (a: string) => {
        if (a === "oops" || a === "cheer") act(phaseRef.current === "question" ? "thinking" : "idle")
    }

    const upNext = nextOpenRound((round + 1) % 4)
    const nextRound = () => {
        const r = upNext
        setRound(r)
        localStorage.setItem(playerKey(ROUND_KEY), String(r))
        syncProgress("chicago", { round: r })
        act("idle")
        setTimeout(() => begin(r), 300)
    }

    // ------------------------------------------------ layout: fit the plate, keeping Tenny and the board in view
    const [vp, setVp] = useState({ w: 1280, h: 800 })
    useLayoutEffect(() => {
        const f = () => setVp({ w: window.innerWidth, h: window.innerHeight })
        f()
        window.addEventListener("resize", f)
        return () => window.removeEventListener("resize", f)
    }, [])
    const portrait = vp.w / vp.h < 0.9
    const asking = phase === "question" || phase === "solved"
    const playing = asking || phase === "hopping"
    const stage = useMemo(() => {
        const cover = Math.max(vp.w / PLATE.w, vp.h / PLATE.h)
        if (!portrait) {
            if (!playing) return startStage(vp)
            // in a game the question card covers the left: Tenny and the board move into the space beside it
            // (zooming in just enough that the plate still reaches every edge)
            const cardR = Math.max(14, vp.w * 0.016) + Math.min(860, vp.w * 0.56)
            const fx = 920, fy = 500 // between square 1 and square 10, Tenny's middle
            const sx = cardR + (vp.w - cardR) / 2
            const s = Math.min(cover * 1.8, Math.max(cover, sx / fx, (vp.w - sx) / (PLATE.w - fx)))
            const x = Math.min(0, Math.max(vp.w - PLATE.w * s, sx - fx * s))
            const y = Math.min(0, Math.max(vp.h - PLATE.h * s, vp.h * 0.56 - fy * s))
            return { s, x, y }
        }
        if (!playing) return startStage(vp)
        // phones: one framing for the whole game (questions, hops and all), so nothing jumps between them. Tenny's head
        // (plate y ~395) sits just under the question cloud (top 72px, 61% of the height); the plate may drop below the
        // top edge, and that strip is sky (the plate's top edge fades into it)
        // Square 1 (its near edge at plate y ~712) stays above the bottom 80px, where iPhone Safari's floating toolbar
        // sits over the page: when the strip under the cloud is too short for Tenny and the whole board, the courtyard
        // zooms out (never so far that the plate's bottom edge leaves the screen) and his head tucks under the cloud
        const sy = 72 + vp.h * 0.61 + 14
        const bar = 80
        const fit = (vp.h - bar - sy) / (712 - 395)
        const s = Math.max((bar + 4) / (PLATE.h - 712), Math.min(Math.max(cover, Math.min(vp.w / 470, (vp.h * 0.42) / 300)), fit))
        const fx = 880
        const x = Math.min(0, Math.max(vp.w - PLATE.w * s, vp.w / 2 - fx * s))
        const y = Math.max(vp.h - PLATE.h * s, Math.min(sy - 395 * s, vp.h - bar - 712 * s))
        return { s, x, y }
    }, [vp.w, vp.h, portrait, playing])

    const spot = at === 0 ? START : SQUARES[at - 1]
    const target = phase === "solved" ? n : -1
    const sq = SQUARES[(n - 1) % 10]
    // Title Case on word starts only (not after an apostrophe: "God's", not "God'S")
    const title = C ? C.title.text.replace(/(^|[\s-])(\w)/g, (_m, a, c) => a + c.toUpperCase()) : ""

    return (
        <div className={`cg-root ${portrait ? "cg-portrait" : ""} ${playing ? "cg-playing" : ""}`} style={{ ["--cloud" as any]: cloudBg, ["--sct" as any]: cssUrl(`${base}ui/simple-cloud-tall.webp`) }}>
            <style>{CSS}</style>
            <div className={`cg-stage ${landing ? "cg-landing" : ""}`} style={{ width: PLATE.w, height: PLATE.h, transform: `translate(${stage.x}px, ${stage.y}px) scale(${stage.s})` }}>
                <img className="cg-plate" src={`${base}scenes/chicago-courtyard.webp`} alt="Chicago: a brick courtyard with a hopscotch board in front of a red brick church" draggable={false} />
                <Board passed={at} target={target} onTap={hopTo} />
                <div className={`cg-bus ${busIn ? "cg-bus-in" : ""} ${quick || parked ? "cg-noanim" : ""}`} style={{ left: BUS.x, top: BUS.bottom, width: BUS.w }}>
                    <div className="cg-bus-body">
                        <img src={`${base}${BUS.src}`} alt="Big Mama’s Sunday School bus" draggable={false} />
                    </div>
                    <span className="cg-exhaust" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                    </span>
                </div>
                <Tenny clips={clips} action={tAction} actionKey={tKey} onDone={onTennyDone} at={spot} hopMs={hopMs} tappable={phase === "solved"} onTap={() => hopTo(n)} />
            </div>

            {phase === "start" && (
                <div className="cg-start">
                    <PlayButton base={base} onClick={() => begin()} />
                </div>
            )}
            {phase === "start" && onSchool && (
                <button type="button" className="cg-school" onClick={onSchool}>
                    Visit the school ›
                </button>
            )}

            {C && S && phase === "question" && (
                <div className="cg-q" role="dialog" aria-label={`Commandment ${n}: ${title}`}>
                    <div className="cg-q-cloud" />
                    <div className="cg-q-in">
                        <div className="cg-q-head">
                            <span className="cg-badge" style={{ background: sq.color }}>
                                {n}
                            </span>
                            <div className="cg-q-titles">
                                <h2>{title}</h2>
                                <p className="cg-verse">{C.verse.text}</p>
                            </div>
                            <button type="button" className={`cg-mama ${talking && sound ? "cg-talking" : ""}`} onClick={replay} aria-label="Hear Big Mama read it again">
                                <img src={bigMama} alt="" />
                            </button>
                        </div>
                        <p className="cg-prompt">{S.prompt.text}</p>
                        <div className="cg-q-body">
                            <div className="cg-situ">
                                <img src={scene(n, V, "situation")} alt="" />
                            </div>
                            <div className="cg-choices">
                                {order.map((k) => {
                                    const clip = k === "correct" ? S.choiceCorrect : S.choiceWrong
                                    const cls = ["cg-choice", reading === k ? "cg-reading" : "", k === "wrong" && wrongPicked ? "cg-wrong" : "", k === "correct" && rightPicked ? "cg-right" : ""].join(" ")
                                    return (
                                        <div key={k} className={cls}>
                                            <button type="button" className="cg-choice-btn" disabled={(k === "wrong" && wrongPicked) || rightPicked} onClick={() => pick(k)}>
                                                <img src={scene(n, V, k === "correct" ? "choice-correct" : "choice-wrong")} alt="" />
                                                <span>{clip.text}</span>
                                            </button>
                                            <button type="button" className="cg-spk" aria-label="Hear this answer" onClick={() => sayChoice(k)}>
                                                <Speaker />
                                            </button>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                        <p className="cg-feedback" role="status" aria-live="polite">
                            {wrongPicked && !rightPicked ? "Give that one another try, sugar." : rightPicked ? "Look at you putting your faith into action!" : "Tap the best choice."}
                        </p>
                    </div>
                </div>
            )}

            {phase === "solved" && (
                <div className="cg-pill" key={`pill-${n}`}>
                    Hop to {n}!
                </div>
            )}

            {phase === "finale" && (
                <div className="cg-finale" role="dialog" aria-label="You hopped all ten">
                    <div className="cg-q-cloud" />
                    <div className="cg-finale-in">
                        <h2>You hopped all ten!</h2>
                        <p>Tenny says thank you for helping him choose God’s way. Round {round + 1} of 4 is done.</p>
                        {award && (
                            <div className="cg-award">
                                <span className="cg-halo">+{award.points}</span>
                                <span>
                                    You earned <b>{award.points} Halo Point</b>
                                    {award.sticker ? (
                                        <>
                                            {" "}and the <b>Tenny sticker</b> for finishing all four rounds!
                                        </>
                                    ) : (
                                        <>! Finish all four rounds to earn the Tenny sticker ({award.rounds} of 4 done).</>
                                    )}
                                </span>
                            </div>
                        )}
                        <div className="cg-row">
                            {award?.sticker && onBoard && (
                                <button type="button" className="cg-btn" onClick={onBoard}>
                                    Stick it on my board
                                </button>
                            )}
                            <button type="button" className={`cg-btn ${award?.sticker && onBoard ? "cg-ghost" : ""}`} onClick={nextRound}>
                                Play Round {upNext + 1}
                            </button>
                            {onSchool && (
                                <button type="button" className="cg-btn cg-ghost" onClick={onSchool}>
                                    Visit my locker
                                </button>
                            )}
                            <button type="button" className="cg-btn cg-ghost" onClick={onMap}>
                                Back to World Map
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

const CSS = `
.cg-root{position:absolute;inset:0;overflow:hidden;overflow:clip;background:linear-gradient(180deg,#0a72dc 0%,#008cfa 100%)}
/* phones: the plate may sit below the top edge during a game; its top fades into the same blue sky */
.cg-portrait .cg-plate{-webkit-mask-image:linear-gradient(180deg,transparent 0,#000 90px);mask-image:linear-gradient(180deg,transparent 0,#000 90px)}
.cg-stage{position:absolute;left:0;top:0;transform-origin:0 0;transition:transform .6s cubic-bezier(.3,.7,.3,1)}
.cg-plate{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.cg-stage.cg-landing .cg-plate{}

/* board */
.cg-board{position:absolute;left:0;top:0;width:0;height:0;transform-origin:0 0}
.cg-board svg{position:absolute;overflow:visible}
.cg-sq{cursor:default}
.cg-target{cursor:pointer}
.cg-fill{fill:#8d8a86;transition:fill .6s ease}
.cg-lit .cg-fill{fill:var(--c)}
.cg-sq text{font:900 54px Nunito,sans-serif;fill:#fff;paint-order:stroke;stroke:rgba(0,0,0,.18);stroke-width:2px;pointer-events:none}
.cg-glow{fill:rgba(255,255,255,.18);stroke:#fff;stroke-width:8;filter:drop-shadow(0 0 8px #fff) drop-shadow(0 0 16px rgba(255,255,255,.8));animation:cg-glow 1.1s ease-in-out infinite}
@keyframes cg-glow{0%,100%{stroke-opacity:.35}50%{stroke-opacity:1}}

/* Tenny */
.cg-tenny{position:absolute;left:0;top:0;width:420px;height:520px;transform-origin:0 0;transition-property:transform;transition-timing-function:cubic-bezier(.45,0,.55,1)}
.cg-tenny video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}
.cg-tenny-shadow{position:absolute;left:120px;top:470px;width:180px;height:40px;border-radius:50%;background:radial-gradient(closest-side,rgba(40,20,10,.38),transparent)}
.cg-tap{cursor:pointer}

/* bus */
.cg-bus{position:absolute;transform:translate(-720px,-100%);transition:transform 1.6s cubic-bezier(.25,.6,.3,1)}
.cg-bus-in{transform:translate(0,-100%)}
.cg-noanim{transition:none}
.cg-bus-body{transform-origin:50% 100%}
.cg-bus img{width:100%;display:block;filter:drop-shadow(0 10px 8px rgba(0,0,0,.35))}
.cg-bus:not(.cg-bus-in) .cg-bus-body{animation:cg-engine .2s ease-in-out infinite alternate}
.cg-bus-in:not(.cg-noanim) .cg-bus-body{animation:cg-brake .55s 1.25s cubic-bezier(.3,1.6,.5,1) both, cg-idle 1.6s 1.9s ease-in-out infinite}
@keyframes cg-engine{from{transform:translateY(0)}to{transform:translateY(-3px)}}
@keyframes cg-brake{0%{transform:rotate(0)}40%{transform:rotate(1.6deg)}75%{transform:rotate(-.6deg)}100%{transform:rotate(0)}}
@keyframes cg-idle{0%,100%{transform:translateY(0)}50%{transform:translateY(-1px)}}
.cg-exhaust{position:absolute;left:2%;bottom:16%;width:0;height:0;opacity:0;transition:opacity .4s}
.cg-bus:not(.cg-bus-in) .cg-exhaust,.cg-bus-in:not(.cg-noanim) .cg-exhaust{opacity:1}
.cg-exhaust i{position:absolute;width:34px;height:28px;margin:-14px 0 0 -17px;border-radius:50%;background:radial-gradient(circle at 40% 40%,#fff,#e6e1d6 70%);animation:cg-puff 1.4s ease-out infinite}
.cg-exhaust i:nth-child(2){animation-delay:.45s}
.cg-exhaust i:nth-child(3){animation-delay:.9s}
@keyframes cg-puff{0%{transform:translate(0,0) scale(.3);opacity:.9}100%{transform:translate(-50px,-22px) scale(1.4);opacity:0}}

/* start */
.cg-start{position:absolute;left:30%;top:45%;transform:translate(-50%,-50%);animation:cg-pop .5s cubic-bezier(.3,1.5,.5,1) both}
.cg-portrait .cg-start{left:50%;top:24%}
@keyframes cg-pop{from{transform:translate(-50%,-50%) scale(.6);opacity:0}}

.cg-school{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));min-height:52px;padding:0 22px;border-radius:999px;border:3px solid #fff;background:#FAF5ED;color:#242222;font:900 16px/1 Nunito,sans-serif;cursor:pointer;box-shadow:0 5px 12px rgba(0,0,0,.3)}

/* question cloud */
.cg-q{position:absolute;left:max(56px,4.4vw);top:max(58px,7.5vh);width:min(820px,54vw);height:min(720px,calc(100vh - 132px));display:flex;animation:cg-cloudin .45s cubic-bezier(.3,1.3,.5,1) both}
@keyframes cg-cloudin{from{transform:scale(.85) translateY(-14px);opacity:0}}
.cg-q-cloud{position:absolute;inset:-7.5% -6.5% -8%;pointer-events:none;filter:drop-shadow(0 12px 16px rgba(0,40,90,.25));background:var(--sct) center/100% 100% no-repeat}
.cg-q-in{position:relative;flex:1;display:flex;flex-direction:column;gap:8px;padding:7% 8% 6%;min-height:0}
.cg-q-head{display:flex;align-items:center;gap:12px}
.cg-badge{flex:none;width:52px;height:52px;border-radius:50%;display:grid;place-items:center;color:#fff;font:900 28px/1 Nunito,sans-serif;border:3px solid #fff;box-shadow:0 3px 0 rgba(0,0,0,.15)}
.cg-q-titles{flex:1;min-width:0}
.cg-q h2{margin:0;font:900 clamp(20px,2vw,28px)/1.1 Nunito,sans-serif;color:#242222}
.cg-verse{margin:3px 0 0;font:700 italic clamp(13px,1.15vw,16px)/1.3 Nunito,sans-serif;color:#4a4746}
.cg-mama{flex:none;width:clamp(78px,7vw,100px);border:0;padding:0;cursor:pointer;background:none;transition:transform .2s}
.cg-mama img{width:100%;height:auto;display:block;filter:drop-shadow(0 4px 8px rgba(0,0,0,.3))}
.cg-mama:hover{transform:scale(1.06) rotate(-3deg)}
.cg-talking{animation:cg-talk .5s ease-in-out infinite alternate}
@keyframes cg-talk{to{transform:scale(1.07)}}
.cg-prompt{margin:2px 0 0;font:700 clamp(14px,1.25vw,18px)/1.35 Nunito,sans-serif;color:#242222}
.cg-q-body{flex:1;min-height:0;display:grid;grid-template-rows:minmax(0,1fr) auto;gap:10px}
.cg-situ{min-height:0;container-type:size;display:grid;place-items:center}
.cg-situ img{width:min(100cqw,100cqh * 2.037);aspect-ratio:1200/589;height:auto;display:block;border-radius:16px;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.12)}
.cg-choices{display:grid;grid-template-columns:1fr 1fr;gap:12px;min-height:0}
.cg-choice{position:relative;min-width:0;display:flex}
.cg-choice-btn{flex:1;min-width:0;display:flex;flex-direction:column;align-items:stretch;gap:6px;text-align:left;border:3px solid #e3ddd1;border-radius:18px;background:#fff;padding:6px 6px 8px;cursor:pointer;font:700 clamp(13px,1.1vw,16px)/1.25 Nunito,sans-serif;color:#242222;box-shadow:0 3px 0 rgba(0,0,0,.08);transition:transform .12s,border-color .2s,background .2s}
.cg-choice-btn img{width:100%;aspect-ratio:1200/589;height:auto;border-radius:12px;display:block;flex:none}
.cg-choice-btn span{padding:0 36px 0 4px;min-height:2.5em}
.cg-choice-btn:hover:not(:disabled){transform:translateY(-2px);border-color:#c9c0ae}
.cg-choice-btn:active:not(:disabled){transform:translateY(1px)}
.cg-reading .cg-choice-btn{border-color:#005BAA}
.cg-wrong .cg-choice-btn{opacity:.5;border-color:#d8d2c6;animation:cg-shake .4s}
.cg-right .cg-choice-btn{border-color:#008D45;background:#eaf7ef}
@keyframes cg-shake{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
.cg-spk{position:absolute;right:9px;bottom:9px;width:34px;height:34px;border-radius:50%;border:0;background:#f1ede4;color:#242222;cursor:pointer;display:grid;place-items:center;padding:0}
.cg-spk svg{width:20px;height:20px}
.cg-feedback{margin:2px 0 0;text-align:center;font:800 clamp(14px,1.2vw,17px)/1.2 Nunito,sans-serif;color:#242222;min-height:1.2em}

.cg-portrait .cg-pill{top:calc(env(safe-area-inset-top) + 96px)}
.cg-pill{position:absolute;left:50%;top:max(16px,3vh);transform:translateX(-50%);padding:14px 26px;border-radius:999px;background:#FAF5ED;font:800 20px/1 Nunito,sans-serif;color:#242222;box-shadow:0 8px 18px rgba(0,40,90,.25);animation:cg-cloudin .35s both}

.cg-finale{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,92vw);min-height:320px;display:flex}
.cg-finale-in{position:relative;flex:1;padding:12% 11% 10%;text-align:center;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center}
.cg-finale h2{margin:0;font:400 clamp(34px,4vw,48px)/1 Anton,Impact,sans-serif;text-transform:uppercase;color:#242222;letter-spacing:.02em}
.cg-finale p{margin:0;font:700 17px/1.35 Nunito,sans-serif;color:#242222}
.cg-award{display:flex;align-items:center;gap:12px;padding:10px 16px;border-radius:18px;background:#fff8cc;font:700 16px/1.3 Nunito,sans-serif;text-align:left}
.cg-halo{flex:none;width:54px;height:54px;border-radius:50%;display:grid;place-items:center;font:900 20px/1 Nunito,sans-serif;color:#242222;background:radial-gradient(circle,#fff9c4 52%,#FFE600 56%,#E6B23C 70%,transparent 72%)}
.cg-row{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:6px}
.cg-btn{min-height:50px;padding:0 22px;border-radius:999px;border:3px solid #fff;background:linear-gradient(180deg,#fff38a 0%,#FFE600 50%,#e6b23c 100%);color:#242222;font:900 17px/1 Nunito,sans-serif;cursor:pointer;box-shadow:inset 0 -4px 0 rgba(0,0,0,.12),0 4px 10px rgba(0,30,70,.28)}
.cg-ghost{background:#fff;color:#242222;box-shadow:0 3px 0 rgba(0,0,0,.12)}

/* phones: the question stacks on top on one big cloud, Tenny and the board below. Choices are rows (picture | words) */
.cg-portrait .cg-q{left:2vw;right:2vw;top:calc(env(safe-area-inset-top) + 72px);width:auto;height:61vh;height:61svh}
/* phones: the cloud runs past the screen edges and further up and down, so every line sits on solid cloud (its scalloped rim is off screen) */
.cg-portrait .cg-q-cloud{inset:-8% -13% -9%}
.cg-portrait .cg-q-in{padding:6% 7% 3%;gap:7px}
.cg-portrait .cg-q-head{gap:9px}
.cg-portrait .cg-badge{width:44px;height:44px;font-size:24px}
.cg-portrait .cg-mama{width:58px}
.cg-portrait .cg-q h2{font-size:clamp(21px,6.2vw,28px)}
.cg-portrait .cg-verse{font-size:clamp(11.5px,3.3vw,14px)}
.cg-portrait .cg-prompt{font-size:clamp(14.5px,4.2vw,18px);line-height:1.28}
.cg-portrait .cg-q-body{gap:7px}
.cg-portrait .cg-situ img{border-radius:14px}
.cg-portrait .cg-choices{grid-template-columns:1fr;gap:7px}
.cg-portrait .cg-choice-btn{flex-direction:row;align-items:center;gap:10px;padding:4px;border-radius:16px;font-size:clamp(14px,4vw,17px);line-height:1.22}
.cg-portrait .cg-choice-btn img{width:38%;border-radius:11px}
.cg-portrait .cg-choice-btn span{flex:1;min-height:0;padding:0 46px 0 0}
.cg-portrait .cg-spk{width:38px;height:38px;right:8px;top:50%;bottom:auto;transform:translateY(-50%)}
.cg-portrait .cg-spk svg{width:20px;height:20px}
.cg-portrait .cg-feedback{font-size:clamp(15px,4.4vw,18px);align-self:center;margin-top:4px}

@media (prefers-reduced-motion: reduce){.cg-bus,.cg-bus-body,.cg-tenny,.cg-glow,.cg-q,.cg-start{transition:none!important;animation:none!important}}
`
