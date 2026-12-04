// Palmas, Brazil: "Praise on the Beat" (Shout Day / Psalm 150). A child-friendly rhythm game: notes slide down three
// perspective lanes (bongos BOOM, shakers SHAKE, claves CLACK) and the child taps the instrument when its note reaches
// the line. Built to field-trip/Palmas_Praise_on_the_Beat brief (2 Dec 2026).
//
// Timing: the Web Audio clock is the master. Every note has a scheduled time on that clock; drawing just reads
// ctx.currentTime each frame. The beat map below is data (BPM, sections, instrument per subdivision), so a final
// backing track and arrangement from Logic Pro can replace the temporary ones without touching gameplay.
// Percussion: CC0 recordings (field-trip/places/palmas/sfx, see SOUNDS.md). The backing groove is still synthesized
// here until the Shout Day instrumental arrives.
// No points, no lives, misses never stop the music.
import * as React from "react"
import { awardPlace, playerKey, syncFieldTrip, mamaSay, mamaStop, busSfx } from "./Family.tsx"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { cdnFetch, cssUrl } from "./Avatar.tsx"

type Inst = "bongos" | "shakers" | "claves"
const LANES: { id: Inst; word: string; key: string; color: string; glow: string }[] = [
    { id: "bongos", word: "BOOM", key: "ArrowLeft", color: "rgba(0,141,69,.62)", glow: "#7CFF9E" },
    { id: "shakers", word: "SHAKE", key: "ArrowDown", color: "rgba(255,214,0,.62)", glow: "#FFF27A" },
    { id: "claves", word: "CLACK", key: "ArrowRight", color: "rgba(0,91,170,.62)", glow: "#8FD3FF" },
]

// ---------------------------------------------------------------- the beat map (configurable)
// steps: one string per bar, one character per eighth note ("B" bongos, "S" shakers, "C" claves, "." rest).
// Count:            1 & 2 & 3 & 4 &
export const BEAT_MAP = {
    bpm: 80,
    countInBeats: 4,
    audioOffset: 0, // seconds to shift the notes against the backing track (for the final recording)
    tolerance: 0.26, // seconds either side of the line that still count (generous for young children)
    travel: 2.3, // seconds a note takes to slide from the top of its lane to the line
    chords: ["C", "F", "G", "C"], // backing track, one per bar, repeating
    bars: [
        // start sparse: BOOM on 1, CLACK on 3
        "B...C...", "B...C...", "B...C...", "B...C...",
        // then the backbeat: BOOM CLACK BOOM CLACK
        "B.C.B.C.", "B.C.B.C.", "B.C.B.C.", "B.C.B.C.",
        // then the full groove: BOOM SHAKE CLACK SHAKE
        "BSCSBSCS", "BSCSBSCS", "BSCSBSCS", "BSCSBSCS",
    ],
    preview: ["B", "S", "C", "S"], // what the start screen shows: the full groove the song builds up to
}
const CODE: Record<string, Inst> = { B: "bongos", S: "shakers", C: "claves" }
type Note = { id: number; inst: Inst; t: number; state: "live" | "hit" | "miss"; hitAt?: number }

function makeNotes() {
    const beat = 60 / BEAT_MAP.bpm
    const out: Note[] = []
    BEAT_MAP.bars.forEach((bar, b) => {
        bar.split("").forEach((c, i) => {
            if (CODE[c]) out.push({ id: out.length, inst: CODE[c], t: (b * 4 + i / 2) * beat + BEAT_MAP.audioOffset, state: "live" })
        })
    })
    return out
}

// ---------------------------------------------------------------- temporary sound (synthesized)
const NOTE: Record<string, number> = { C2: 65.41, F2: 87.31, G2: 98.0, C3: 130.81, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63, G4: 392.0, C5: 523.25, E5: 659.25, G5: 783.99 }
const CHORD: Record<string, { bass: number; fifth: number; pad: number[] }> = {
    C: { bass: NOTE.C2, fifth: NOTE.G2, pad: [NOTE.C3, NOTE.E3, NOTE.G3] },
    F: { bass: NOTE.F2, fifth: NOTE.C3, pad: [NOTE.F3, NOTE.A3, NOTE.C4] },
    G: { bass: NOTE.G2, fifth: NOTE.D4 / 2, pad: [NOTE.G3, NOTE.B3, NOTE.D4] },
}
const SAMPLES: Record<string, { file: string; rate: number }> = {
    "bongo-low": { file: "bongo-low.m4a", rate: 1.25 },
    "bongo-high": { file: "bongo-high.m4a", rate: 1.3 },
    "shaker-1": { file: "shaker-1.m4a", rate: 1 },
    "shaker-2": { file: "shaker-2.m4a", rate: 1 },
    clave: { file: "clave.m4a", rate: 1.15 },
}
class Band {
    ctx: AudioContext
    out: GainNode
    noise: AudioBuffer
    buf: Record<string, AudioBuffer> = {}
    shakeTurn = 0
    load(dir: string) {
        Object.entries(SAMPLES).forEach(([k, s]) => {
            cdnFetch(dir + s.file)
                .then((r) => r.arrayBuffer())
                .then((a) => this.ctx.decodeAudioData(a))
                .then((b) => (this.buf[k] = b))
                .catch(() => {}) // keep the synthesized fallback
        })
    }
    sample(name: string, t: number, gain: number) {
        const b = this.buf[name]
        if (!b) return false
        const src = this.ctx.createBufferSource()
        src.buffer = b
        src.playbackRate.value = SAMPLES[name].rate
        const g = this.ctx.createGain()
        g.gain.value = gain
        src.connect(g)
        g.connect(this.out)
        src.start(t)
        return true
    }
    constructor() {
        this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)()
        this.out = this.ctx.createGain()
        this.out.gain.value = 0.9
        this.out.connect(this.ctx.destination)
        const n = Math.floor(this.ctx.sampleRate * 0.4)
        this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate)
        const d = this.noise.getChannelData(0)
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
    }
    env(t: number, peak: number, attack: number, decay: number) {
        const g = this.ctx.createGain()
        g.gain.setValueAtTime(0.0001, t)
        g.gain.exponentialRampToValueAtTime(peak, t + attack)
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
        g.connect(this.out)
        return g
    }
    tone(t: number, freq: number, type: OscillatorType, peak: number, attack: number, decay: number, to?: number) {
        const o = this.ctx.createOscillator()
        o.type = type
        o.frequency.setValueAtTime(freq, t)
        if (to) o.frequency.exponentialRampToValueAtTime(to, t + Math.min(0.12, decay))
        o.connect(this.env(t, peak, attack, decay))
        o.start(t)
        o.stop(t + attack + decay + 0.05)
    }
    hiss(t: number, freq: number, q: number, peak: number, decay: number) {
        const s = this.ctx.createBufferSource()
        s.buffer = this.noise
        const f = this.ctx.createBiquadFilter()
        f.type = "bandpass"
        f.frequency.value = freq
        f.Q.value = q
        s.connect(f)
        f.connect(this.env(t, peak, 0.004, decay))
        s.start(t)
        s.stop(t + decay + 0.05)
    }
    hit(inst: Inst, t = this.ctx.currentTime, high = false) {
        if (inst === "bongos" && this.sample(high ? "bongo-high" : "bongo-low", t, 0.95)) return
        if (inst === "shakers" && this.sample(`shaker-${1 + (this.shakeTurn++ % 2)}`, t, 0.8)) return
        if (inst === "claves" && this.sample("clave", t, 0.85)) return
        if (inst === "bongos") {
            this.tone(t, high ? 330 : 240, "sine", 0.7, 0.003, 0.22, high ? 250 : 175)
            this.hiss(t, 1800, 1.2, 0.08, 0.03)
        } else if (inst === "shakers") {
            this.hiss(t, 6500, 0.9, 0.22, 0.09)
            this.hiss(t + 0.03, 8000, 1.1, 0.1, 0.06)
        } else {
            this.tone(t, 2480, "sine", 0.45, 0.001, 0.07)
            this.tone(t, 1650, "triangle", 0.12, 0.001, 0.05)
        }
    }
    click(t: number, accent: boolean) {
        this.tone(t, accent ? 1500 : 1100, "square", 0.08, 0.002, 0.05)
    }
    bar(t: number, chord: string, beat: number) {
        const c = CHORD[chord] || CHORD.C
        // bass on 1 and 3 (root, fifth); a light pickup on the "& of 4"
        this.tone(t, c.bass, "triangle", 0.32, 0.01, beat * 1.4)
        this.tone(t + beat * 2, c.fifth, "triangle", 0.26, 0.01, beat * 1.4)
        this.tone(t + beat * 3.5, c.bass * 2, "triangle", 0.12, 0.01, beat * 0.4)
        // soft chord stabs on the off-beats (leaving the down-beats free for the child's percussion)
        ;[0.5, 1.5, 2.5, 3.5].forEach((b) => c.pad.forEach((f) => this.tone(t + beat * b, f, "sine", 0.035, 0.01, beat * 0.35)))
    }
    finale(t: number) {
        ;[NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5, NOTE.E5, NOTE.G5].forEach((f, i) => this.tone(t + i * 0.09, f, "sine", 0.12, 0.005, 0.6))
        this.tone(t, NOTE.C2, "triangle", 0.3, 0.01, 1.4)
    }
}

// ---------------------------------------------------------------- the game
type Phase = "arrive" | "start" | "count" | "play" | "done"
type Props = {
    base: string
    data: any // places.json › palmas
    sound: boolean
    quick: boolean
    PlayButton: React.ComponentType<{ base: string; onClick: () => void; label?: string }>
    bigMama?: string
    onTrack?: (e: string, d?: Record<string, any>) => void
    onMap: () => void
}

function useViewport() {
    const [vp, setVp] = useState({ w: 1280, h: 800 })
    useLayoutEffect(() => {
        const f = () => setVp({ w: window.innerWidth, h: window.innerHeight })
        f()
        window.addEventListener("resize", f)
        return () => window.removeEventListener("resize", f)
    }, [])
    return vp
}

export default function Palmas({ base, data: P, sound, quick, PlayButton, bigMama, onTrack, onMap }: Props) {
    const vp = useViewport()
    const portrait = vp.w / vp.h < 1
    const [phase, setPhase] = useState<Phase>(quick ? "start" : "arrive")
    const [points, setPoints] = useState(0) // Halo Points from this finish (shown on the done card)
    const [count, setCount] = useState(0) // count-in number shown
    const [hits, setHits] = useState(0)
    const [press, setPress] = useState<Record<Inst, number>>({ bongos: 0, shakers: 0, claves: 0 })
    const [flash, setFlash] = useState<Record<Inst, number>>({ bongos: 0, shakers: 0, claves: 0 })
    const notes = useRef<Note[]>([])
    const t0 = useRef(0) // audio time of beat 1, bar 1
    const band = useRef<Band | null>(null)
    const raf = useRef(0)
    const sched = useRef<number | null>(null)
    const [, force] = useState(0)
    const total = useMemo(() => makeNotes().length, [])
    const beat = 60 / BEAT_MAP.bpm
    const songLen = BEAT_MAP.bars.length * 4 * beat

    // plate fit (cover), centred on the mat
    const fit = useMemo(() => {
        const s = Math.max(vp.w / P.w, vp.h / P.h)
        const fx = portrait ? P.mat.bongos[0] : P.w / 2
        return { s, x: Math.min(0, Math.max(vp.w - P.w * s, vp.w / 2 - fx * s)), y: (vp.h - P.h * s) / 2 }
    }, [vp.w, vp.h, portrait, P])

    // arrival: the bus pulls in, Big Mama's line, then the start screen
    useEffect(() => {
        if (phase !== "arrive") return
        let live = true
        let said = false
        let parked = false
        const next = () => live && said && parked && setPhase((p) => (p === "arrive" ? "start" : p))
        const t = setTimeout(() => ((parked = true), next()), 6200)
        const v = setTimeout(() => mamaSay(base, "palmas-arrive", { sound }).finally(() => ((said = true), next())), 900)
        // the bus screeches in (arrives at 26% of its 6.2 s entrance) and zooms off again (from 84%)
        const sfx = quick ? [] : [busSfx(base, "brake", { sound, delay: 1150 }), busSfx(base, "go", { sound, delay: 5150 })]
        return () => {
            sfx.forEach((f) => f())
            live = false
            clearTimeout(t)
            clearTimeout(v)
        }
    }, [phase])
    // the start screen: she explains while the pattern shows (the music starts on PLAY, so she hushes then)
    useEffect(() => {
        if (phase === "start") {
            const t = setTimeout(() => mamaSay(base, "palmas-instr", { sound }), 300)
            return () => clearTimeout(t)
        }
        if (phase === "count") mamaStop()
        if (phase === "done") {
            const t = setTimeout(() => mamaSay(base, "palmas-done", { sound }), 600)
            return () => clearTimeout(t)
        }
    }, [phase])
    useEffect(() => () => mamaStop(), [])

    const ensureBand = () => {
        if (!band.current) {
            band.current = new Band()
            band.current.load(`${base}places/palmas/sfx/`)
        }
        band.current.out.gain.value = sound ? 0.9 : 0
        if (band.current.ctx.state === "suspended") band.current.ctx.resume().catch(() => {})
        return band.current
    }
    useEffect(() => {
        if (band.current) band.current.out.gain.value = sound ? 0.9 : 0
    }, [sound])
    useEffect(
        () => () => {
            cancelAnimationFrame(raf.current)
            if (sched.current) window.clearInterval(sched.current)
            band.current?.ctx.close().catch(() => {})
        },
        []
    )
    // pause safely when the tab is hidden: suspending the audio clock freezes the notes too
    useEffect(() => {
        const f = () => {
            const c = band.current?.ctx
            if (!c) return
            if (document.hidden) c.suspend().catch(() => {})
            else if (phase === "count" || phase === "play") c.resume().catch(() => {})
        }
        document.addEventListener("visibilitychange", f)
        return () => document.removeEventListener("visibilitychange", f)
    }, [phase])

    const start = () => {
        const b = ensureBand()
        notes.current = makeNotes()
        setHits(0)
        const now = b.ctx.currentTime + 0.15
        t0.current = now + BEAT_MAP.countInBeats * beat
        // count-in clicks
        for (let i = 0; i < BEAT_MAP.countInBeats; i++) b.click(now + i * beat, i === 0)
        // backing track: schedule bar by bar a little ahead of time (the audio clock does the timing)
        let nextBar = 0
        const lookahead = () => {
            const ct = b.ctx.currentTime
            while (nextBar <= BEAT_MAP.bars.length && t0.current + nextBar * 4 * beat < ct + 0.6) {
                const at = t0.current + nextBar * 4 * beat
                if (nextBar < BEAT_MAP.bars.length) b.bar(at, BEAT_MAP.chords[nextBar % BEAT_MAP.chords.length], beat)
                else b.finale(at)
                nextBar++
            }
        }
        lookahead()
        if (sched.current) window.clearInterval(sched.current)
        sched.current = window.setInterval(lookahead, 100)
        setPhase("count")
        onTrack?.("place_start", { place: "palmas" })
        const loop = () => {
            const ct = b.ctx.currentTime
            const rel = ct - t0.current
            if (rel < 0) {
                const n = Math.min(BEAT_MAP.countInBeats, Math.floor((rel + BEAT_MAP.countInBeats * beat) / beat) + 1)
                setCount(n)
            } else {
                setPhase((p) => (p === "count" ? "play" : p))
                for (const n of notes.current) if (n.state === "live" && rel - n.t > BEAT_MAP.tolerance) n.state = "miss"
            }
            if (rel > songLen + 1.8) {
                if (sched.current) window.clearInterval(sched.current)
                setPhase("done")
                onTrack?.("place_complete", { place: "palmas" })
                try {
                    const k = playerKey("ss-ft-progress")
                    const p = JSON.parse(localStorage.getItem(k) || "{}")
                    p.places = { ...(p.places || {}), palmas: { done: true, at: new Date().toISOString() } }
                    localStorage.setItem(k, JSON.stringify({ halo: 0, stickers: [], done: {}, ...p }))
                    setPoints(awardPlace("palmas")) // 1 Halo Point the first time
                    syncFieldTrip()
                } catch {}
                return
            }
            force((x) => x + 1)
            raf.current = requestAnimationFrame(loop)
        }
        cancelAnimationFrame(raf.current)
        raf.current = requestAnimationFrame(loop)
    }

    const tap = (inst: Inst) => {
        const b = ensureBand()
        const rel = b.ctx.currentTime - t0.current
        setPress((p) => ({ ...p, [inst]: p[inst] + 1 }))
        if (phase !== "play" && phase !== "count") {
            b.hit(inst, b.ctx.currentTime, press[inst] % 2 === 1) // the start screen: tap an instrument to hear it
            return
        }
        // the nearest live note in this lane within the window
        let best: Note | null = null
        for (const n of notes.current) {
            if (n.inst !== inst || n.state !== "live") continue
            const d = Math.abs(n.t - rel)
            if (d <= BEAT_MAP.tolerance && (!best || d < Math.abs(best.t - rel))) best = n
        }
        const high = inst === "bongos" && !!best && Math.round(best.t / beat) % 4 === 2
        b.hit(inst, b.ctx.currentTime, high)
        if (best) {
            best.state = "hit"
            best.hitAt = rel
            setHits((h) => h + 1)
            setFlash((f) => ({ ...f, [inst]: f[inst] + 1 }))
        }
    }
    useEffect(() => {
        const k = (e: KeyboardEvent) => {
            const l = LANES.find((x) => x.key === e.key)
            if (!l || e.repeat) return
            e.preventDefault()
            tap(l.id)
        }
        window.addEventListener("keydown", k)
        return () => window.removeEventListener("keydown", k)
    })

    // ------------------------------------------------ lane geometry (in a 1000x1000 box, stretched to the lane area)
    const TOP = { l: 300, r: 700 } // lane strip at the top
    const HIT_Y = 0.7 // the timing line, as a share of the lane area height
    const laneX = (i: number, y01: number) => {
        // x of the centre of lane i at height y (0 top .. 1 bottom), in 0..1000
        const topW = (TOP.r - TOP.l) / 3
        const xt = TOP.l + topW * (i + 0.5)
        const xb = (1000 / 3) * (i + 0.5)
        return xt + (xb - xt) * y01
    }
    const rel = band.current ? band.current.ctx.currentTime - t0.current : -99
    const area = portrait ? { top: vp.h * 0.2, h: vp.h * 0.8 } : { top: vp.h * 0.17, h: vp.h * 0.83 }
    const laneW = Math.min(vp.w * 0.98, portrait ? vp.w : area.h * 1.45)
    const instSize = Math.min(laneW / 3 * 0.82, area.h * 0.27)

    const preview = BEAT_MAP.preview.map((c) => LANES.find((l) => l.id === CODE[c])!)

    return (
        <div className={`pb-root ${portrait ? "pb-portrait" : ""}`} style={{ ["--sc-wide" as any]: cssUrl(`${base}ui/simple-cloud-wide.webp`), ["--sc" as any]: cssUrl(`${base}ui/simple-cloud-original.webp`) }}>
            <style>{CSS}</style>
            <div className="pb-stage" style={{ width: P.w, height: P.h, transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.s})` }}>
                <img className="pb-plate" src={`${base}${P.plate}`} alt="A colourful plaza in Palmas, Brazil, with a wooden sign, a woven mat and the Christ statue on the hill" draggable={false} />
                {(phase === "arrive" || phase === "start") &&
                    (["shakers", "bongos", "claves"] as Inst[]).map((k) => {
                        const [cx, by, w] = P.mat[k]
                        const sp = P.sprites[k]
                        const h = w * (sp.h / sp.w)
                        return (
                            <button
                                key={k}
                                type="button"
                                className={`pb-mat pb-${k} ${press[k] % 2 ? "pb-pa" : press[k] ? "pb-pb" : ""}`}
                                aria-label={`${LANES.find((l) => l.id === k)!.word}: hear the ${k}`}
                                style={{ left: cx - w / 2, top: by - h, width: w, height: h }}
                                onClick={() => tap(k)}
                                disabled={phase !== "start"}
                            >
                                <img src={`${base}${sp.src}`} alt="" draggable={false} />
                            </button>
                        )
                    })}
            </div>

            {phase === "arrive" && (
                <>
                    <div className={`pb-bus ${quick ? "" : "pb-bus-go"}`} aria-hidden="true">
                        <img src={`${base}bus/intro-big-mama.webp`} alt="" />
                    </div>
                    <div className="pb-say" role="status">
                        {bigMama && <img src={bigMama} alt="" />}
                        <p>“Welcome to Brazil, babies! Big Mama came to make a joyful noise!”</p>
                    </div>
                </>
            )}

            {phase === "start" && (
                <div className="pb-start">
                    <div className="pb-pattern" aria-label="The rhythm: BOOM, SHAKE, CLACK, SHAKE">
                        <span className="pb-pattern-title">THE RHYTHM PATTERN:</span>
                        <div className="pb-pattern-row">
                            {preview.map((l, i) => (
                                <React.Fragment key={i}>
                                    {i > 0 && <i className="pb-dot" />}
                                    <button type="button" className="pb-chip" onClick={() => tap(l.id)} aria-label={`Hear ${l.word}`}>
                                        <img src={`${base}${P.sprites[l.id].src}`} alt="" />
                                        <b>{l.word}</b>
                                    </button>
                                </React.Fragment>
                            ))}
                        </div>
                    </div>
                    <PlayButton base={base} onClick={start} />
                </div>
            )}

            {(phase === "count" || phase === "play") && (
                <>
                    <div className="pb-top">
                        <div className="pb-cloud pb-instr">Keep the praise on the beat!</div>
                        <div className="pb-cloud pb-count" aria-label={`${hits} of ${total}`}>
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M9 17.5a3 3 0 1 1-2-2.83V5l12-2v11.5a3 3 0 1 1-2-2.83V6.6L9 8z" fill="#242222" />
                            </svg>
                            <b>
                                {hits}/{total}
                            </b>
                        </div>
                    </div>
                    <div className="pb-lanes" style={{ top: area.top, height: area.h, width: laneW, marginLeft: -laneW / 2 }}>
                        <svg className="pb-lane-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
                            {LANES.map((l, i) => {
                                const tl = TOP.l + ((TOP.r - TOP.l) / 3) * i, tr = tl + (TOP.r - TOP.l) / 3
                                const bl = (1000 / 3) * i, br = bl + 1000 / 3
                                return (
                                    <g key={l.id}>
                                        <polygon points={`${tl},0 ${tr},0 ${br},1000 ${bl},1000`} fill={l.color} stroke="rgba(255,255,255,.85)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
                                        <line x1={laneX(i, 0)} y1="0" x2={laneX(i, HIT_Y)} y2={HIT_Y * 1000} stroke="rgba(255,255,255,.85)" strokeWidth="3" strokeDasharray="10 12" vectorEffect="non-scaling-stroke" />
                                    </g>
                                )
                            })}
                            <line x1={laneX(0, HIT_Y) - (1000 / 6) * 1.0} y1={HIT_Y * 1000} x2={laneX(2, HIT_Y) + (1000 / 6) * 1.0} y2={HIT_Y * 1000} stroke="#fff" strokeWidth="5" vectorEffect="non-scaling-stroke" />
                        </svg>
                        {/* note tokens: position comes from the audio clock */}
                        {notes.current.map((n) => {
                            const p = 1 - (n.t - rel) / BEAT_MAP.travel // 0 at the top, 1 on the line
                            if (p < 0 || p > 1.35 || (n.state === "hit" && rel - (n.hitAt || 0) > 0.3)) return null
                            const i = LANES.findIndex((l) => l.id === n.inst)
                            const y01 = Math.min(1.08, p) * HIT_Y
                            const scale = 0.55 + 0.45 * Math.min(1, p)
                            const size = instSize * 0.5 * scale
                            return (
                                <i
                                    key={n.id}
                                    className={`pb-note pb-note-${n.state}`}
                                    style={{ left: `${laneX(i, y01) / 10}%`, top: `${y01 * 100}%`, width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2 }}
                                >
                                    <svg viewBox="0 0 24 24" aria-hidden="true">
                                        {n.inst === "shakers" ? <path d="M14 3v11.2a3.2 3.2 0 1 1-2-2.95V3z" fill="#242222" /> : <path d="M9 17.5a3 3 0 1 1-2-2.83V5l12-2v11.5a3 3 0 1 1-2-2.83V6.6L9 8z" fill="#242222" />}
                                    </svg>
                                </i>
                            )
                        })}
                        {/* the three big instruments, below the line */}
                        {LANES.map((l, i) => {
                            const sp = P.sprites[l.id]
                            const w = instSize * (l.id === "shakers" ? 0.95 : 1.05)
                            return (
                                <button
                                    key={l.id}
                                    type="button"
                                    className={`pb-inst pb-i-${l.id} ${press[l.id] % 2 ? "pb-pa" : press[l.id] ? "pb-pb" : ""}`}
                                    style={{ left: `${(100 / 3) * (i + 0.5)}%`, top: `${HIT_Y * 100 + 3}%`, width: w, height: w * (sp.h / sp.w), ["--glow" as any]: l.glow }}
                                    aria-label={`${l.word}: tap the ${l.id}`}
                                    onPointerDown={(e) => {
                                        e.preventDefault()
                                        tap(l.id)
                                    }}
                                >
                                    <span className="pb-halo" key={flash[l.id]} />
                                    <img src={`${base}${sp.src}`} alt="" draggable={false} />
                                    {flash[l.id] > 0 && (
                                        <svg className="pb-spark" key={`s${flash[l.id]}`} viewBox="0 0 24 24" aria-hidden="true">
                                            <path d="M9 17.5a3 3 0 1 1-2-2.83V5l12-2v11.5a3 3 0 1 1-2-2.83V6.6L9 8z" fill="#fff" />
                                        </svg>
                                    )}
                                </button>
                            )
                        })}
                    </div>
                    {phase === "count" && count > 0 && (
                        <div className="pb-countin" key={count} aria-live="assertive">
                            {count}
                        </div>
                    )}
                </>
            )}

            {phase === "done" && (
                <div className="pb-done" role="dialog" aria-label="You made a joyful noise">
                    <h2>You made a joyful noise!</h2>
                    <p>You kept {hits} beats with the band. Way to praise the Lord with your instruments!</p>
                    {points > 0 && (
                        <p className="pb-award">
                            <span className="pb-halo">+{points}</span>You earned {points} Halo Point{points > 1 ? "s" : ""}!
                        </p>
                    )}
                    <div className="pb-row">
                        <button type="button" className="pb-btn" onClick={start}>
                            Play again
                        </button>
                        <button type="button" className="pb-btn pb-ghost" onClick={onMap}>
                            Back to World Map
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}

const CSS = `
.pb-root{position:absolute;inset:0;overflow:hidden;overflow:clip;background:#55ADE7;touch-action:none;user-select:none;-webkit-user-select:none}
.pb-stage{position:absolute;left:0;top:0;transform-origin:0 0}
.pb-plate{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.pb-mat{position:absolute;padding:0;border:0;background:none;cursor:pointer;transform-origin:50% 100%}
.pb-mat img,.pb-inst img{width:100%;height:100%;display:block;pointer-events:none;filter:drop-shadow(0 8px 6px rgba(0,0,0,.3))}
.pb-mat:disabled{cursor:default}

/* arrival */
.pb-bus{position:absolute;left:14%;bottom:6%;width:min(46vw,560px);z-index:4;transform-origin:50% 100%}
.pb-bus img{width:100%;display:block;filter:drop-shadow(0 16px 12px rgba(0,0,0,.35))}
.pb-bus-go{animation:pb-busin 6.2s cubic-bezier(.25,.6,.3,1) both}
@keyframes pb-busin{0%{transform:translate(70vw,-14vh) scale(.42)}26%{transform:translate(0,0) scale(1)}30%{transform:translate(0,0) rotate(-1.2deg)}34%,84%{transform:translate(0,0) rotate(0)}100%{transform:translate(-75vw,4vh) scale(1.15)}}
.pb-say{position:absolute;right:max(44px,6vw);top:max(90px,13vh);z-index:5;width:min(440px,80vw);isolation:isolate;display:flex;gap:12px;align-items:center;padding:4px 6px;filter:drop-shadow(0 8px 12px rgba(0,40,90,.25));animation:pb-pop .5s 1.4s both}
.pb-say::before{content:"";position:absolute;inset:-48% -14%;z-index:-1;pointer-events:none;background:var(--sc-wide) center/100% 100% no-repeat}
.pb-say img{width:64px;height:auto;flex:none;filter:drop-shadow(0 3px 4px rgba(0,0,0,.25))}
.pb-say p{margin:0;font:800 clamp(14px,1.45vw,18px)/1.35 Nunito,sans-serif;color:#242222}
@keyframes pb-pop{from{transform:scale(.85);opacity:0}}

/* start: left of the Christ statue on the hill (it sits at ~67% of the plate) */
.pb-start{position:absolute;left:42%;top:30%;transform:translate(-50%,-50%);z-index:5;display:flex;flex-direction:column;align-items:center;gap:6px;animation:pb-pop .45s both}
.pb-portrait .pb-start{left:50%;top:32%}
.pb-pattern{background:#FFF6D6;border:4px solid #FFE600;border-radius:26px;padding:10px 16px 12px;box-shadow:0 10px 24px rgba(0,30,70,.3);text-align:center}
.pb-pattern-title{font:900 15px/1 Nunito,sans-serif;color:#242222;letter-spacing:.04em}
.pb-pattern-row{display:flex;align-items:center;gap:6px;margin-top:8px}
.pb-chip{display:flex;flex-direction:column;align-items:center;gap:2px;border:0;background:none;padding:2px;cursor:pointer;border-radius:12px}
.pb-chip img{height:46px;width:auto}
.pb-chip b{font:900 15px/1 Anton,Impact,sans-serif;color:#242222;letter-spacing:.03em}
.pb-dot{width:7px;height:7px;border-radius:50%;background:#70257C;opacity:.7}

/* play */
.pb-top{position:absolute;left:50%;top:max(10px,env(safe-area-inset-top));transform:translateX(-50%);display:flex;gap:clamp(34px,4vw,56px);align-items:center;z-index:6;max-width:calc(100vw - 230px);margin-top:clamp(20px,2.6vw,30px)}
.pb-cloud{position:relative;isolation:isolate;padding:16px 14px;max-width:14em;text-wrap:balance;font:800 clamp(16px,1.8vw,23px)/1.15 Nunito,sans-serif;color:#242222;text-align:center;filter:drop-shadow(0 6px 10px rgba(0,40,90,.22))}
.pb-cloud::before{content:"";position:absolute;inset:-36% -13%;z-index:-1;pointer-events:none;background:var(--sc-wide) center/100% 100% no-repeat}
.pb-count::before{inset:-40% -24%;background-image:var(--sc)}
.pb-count{display:flex;align-items:center;gap:6px;padding:12px 8px;max-width:none}
.pb-count svg{width:26px;height:26px}
.pb-count b{font:900 clamp(20px,2.2vw,28px)/1 Nunito,sans-serif}
.pb-lanes{position:absolute;left:50%;z-index:3}
.pb-lane-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.pb-note{position:absolute;display:grid;place-items:center;border-radius:50%;background:#fff;box-shadow:0 0 0 3px rgba(112,37,124,.25),0 6px 10px rgba(0,0,0,.25);will-change:transform}
.pb-note svg{width:62%;height:62%}
.pb-note-hit{animation:pb-noteout .3s ease-out forwards}
.pb-note-miss{opacity:.35;transition:opacity .3s}
@keyframes pb-noteout{to{transform:scale(1.8);opacity:0}}
.pb-inst{position:absolute;transform:translateX(-50%);padding:0;border:0;background:none;cursor:pointer;touch-action:none;transform-origin:50% 100%}
.pb-halo{position:absolute;inset:-14%;border-radius:50%;background:radial-gradient(closest-side,var(--glow),transparent);opacity:0;animation:pb-halo .35s ease-out}
@keyframes pb-halo{0%{opacity:.95;transform:scale(.8)}100%{opacity:0;transform:scale(1.2)}}
.pb-spark{position:absolute;left:50%;top:-10%;width:30%;margin-left:-15%;animation:pb-spark .6s ease-out forwards;filter:drop-shadow(0 0 6px #fff)}
@keyframes pb-spark{from{transform:translateY(0) scale(.7);opacity:1}to{transform:translateY(-60%) scale(1.1);opacity:0}}
/* instrument motion: two classes alternate so every tap restarts the animation */
.pb-i-bongos.pb-pa img{animation:pb-boom1 .22s ease-out}.pb-i-bongos.pb-pb img{animation:pb-boom2 .22s ease-out}
.pb-mat.pb-bongos.pb-pa img{animation:pb-boom1 .22s ease-out}.pb-mat.pb-bongos.pb-pb img{animation:pb-boom2 .22s ease-out}
@keyframes pb-boom1{40%{transform:scale(1.05,.9)}}@keyframes pb-boom2{40%{transform:scale(1.05,.9)}}
.pb-i-shakers.pb-pa img,.pb-mat.pb-shakers.pb-pa img{animation:pb-shake1 .28s ease-in-out}.pb-i-shakers.pb-pb img,.pb-mat.pb-shakers.pb-pb img{animation:pb-shake2 .28s ease-in-out}
@keyframes pb-shake1{25%{transform:rotate(-9deg) translateX(-4%)}75%{transform:rotate(9deg) translateX(4%)}}@keyframes pb-shake2{25%{transform:rotate(-9deg) translateX(-4%)}75%{transform:rotate(9deg) translateX(4%)}}
.pb-i-claves.pb-pa img,.pb-mat.pb-claves.pb-pa img{animation:pb-clack1 .2s ease-out}.pb-i-claves.pb-pb img,.pb-mat.pb-claves.pb-pb img{animation:pb-clack2 .2s ease-out}
@keyframes pb-clack1{35%{transform:scale(.9) rotate(-4deg)}}@keyframes pb-clack2{35%{transform:scale(.9) rotate(-4deg)}}
.pb-countin{position:absolute;left:50%;top:42%;transform:translate(-50%,-50%);z-index:7;font:400 clamp(90px,14vw,170px)/1 Anton,Impact,sans-serif;color:#fff;-webkit-text-stroke:4px #70257C;text-shadow:0 8px 0 #70257C;animation:pb-ci .5s ease-out both}
@keyframes pb-ci{from{transform:translate(-50%,-50%) scale(1.6);opacity:0}}

/* done */
.pb-done{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:8;width:min(540px,92vw);background:#FAF5ED;border-radius:34px;padding:26px 26px 22px;text-align:center;box-shadow:0 0 0 10px rgba(255,255,255,.7),0 22px 44px rgba(0,30,70,.35);animation:pb-pop .45s both}
.pb-done h2{margin:0;font:400 clamp(32px,4vw,46px)/1.05 Anton,Impact,sans-serif;text-transform:uppercase;color:#242222}
.pb-done p{margin:10px 0 14px;font:700 17px/1.4 Nunito,sans-serif;color:#242222}
.pb-done p.pb-award{display:flex;align-items:center;justify-content:center;gap:10px;margin:0 0 14px}
.pb-halo{flex:none;width:46px;height:46px;border-radius:50%;display:grid;place-items:center;font:900 18px/1 Nunito,sans-serif;color:#242222;background:radial-gradient(circle,#fff9c4 52%,#FFE600 56%,#E6B23C 70%,transparent 72%)}
.pb-row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.pb-btn{min-height:50px;padding:0 22px;border-radius:999px;border:3px solid #fff;background:linear-gradient(180deg,#fff38a 0%,#FFE600 50%,#e6b23c 100%);color:#242222;font:900 17px/1 Nunito,sans-serif;cursor:pointer;box-shadow:inset 0 -4px 0 rgba(0,0,0,.12),0 4px 10px rgba(0,30,70,.28)}
.pb-ghost{background:#fff;color:#242222;box-shadow:0 3px 0 rgba(0,0,0,.12)}

.pb-portrait .pb-top{flex-direction:column;gap:30px;top:calc(env(safe-area-inset-top) + 76px);max-width:calc(100vw - 24px)}
.pb-portrait .pb-cloud{font-size:15px;padding:12px 10px}
.pb-portrait .pb-say{top:auto;bottom:max(90px,12vh);left:4vw;right:4vw;width:auto}
.pb-portrait .pb-bus{left:4%;bottom:auto;top:16%;width:70vw}
@media (prefers-reduced-motion: reduce){.pb-bus-go{animation:none}.pb-mat img,.pb-inst img,.pb-halo,.pb-spark,.pb-countin,.pb-say,.pb-start,.pb-done{animation:none!important}}
`
