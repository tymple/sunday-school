// Sunday School Field Trip (tymple.com/sunday): the world behind "Hop with Tenny".
// Phase 2 of field-trip/AUDIT.md: full-screen world map, Big Mama's bus, destination stops, the
// descend-through-the-clouds transition, destination scenes and the shared cotton-cloud UI.
// Assets: field-trip/ in github.com/tymple/sunday-school (temporary derivatives, see field-trip/assets.json).
import * as React from "react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import ChicagoGame from "./ChicagoGame.tsx"
import School, { type Track } from "./School.tsx"
import HaloBoard, { type StickerDef } from "./HaloBoard.tsx"
import { usePlayer, playerAvatar, mamaSay, mamaStop, mamaMute, busSfx } from "./Family.tsx"
import { Puppet, useAvatarManifest, cdnFetch, cssUrl, useCdn } from "./Avatar.tsx"
import PlaceGame, { PLACE_IDS, type PlaceId } from "./Places.tsx"

// ---------------------------------------------------------------- destinations (release flags live here)
export type DestId = "chicago" | "baa" | "salt" | "timbuktu" | "bird-island" | "palmas" | "happy-valley"
export type Dest = {
    id: DestId
    label: string // approved creative destination name
    theme: string // the song / lesson it belongs to
    stop: [number, number] // the yellow stop on the map (MAP_W x MAP_H)
    released: boolean // public; everything else is "Coming soon" unless the preview flag is on
    scene?: string // ground-level plate
}
export const DESTINATIONS: Dest[] = [
    { id: "chicago", label: "Chicago", theme: "Hop with Tenny · Ten Commandments", stop: [625, 571], released: true, scene: "scenes/chicago-courtyard.webp" },
    { id: "baa", label: "Baa, England", theme: "Jesus Loves Me", stop: [1108, 502], released: true },
    { id: "bird-island", label: "Bird Island, China", theme: "His Eye Is on the Sparrow", stop: [1637, 505], released: true },
    { id: "salt", label: "Salt, Jordan", theme: "Feeding the 5,000", stop: [1392, 645], released: true },
    { id: "timbuktu", label: "Timbuktu, Mali", theme: "Books of the Bible", stop: [1135, 827], released: true },
    { id: "palmas", label: "Palmas, Brazil", theme: "Shout Day · Praise on the Beat", stop: [685, 835], released: true },
    { id: "happy-valley", label: "Happy Valley, Australia", theme: "Be a Good Neighbor", stop: [1745, 962], released: true },
]
// The expanded master painting (Dec 2026, tools/prepare_world_map_v2.py): the old 1671x941 map at 1:1, shifted by
// (268, 163), with painted sky above and ocean either side
const MAP_W = 2215
const MAP_H = 1110
// The camera. The painting always fills the screen (no edge of its sky ever shows); the opening view rests on the
// penguins' ice at the bottom edge, so on wide screens a strip of the painted sky is cropped at the top. Water
// (sea-l/sea-r.webp) and sky beyond the painting are only for animations that pass the zoom limits.
const SEA_TOP = 360 // where the side sea strips (map/sea-l.webp, sea-r.webp) start, a little above the horizon
const HORIZON = 402 // where the painted sea meets the sky at the painting's left and right edges (map px)
const ZOOM_MAX = 1.15 // closest zoom, as a multiple of "the painting fills the screen"
function camLimits(vp: { w: number; h: number }) {
    const cover = Math.max(vp.w / MAP_W, vp.h / MAP_H)
    const min = cover
    return { cover, min, max: Math.max(min, cover * ZOOM_MAX) }
}
// keepZoom: animations (the drop from the sky, the dive) may pass the zoom limits; position is still kept on the world
function clampCamTo(c: { s: number; x: number; y: number }, vp: { w: number; h: number }, keepZoom = false) {
    const { min, max } = camLimits(vp)
    const s = keepZoom ? c.s : clamp(c.s, min, max)
    const w = MAP_W * s
    const x = w <= vp.w ? (vp.w - w) / 2 : clamp(c.x, vp.w - w, 0)
    const y = clamp(c.y, vp.h - MAP_H * s, 0)
    return { s, x, y }
}

// the Sunday School building, on the Chicago pier beside the Ferris wheel (map px: part of the painting, so it sits in
// the same place on every screen)
const SCHOOL_PIN = { src: "map/amb/school.webp", x: 683, y: 483, w: 125, h: 62 }
// until they've been to Chicago this visit, a glowing cloud over it says "start here"
let chicagoBeen = false

// where the bus sits when the world opens (bottom-centre of the bus, in map px): where the art painted it
const BUS_HOME = { x: 824, y: 691 }
// map-space size of each bus view: the side views come in layers (body + two wheels that turn as she rolls); the wheels
// are placed by percent of the body canvas, with their rolling radius in map px (rotation = distance / radius)
type BusView = { src: string; w: number; h: number; foot: number; wheels: { src: string; l: number; t: number; s: number }[]; r: number }
const BUS_VIEWS: Record<"right" | "left", BusView> = {
    right: { src: "bus/side-right-body.webp", w: 181, h: 103, foot: 0.99, wheels: [{ src: "bus/side-right-wheel-rear.webp", l: 15.37, t: 71.19, s: 16.63 }, { src: "bus/side-right-wheel-front.webp", l: 72.87, t: 70.76, s: 16.87 }], r: 14.8 },
    left: { src: "bus/side-left-body.webp", w: 176, h: 106, foot: 0.99, wheels: [{ src: "bus/side-left-wheel-front.webp", l: 12.55, t: 70.20, s: 17.63 }, { src: "bus/side-left-wheel-rear.webp", l: 65.68, t: 70.71, s: 17.50 }], r: 15.1 },
}

// ---------------------------------------------------------------- settings (kept between visits)
type Settings = { sound: boolean; calm: boolean; skipTravel: boolean }
const SETTINGS_KEY = "ss-ft-settings"
function loadSettings(): Settings {
    const d: Settings = { sound: true, calm: false, skipTravel: false }
    try {
        return { ...d, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") }
    } catch {
        return d
    }
}
function useSystemReducedMotion() {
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

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
function tween(ms: number, step: (t: number) => void, skip?: () => boolean) {
    return new Promise<void>((done) => {
        if (ms <= 0) {
            step(1)
            return done()
        }
        const t0 = performance.now()
        const tick = (now: number) => {
            const t = skip?.() ? 1 : Math.min(1, (now - t0) / ms)
            step(t)
            if (t < 1) requestAnimationFrame(tick)
            else done()
        }
        requestAnimationFrame(tick)
    })
}

// ---------------------------------------------------------------- the entrance (landing page → world)
// A full-screen Sunday Sky with cotton clouds at different depths. "Get on the bus for a SUNDAY SCHOOL FIELD TRIP!"
// bounces in letter by letter while Big Mama drives in beneath it. The invitation waits until the world's pictures
// have loaded, the letters leave, then the camera sinks: clouds fly up and outward at their own speeds, the world
// rises from the bottom of the screen and the bus settles onto its starting spot on the map. About 5.5 s when the
// pictures are ready. Calm mode / reduced motion: the invitation shows still, then simply fades to the map.
const INTRO_L1 = "Get on the bus for a"
const INTRO_L2 = "SUNDAY SCHOOL FIELD TRIP!"
// cloud centre (vw, vh), width (vw), depth 0 = far … 1 = near
const INTRO_CLOUDS = [
    { x: 40, y: 7, w: 15, d: 0.05 },
    { x: 86, y: 12, w: 22, d: 0.15 },
    { x: 11, y: 17, w: 26, d: 0.2 },
    { x: 69, y: 42, w: 17, d: 0.12 },
    { x: 22, y: 63, w: 30, d: 0.5 },
    { x: 93, y: 72, w: 34, d: 0.62 },
    { x: 3, y: 93, w: 46, d: 0.9 },
    { x: 60, y: 99, w: 52, d: 1 },
]
type IntroPhase = "in" | "out" | "descend" | "calm"
function Letters({ text, from }: { text: string; from: number }) {
    // letters bounce one by one; each word stays together when the line wraps
    let i = from
    return (
        <>
            {text.split(" ").map((w, wi) => (
                <React.Fragment key={wi}>
                    {wi > 0 && " "}
                    <span className="fti-w">
                        {w.split("").map((ch) => (
                            <span key={i} className="fti-ch" style={{ ["--i" as any]: i++ }}>
                                {ch}
                            </span>
                        ))}
                    </span>
                </React.Fragment>
            ))}
        </>
    )
}
export function FieldTripIntro({
    base,
    calm,
    ready,
    skipped,
    target,
    onReveal,
    onDone,
    kid,
    say,
    sound = true,
}: {
    base: string
    calm: boolean
    ready: () => boolean // the world's essential pictures have loaded
    skipped: () => boolean
    target: { x: number; y: number; w: number } // where the map bus will stand (screen px, bottom centre)
    onReveal: () => void // start raising the world
    onDone: () => void
    kid?: React.ReactNode // the child's puppet, waiting by the bus door
    say?: () => Promise<boolean> // Big Mama's loading line: the screen stays up until she has said all of it
    sound?: boolean
}) {
    const [phase, setPhase] = useState<IntroPhase>(calm ? "calm" : "in")
    useEffect(() => {
        let live = true
        const until = async (ms: number, cond: () => boolean = () => true) => {
            const t0 = performance.now()
            while (live && !skipped() && (performance.now() - t0 < ms || !cond())) await wait(60)
        }
        // the bus drives in under the words (from 1.3 s) and screeches to a stop
        const brake = calm ? () => {} : busSfx(base, "brake", { sound, delay: 1950 })
        let spoke = !say
        say?.().finally(() => (spoke = true))
        setTimeout(() => (spoke = true), 12000) // never hold the screen on a stuck line
        const heard = () => ready() && spoke
        ;(async () => {
            if (calm) {
                await until(900, heard)
                if (!live) return
                onReveal()
                setPhase("descend")
                await wait(500)
                if (live) onDone()
                return
            }
            await until(3750, heard) // the fall settles, letters in, bus arrives, a moment to read, the world has loaded and Big Mama has finished
            if (!live) return
            if (skipped()) {
                mamaStop()
                onReveal()
                setPhase("descend")
                await wait(350)
                if (live) onDone()
                return
            }
            setPhase("out")
            await wait(520)
            if (!live) return
            setPhase("descend")
            busSfx(base, "go", { sound }) // and pulls away onto the map
            onReveal()
            await wait(2400)
            if (live) onDone()
        })()
        return () => {
            live = false
            brake()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    const n1 = INTRO_L1.length
    // the bus: centred under the words, then (descending) it drives forward onto its spot on the map
    const settle = phase === "descend" && !calm
    const busStyle: React.CSSProperties = settle ? { left: target.x, top: target.y, width: target.w * 1.15 } : {}
    return (
        <div className={`fti fti-${phase}`} aria-hidden="true">
            <div className="fti-skybg">
                <SkyLoop base={base} />
            </div>
            {INTRO_CLOUDS.map((c, i) => (
                <div
                    key={i}
                    className="fti-cloud"
                    style={{ ["--x" as any]: c.x, ["--y" as any]: c.y, ["--w" as any]: c.w, ["--d" as any]: c.d, ["--ox" as any]: (c.x - 50) * (0.6 + c.d), zIndex: c.d > 0.55 ? 3 : 1 }}
                >
                    <img src={`${base}ui/cotton-cloud.webp`} alt="" draggable={false} style={{ animationDelay: `${-i * 1.3}s` }} />
                </div>
            ))}
            <div className="fti-text">
                <div className="fti-l1">
                    <Letters text={INTRO_L1} from={0} />
                </div>
                <div className="fti-l2">
                    <Letters text={INTRO_L2} from={n1} />
                </div>
            </div>
            <div className={`fti-bus ${settle ? "fti-bus-settle" : ""}`} style={busStyle}>
                <div className="fti-bus-b">
                    <img src={`${base}bus/intro-big-mama.webp`} alt="" draggable={false} />
                </div>
                {/* the child stands by the door, waves, then steps on board as the words leave */}
                {kid && <div className="fti-kid">{kid}</div>}
            </div>
        </div>
    )
}

// ---------------------------------------------------------------- icons (live SVG, no baked UI)
const Icon = {
    home: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3.5 11.2 12 4l8.5 7.2" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M6 10.5V20h4.5v-5.2h3V20H18v-9.5" fill="currentColor" />
        </svg>
    ),
    soundOn: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3.5 9.2v5.6h3.8l4.7 4V5.2l-4.7 4H3.5z" fill="currentColor" />
            <path d="M15.4 8.6a4.8 4.8 0 0 1 0 6.8M17.9 6a8.4 8.4 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
    ),
    soundOff: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3.5 9.2v5.6h3.8l4.7 4V5.2l-4.7 4H3.5z" fill="currentColor" />
            <path d="m15.5 9.5 5 5m0-5-5 5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
    ),
    gear: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
                fill="currentColor"
                fillRule="evenodd"
                d="M10.3 2.5h3.4l.5 2.6a7.6 7.6 0 0 1 1.9 1.1l2.5-.9 1.7 2.9-2 1.7a7.7 7.7 0 0 1 0 2.2l2 1.7-1.7 2.9-2.5-.9a7.6 7.6 0 0 1-1.9 1.1l-.5 2.6h-3.4l-.5-2.6a7.6 7.6 0 0 1-1.9-1.1l-2.5.9-1.7-2.9 2-1.7a7.7 7.7 0 0 1 0-2.2l-2-1.7 1.7-2.9 2.5.9a7.6 7.6 0 0 1 1.9-1.1zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z"
            />
        </svg>
    ),
    list: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2.8a6.6 6.6 0 0 0-6.6 6.6c0 4.9 6.6 11.8 6.6 11.8s6.6-6.9 6.6-11.8A6.6 6.6 0 0 0 12 2.8zm0 9.2a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2z" fill="currentColor" />
        </svg>
    ),
    play: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
        </svg>
    ),
    globe: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" fill="#2f8fd8" />
            <path d="M7 7.5c1.6.3 2.3 1.4 2 2.6-.4 1.4 1.4 1.6 1.6 3 .2 1.3-.8 2.5-.2 3.9M13.5 4.2c-.3 1.4.6 2.2 1.8 2.3 1.6.1 2.1 1.4 1.3 2.6-.7 1 .2 2.2 1.5 2.1 1 0 1.6.5 1.9 1.1M14 15.5c1 .2 1.6 1 1.3 2.2" fill="none" stroke="#5fbf4f" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
    ),
}

// ---------------------------------------------------------------- shared UI pieces
function RoundButton({ kind, label, onClick, children, pressed }: { kind: "purple" | "yellow"; label: string; onClick: () => void; children: React.ReactNode; pressed?: boolean }) {
    return (
        <button type="button" className={`ft-round ft-${kind}`} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
            {children}
        </button>
    )
}

/** Live text on a simple cloud ("original" 1200x660, or "wide" 1500x600 for a row of things); the text sits in its solid middle. */
export function CloudPanel({ base, children, className = "", style, as = "div", cloud = "original", ...rest }: { base: string; children: React.ReactNode; className?: string; style?: React.CSSProperties; as?: "div" | "button"; cloud?: "original" | "wide" } & Record<string, any>) {
    const Tag = as as any
    return (
        <Tag className={`ft-cloud ${className}`} style={{ ...style, ["--cloud" as any]: cssUrl(`${base}ui/simple-cloud-${cloud}.webp`) }} {...rest}>
            <span className="ft-cloud-body">{children}</span>
        </Tag>
    )
}

export function PlayButton({ base, onClick, label = "PLAY" }: { base: string; onClick: () => void; label?: string }) {
    return (
        <CloudPanel base={base} as="button" className="ft-play" onClick={onClick} aria-label={label === "PLAY" ? "Play" : label}>
            <span className="ft-play-word">{label}</span>
            {Icon.play}
        </CloudPanel>
    )
}

function BackToMap({ base, onClick }: { base: string; onClick: () => void }) {
    return (
        <CloudPanel base={base} as="button" cloud="wide" className="ft-backmap" onClick={onClick} aria-label="Back to world map">
            <img src={`${base}bus/side-left.webp`} alt="" draggable={false} />
            <span className="ft-backmap-text">
                Back to
                <br />
                World Map
            </span>
            <span className="ft-backmap-globe">{Icon.globe}</span>
        </CloudPanel>
    )
}

// The cotton-cloud bank the camera flies through between places. "closed" covers the screen.
const VEIL = [
    { x: -38, y: -30, s: 1.5, r: -6, d: 0 },
    { x: 34, y: -36, s: 1.35, r: 5, d: 40 },
    { x: -44, y: 30, s: 1.45, r: 4, d: 80 },
    { x: 40, y: 34, s: 1.55, r: -5, d: 20 },
    { x: 0, y: -4, s: 1.9, r: 0, d: 60 },
    { x: -8, y: 46, s: 1.3, r: 3, d: 100 },
    { x: 10, y: -50, s: 1.25, r: -3, d: 120 },
]
function CloudVeil({ base, closed, dur }: { base: string; closed: boolean; dur: number }) {
    return (
        <div className={`ft-veil ${closed ? "ft-veil-closed" : ""}`} aria-hidden="true" style={{ ["--vdur" as any]: `${dur}ms` }}>
            <div className="ft-veil-wash" />
            {VEIL.map((c, i) => (
                <img
                    key={i}
                    src={`${base}ui/cotton-cloud.webp`}
                    alt=""
                    draggable={false}
                    style={{
                        transitionDelay: `${c.d}ms`,
                        transform: closed
                            ? `translate(-50%, -50%) translate(${c.x * 0.55}vmax, ${c.y * 0.5}vmax) rotate(${c.r}deg) scale(${c.s * 1.25})`
                            : `translate(-50%, -50%) translate(${c.x * 2.2}vmax, ${c.y * 2}vmax) rotate(${c.r}deg) scale(${c.s * 0.9})`,
                    }}
                />
            ))}
        </div>
    )
}

// The landing page's own cloud loop behind the entrance, picked up at the frame the landing page is showing, so the
// sky stays put while the field trip dissolves in over the page.
function SkyLoop({ base }: { base: string }) {
    const ref = useRef<HTMLVideoElement>(null)
    useEffect(() => {
        const v = ref.current
        if (!v) return
        const page = [...document.querySelectorAll("video")].find((x) => x !== v && /\/ui\/sky\.(webm|mp4)/.test(x.currentSrc))
        const sync = () => {
            if (page && page.currentTime) v.currentTime = page.currentTime
            v.play().catch(() => {})
        }
        if (v.readyState >= 1) sync()
        else v.addEventListener("loadedmetadata", sync, { once: true })
        return () => v.removeEventListener("loadedmetadata", sync)
    }, [])
    return (
        <video ref={ref} autoPlay muted loop playsInline preload="auto">
            <source src={`${base}ui/sky.webm`} type="video/webm" />
            <source src={`${base}ui/sky.mp4`} type="video/mp4" />
        </video>
    )
}

// ---------------------------------------------------------------- ambient life on the map (phase 6)
type Amb = { src?: string; x: number; y: number; w?: number; h?: number; pivot?: [number, number]; motion: string; at?: number[][]; frames?: { src: string; x: number; y: number; w: number; h: number }[] }
// the sailboat's loop: a flat ellipse in the open water west of South America (map px, from where it was painted).
// Further away (top of the loop) it is a touch smaller; it turns to face the way it sails.
const SAIL_LOOP = (() => {
    const n = 24, rx = 46, ry = 17, ox = -22
    let k = ""
    const at = (a: number, face: number) => {
        const depth = 1 + 0.06 * Math.sin(a)
        return `{transform:translate(${(ox + rx * Math.cos(a)).toFixed(1)}px,${(ry * Math.sin(a)).toFixed(1)}px) scale(${(face * depth).toFixed(3)},${depth.toFixed(3)})}`
    }
    const faceAt = (a: number) => (Math.sin(a) > 0.02 ? -1 : 1) // along the near side it sails left
    for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2
        const face = faceAt(a)
        // it only ever faces east or west: when it turns round, snap (a scale through 0 reads as a 3D spin)
        if (i > 0 && faceAt(((i - 1) / n) * Math.PI * 2) !== face) k += `${((i / n) * 100 - 0.01).toFixed(2)}%${at(a, -face)}`
        k += `${((i / n) * 100).toFixed(2)}%${at(a, face)}`
    }
    return `@keyframes ft-sail{${k}}`
})()
let ambPromise: Promise<Record<string, Amb>> | null = null
function useAmbient(base: string, on: boolean) {
    const [a, setA] = useState<Record<string, Amb> | null>(null)
    useEffect(() => {
        if (!on) return
        if (!ambPromise) ambPromise = cdnFetch(`${base}map/ambient.json`).then((r) => r.json())
        ambPromise.then(setA).catch(() => setA(null))
    }, [base, on])
    return on ? a : null
}
function Ambient({ base, amb }: { base: string; amb: Record<string, Amb> }) {
    const entries = Object.entries(amb)
    return (
        <div className="ft-amb" aria-hidden="true">
            {entries.map(([k, a], i) => {
                if (a.motion === "ripple")
                    return (a.at || []).map(([x, y, w, h], j) => (
                        <i key={`${k}-${j}`} className="ft-ripple" style={{ left: x - w / 2, top: y - h / 2, width: w, height: h, animationDelay: `${-j * 1.3}s` }} />
                    ))
                if (a.motion === "leap")
                    // a dolphin jump, frame by frame (each frame is painted where it sits in the arc), then back under the water
                    return (a.frames || []).map((f, j) => (
                        <img key={`${k}-${j}`} className="ft-a ft-leap" src={`${base}${f.src}`} alt="" draggable={false} style={{ left: f.x, top: f.y, width: f.w, height: f.h, animationDelay: `${2 + j * 0.28}s` }} />
                    ))
                if (a.motion === "beam")
                    return (
                        <div key={k} className="ft-beam" style={{ left: a.x, top: a.y }}>
                            <i />
                        </div>
                    )
                const [px, py] = a.pivot || [0.5, 1]
                if (a.motion === "circle")
                    // sails a slow loop (the sailboat in the Pacific), rocking as it goes
                    return (
                        <div key={k} className="ft-a ft-m-circle" style={{ left: a.x, top: a.y, width: a.w, height: a.h }}>
                            <img className="ft-m-rock" src={`${base}${a.src}`} alt="" draggable={false} style={{ width: "100%", height: "100%", display: "block", transformOrigin: `${px * 100}% ${py * 100}%` }} />
                        </div>
                    )
                return (
                    <img
                        key={k}
                        className={`ft-a ft-m-${a.motion}`}
                        src={`${base}${a.src}`}
                        alt=""
                        draggable={false}
                        style={{ left: a.x, top: a.y, width: a.w, height: a.h, transformOrigin: `${px * 100}% ${py * 100}%`, animationDelay: `${-((i * 1.7) % 9)}s`, animationDuration: a.motion === "drift" ? `${46 + i * 9}s` : undefined }}
                    />
                )
            })}
        </div>
    )
}

// ---------------------------------------------------------------- the world map
type Cam = { s: number; x: number; y: number }
type Bus = { x: number; y: number; face: "right" | "left"; moving: boolean }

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

function WorldMap({
    base,
    vp,
    cam,
    setCam,
    bus,
    setBus,
    busLocked,
    selected,
    onSelect,
    onGo,
    preview,
    calm,
    below = false,
    busHidden = false,
}: {
    below?: boolean // during the entrance the world waits below the screen, then rises
    busHidden?: boolean // the entrance's bus is standing in for it
    base: string
    vp: { w: number; h: number }
    cam: Cam
    setCam: (c: Cam) => void
    bus: Bus
    setBus: (b: Bus | ((b: Bus) => Bus)) => void
    busLocked: boolean
    selected: DestId | null
    onSelect: (id: DestId | null) => void
    onGo: (id: DestId) => void
    preview: boolean
    calm: boolean
}) {
    const layer = useRef<HTMLDivElement>(null)
    const idle = useRef<ReturnType<typeof setTimeout> | null>(null)
    const drag = useRef<{ kind: "pan" | "bus"; id: number; sx: number; sy: number; cam: Cam; moved: boolean; lx?: number; ly?: number } | null>(null)
    const edgeRaf = useRef(0)
    const pinch = useRef<Map<number, { x: number; y: number }>>(new Map())
    const busRef = useRef(bus)
    busRef.current = bus
    const lockedRef = useRef(busLocked)
    lockedRef.current = busLocked
    const camRef = useRef(cam)
    camRef.current = cam

    const lim = camLimits(vp)
    const clampCam = useCallback((c: Cam): Cam => clampCamTo(c, vp), [vp])
    const toMap = (cx: number, cy: number) => {
        const c = camRef.current
        return { x: (cx - c.x) / c.s, y: (cy - c.y) / c.s }
    }


    const onPointerDown = (e: React.PointerEvent) => {
        const el = e.target as HTMLElement
        if (el.closest("button,.ft-card,.ft-stop-name")) return
        pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        const onBus = !!el.closest(".ft-bus")
        if (busLocked && onBus) return
        drag.current = { kind: onBus ? "bus" : "pan", id: e.pointerId, sx: e.clientX, sy: e.clientY, cam: camRef.current, moved: false }
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    // the bus follows the finger (a little above it, so the finger doesn't hide her)
    const busUnder = (cx: number, cy: number) => {
        const m = toMap(cx, cy + 30)
        const b = busRef.current
        if (Math.abs(m.x - b.x) < 0.01 && Math.abs(m.y - b.y) < 0.01) return
        setBus({ x: clamp(m.x, 80, MAP_W - 80), y: clamp(m.y, 323, MAP_H - 20), face: Math.abs(m.x - b.x) < 0.5 ? b.face : m.x > b.x ? "right" : "left", moving: true })
        // a held, unmoving finger parks the bus: no engine shake, no smoke
        if (idle.current) clearTimeout(idle.current)
        idle.current = setTimeout(() => setBus((o) => ({ ...o, moving: false })), 140)
    }
    // while the bus is held near an edge, pan the map that way (faster the closer to the edge), keeping her under the finger
    const edgeLast = useRef(0)
    const edgeTick = (now: number) => {
        const dt = edgeLast.current ? clamp(now - edgeLast.current, 0, 50) : 16
        edgeLast.current = now
        const d = drag.current
        if (!d || d.kind !== "bus" || d.lx === undefined || d.ly === undefined || pinch.current.size > 1) return void ((edgeRaf.current = 0), (edgeLast.current = 0))
        const ex = Math.min(80, vp.w * 0.16), ey = Math.min(80, vp.h * 0.1)
        const push = (p: number, lo: number, hi: number, e: number) => (p < lo + e ? (lo + e - p) / e : p > hi - e ? -(p - (hi - e)) / e : 0)
        // up to ~950 px/s across, ~700 px/s up and down
        const vx = 0.95 * dt * clamp(push(d.lx, 0, vp.w, ex), -1, 1)
        const vy = 0.7 * dt * clamp(push(d.ly, 90, vp.h, ey), -1, 1)
        const c = camRef.current
        const n = vx || vy ? clampCam({ s: c.s, x: c.x + vx, y: c.y + vy }) : c
        if (Math.abs(n.x - c.x) < 0.1 && Math.abs(n.y - c.y) < 0.1) return void ((edgeRaf.current = 0), (edgeLast.current = 0))
        camRef.current = n
        setCam(n)
        busUnder(d.lx, d.ly)
        edgeRaf.current = requestAnimationFrame(edgeTick)
    }
    useEffect(() => () => cancelAnimationFrame(edgeRaf.current), [])
    const onPointerMove = (e: React.PointerEvent) => {
        if (pinch.current.has(e.pointerId)) pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        const d = drag.current
        if (pinch.current.size === 2 && d) {
            // two fingers: zoom around their midpoint
            const [a, b] = Array.from(pinch.current.values())
            const dist = Math.hypot(a.x - b.x, a.y - b.y)
            const prev = (d as any).pd as number | undefined
            ;(d as any).pd = dist
            if (prev) {
                const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
                const c = camRef.current
                const s = clamp(c.s * (dist / prev), lim.min, lim.max)
                setCam(clampCam({ s, x: mx - ((mx - c.x) / c.s) * s, y: my - ((my - c.y) / c.s) * s }))
            }
            d.moved = true
            return
        }
        if (d && d.id === e.pointerId) {
            const dx = e.clientX - d.sx, dy = e.clientY - d.sy
            if (Math.hypot(dx, dy) > 4) d.moved = true
            if (d.kind === "pan") setCam(clampCam({ s: d.cam.s, x: d.cam.x + dx, y: d.cam.y + dy }))
            else {
                d.lx = e.clientX
                d.ly = e.clientY
                busUnder(e.clientX, e.clientY)
                // dragged to the edge of the screen: the map slides along so she can keep driving
                if (!edgeRaf.current) edgeRaf.current = requestAnimationFrame(edgeTick)
            }
            return
        }
    }
    const onPointerUp = (e: React.PointerEvent) => {
        pinch.current.delete(e.pointerId)
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        drag.current = null
        cancelAnimationFrame(edgeRaf.current)
        edgeRaf.current = 0
        edgeLast.current = 0
        if (d.kind === "bus") {
            setBus((b) => ({ ...b, moving: false }))
            // a bus dropped near a stop offers that stop (never travels on its own)
            const b = busRef.current
            const near = DESTINATIONS.map((t) => ({ t, d: Math.hypot(t.stop[0] - b.x, t.stop[1] - (b.y - 40)) })).sort((a, c) => a.d - c.d)[0]
            if (near && near.d < 110) onSelect(near.t.id)
        } else if (!d.moved) onSelect(null)
    }
    const onWheel = (e: React.WheelEvent) => {
        const c = camRef.current
        const s = clamp(c.s * Math.exp(-e.deltaY * 0.0015), lim.min, lim.max)
        setCam(clampCam({ s, x: e.clientX - ((e.clientX - c.x) / c.s) * s, y: e.clientY - ((e.clientY - c.y) / c.s) * s }))
    }

    const view = BUS_VIEWS[bus.face]
    const amb = useAmbient(base, !calm)
    return (
        <div className={`ft-mapview ${below ? "ft-below" : ""}`} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel}>
            <div ref={layer} className="ft-map" style={{ width: MAP_W, height: MAP_H, transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.s})`, ["--inv" as any]: 1 / cam.s }}>
                <div className="ft-sky" />
                <div className="ft-sea ft-sea-l" style={{ ["--tile" as any]: cssUrl(`${base}map/sea-l.webp`) }} />
                <div className="ft-sea ft-sea-r" style={{ ["--tile" as any]: cssUrl(`${base}map/sea-r.webp`) }} />
                <img className="ft-map-plate" src={`${base}map/world-map.webp`} alt="" draggable={false} />
                {amb && <img className="ft-map-plate" src={`${base}map/world-map-live.webp`} alt="" draggable={false} />}
                {amb && <Ambient base={base} amb={amb} />}
                <img className="ft-landmark" src={`${base}${SCHOOL_PIN.src}`} alt="" draggable={false} style={{ left: SCHOOL_PIN.x, top: SCHOOL_PIN.y, width: SCHOOL_PIN.w, height: SCHOOL_PIN.h }} />
                {DESTINATIONS.map((d) => {
                    const open = d.released || preview
                    const sel = selected === d.id
                    return (
                        <div key={d.id} className={`ft-stop ${sel ? "ft-stop-sel" : ""} ${open ? "" : "ft-stop-soon"}`} style={{ left: d.stop[0], top: d.stop[1] }}>
                            <button type="button" className="ft-stop-hit" aria-label={`${d.label}${open ? "" : ", coming soon"}`} aria-expanded={sel} onClick={() => onSelect(sel ? null : d.id)}>
                            </button>
                            {/* the name tag is part of the button's target too (the button itself is what screen readers use) */}
                            <span className="ft-stop-name" aria-hidden="true" onClick={() => onSelect(sel ? null : d.id)}>
                                {d.label}
                            </span>
                            {d.id === "chicago" && !sel && !chicagoBeen && !selected && !bus.moving && !busHidden && (
                                <button type="button" className="ft-first" style={{ ["--cloud" as any]: cssUrl(`${base}ui/simple-cloud-original.webp`) }} onClick={() => onSelect(d.id)}>
                                    <span>Start here!</span>
                                    <small>Hop with Tenny in Chicago</small>
                                </button>
                            )}
                            {sel && (
                                <div className="ft-card" role="dialog" aria-label={d.label}>
                                    <strong>{d.label}</strong>
                                    <span className="ft-card-theme">{d.theme}</span>
                                    {open ? (
                                        <button type="button" className="ft-go" onClick={() => onGo(d.id)} autoFocus>
                                            Let’s go! {Icon.play}
                                        </button>
                                    ) : (
                                        <span className="ft-soon">Coming soon</span>
                                    )}
                                    {open && !d.released && <span className="ft-preview-tag">Preview only</span>}
                                </div>
                            )}
                        </div>
                    )
                })}
                <div
                    className={`ft-bus ${bus.moving ? "ft-bus-moving" : ""} ${busHidden ? "ft-bus-hidden" : ""}`}
                    style={{ left: bus.x, top: bus.y, width: view.w, height: view.h, transform: `translate(-50%, -${view.foot * 100}%)` }}
                    aria-label="Big Mama’s Sunday School bus"
                    role="img"
                >
                    <div className="ft-bus-body">
                        {view.wheels.map((w, i) => (
                            // rolled by how far she has come (x / radius): clockwise going right, back again going left
                            <img key={`${bus.face}-${i}`} className="ft-wheel" src={`${base}${w.src}`} alt="" draggable={false} style={{ left: `${w.l}%`, top: `${w.t}%`, width: `${w.s}%`, height: "auto", transform: `rotate(${((bus.x / view.r) * 180) / Math.PI}deg)` }} />
                        ))}
                        <img className="ft-bus-shell" src={`${base}${view.src}`} alt="" draggable={false} />
                    </div>
                    <span className={`ft-exhaust ft-exhaust-${bus.face}`} aria-hidden="true">
                        <i />
                        <i />
                        <i />
                    </span>
                </div>
            </div>
        </div>
    )
}

// ---------------------------------------------------------------- a destination at ground level
function DestinationScene({ base, dest, landing, onBack, onHome, game, quick, sound, onTrack, music, onHalo }: { base: string; dest: Dest; landing: boolean; onBack: () => void; onHome: () => void; game?: GameAssets; quick: boolean; sound: boolean; onTrack?: (e: string, d?: Record<string, any>) => void; music: Track[]; onHalo: () => void }) {
    // Chicago: Big Mama's bus drops us at the Sunday School first (locker, chalk), then out the back to the courtyard
    // for Tenny's hopscotch; "Visit the school" turns back to the hallway
    const [place, setPlace] = useState<"courtyard" | "school">("school")
    useEffect(() => {
        if (dest.id === "chicago") chicagoBeen = true // the map's "start here" cloud has done its job
    }, [dest.id])
    const [entry, setEntry] = useState<"arrive" | "visit">("arrive")
    const [chalk, setChalk] = useState(false)
    const [outBack, setOutBack] = useState(false) // the courtyard has taken over from the school's last video
    const [fading, setFading] = useState(false) // ...and fades in over that video's last frame
    const fromSchool = async () => {
        onTrack?.("turn", { to: "courtyard" })
        setPlace("courtyard")
        setOutBack(true)
        if (quick) return
        setFading(true)
        await wait(650)
        setFading(false)
    }
    const [pan, setPan] = useState<null | "toSchool" | "toCourt">(null)
    const turn = async (to: "courtyard" | "school") => {
        if (to === "school") setEntry("visit")
        if (pan) return
        onTrack?.("turn", { to })
        if (quick) return setPlace(to)
        setPan(to === "school" ? "toSchool" : "toCourt")
        await wait(380)
        setPlace(to)
        await wait(420)
        setPan(null)
    }
    const cloudBg = cssUrl(`${base}ui/cotton-cloud.webp`)
    return (
        <div className={`ft-scene ${landing ? "ft-scene-landing" : ""}`}>
            {dest.id === "chicago" && game ? (
                <div className={`ft-scene-live ${pan ? `ft-pan ft-${pan} ft-pan-${place}` : ""}`}>
                    {(place === "school" || fading) && (
                        <School
                            base={base}
                            quick={quick}
                            sound={sound}
                            tracks={music}
                            cloudBg={cloudBg}
                            entry={entry}
                            landing={landing}
                            chalk={chalk}
                            onChalk={() => setChalk(true)}
                            onCourtyard={fromSchool}
                            onHalo={onHalo}
                            onTrack={onTrack}
                        />
                    )}
                    {place === "courtyard" && (
                        <div className={`ft-court ${fading ? "ft-court-in" : ""}`}>
                        <ChicagoGame
                            base={base}
                            game={game.game}
                            clips={game.clips}
                            bigMama={game.bigMama}
                            sound={sound}
                            quick={quick}
                            landing={landing}
                            cloudBg={cloudBg}
                            onTrack={onTrack}
                            onMap={onBack}
                            onBoard={onHalo}
                            onSchool={() => turn("school")}
                            parked={outBack}
                            PlayButton={PlayButton}
                        />
                        </div>
                    )}
                </div>
            ) : (PLACE_IDS as string[]).includes(dest.id) && game ? (
                <div className="ft-scene-live">
                    <PlaceGame base={base} id={dest.id as PlaceId} sound={sound} quick={quick} dingSrc={`${game.game}/sfx/ding.mp3`} PlayButton={PlayButton} onTrack={onTrack} onMap={onBack} onBoard={onHalo} bigMama={game.bigMama} />
                </div>
            ) : dest.scene ? (
                <img className="ft-scene-plate" src={`${base}${dest.scene}`} alt={`${dest.label}, ground level`} draggable={false} />
            ) : (
                <div className="ft-scene-missing">
                    <p>
                        {dest.label}
                        <br />
                        <small>Scene coming soon</small>
                    </p>
                </div>
            )}
            <div className="ft-hud ft-hud-bl">
                <RoundButton kind="purple" label="Home" onClick={onHome}>
                    {Icon.home}
                </RoundButton>
                <BackToMap base={base} onClick={onBack} />
            </div>
        </div>
    )
}

// ---------------------------------------------------------------- the whole trip
type Stage = "map" | "dest"
export type GameAssets = { game: string; clips: string; bigMama: string; stickers: StickerDef[]; hopPin?: string } // hopPin: the landing page's "Hop with Tenny!" button art
export default function FieldTrip({
    base,
    open,
    onExit,
    game,
    onTrack,
    preview = false,
    music = [],
    goTo = null,
}: {
    base: string
    open: boolean
    onExit: () => void
    game?: GameAssets // the existing Tenny game content (voice-over, scenes, clips)
    onTrack?: (e: string, d?: Record<string, any>) => void
    preview?: boolean
    music?: Track[] // boombox songs (original recordings only)
    goTo?: DestId | null // open straight on the way to this place (the empty sticker board's Hop with Tenny)
}) {
    useCdn()
    const vp = useViewport()
    const sysReduced = useSystemReducedMotion()
    const [settings, setSettingsState] = useState<Settings>(() => (typeof window === "undefined" ? { sound: true, calm: false, skipTravel: false } : loadSettings()))
    // the sound button mutes Big Mama too, even mid-line
    useEffect(() => {
        mamaMute(!settings.sound)
        return () => mamaMute(false)
    }, [settings.sound])
    const setSettings = (s: Partial<Settings>) =>
        setSettingsState((o) => {
            const n = { ...o, ...s }
            try {
                localStorage.setItem(SETTINGS_KEY, JSON.stringify(n))
            } catch {}
            return n
        })
    const calm = sysReduced // the device's reduced-motion setting (the in-game settings sheet is gone)
    const quick = calm

    const [stage, setStage] = useState<Stage>("map")
    const [destId, setDestId] = useState<DestId | null>(null)
    const [selected, setSelected] = useState<DestId | null>(null)
    const [veil, setVeil] = useState(true)
    const [busy, setBusy] = useState(false)
    const [landing, setLanding] = useState(false)
    const [showList, setShowList] = useState(false)
    const [showHalo, setShowHalo] = useState(false)
    // the profile button shows the child's own avatar (guests keep the halo ring)
    const who = usePlayer()
    const avatarM = useAvatarManifest(base)
    // a trip asked for from outside (or from the sticker board) starts once the camera is free
    const [pendingGo, setPendingGo] = useState<DestId | null>(null)
    useEffect(() => {
        if (open && goTo) setPendingGo(goTo)
    }, [open, goTo])
    const skipRef = useRef(false)
    const savedCam = useRef<Cam | null>(null)

    const { cover, min: minS } = camLimits(vp)
    const fitCam = useCallback((s: number, cx = BUS_HOME.x, cy = MAP_H / 2): Cam => clampCamTo({ s, x: vp.w / 2 - cx * s, y: vp.h / 2 - cy * s }, vp, true), [vp])
    // the opening view: the whole world, sky on top, the penguins' ice on the bottom edge (phones: on the bus, moved
    // left just enough that Chicago's "Start here!" cloud, about 300px wide on screen, is fully in view)
    const chicagoStop = DESTINATIONS.find((d) => d.id === "chicago")!.stop
    const homeCam = () => fitCam(minS, vp.w < vp.h ? Math.min(BUS_HOME.x, chicagoStop[0] + (vp.w / 2 - 160) / minS) : MAP_W / 2, MAP_H)
    const [brake, setBrake] = useState(false)
    const [cam, setCamState] = useState<Cam>(() => ({ s: 1, x: 0, y: 0 }))
    const camRef = useRef(cam)
    const setCam = useCallback((c: Cam) => {
        camRef.current = c
        setCamState(c)
    }, [])
    const [bus, setBusState] = useState<Bus>({ x: BUS_HOME.x, y: BUS_HOME.y, face: "right", moving: false })
    const busRef = useRef(bus)
    const setBus = useCallback((b: Bus | ((b: Bus) => Bus)) => {
        setBusState((o) => {
            const n = typeof b === "function" ? b(o) : b
            busRef.current = n
            return n
        })
    }, [])

    // keep the camera valid when the window changes size (phone rotation included)
    useEffect(() => {
        const c = camRef.current
        setCam(clampCamTo(c, vp))
    }, [vp, setCam])

    // lock the page behind while the world is open
    useEffect(() => {
        if (!open) return
        const html = document.documentElement
        const prev = html.style.overflow
        html.style.overflow = "hidden"
        return () => {
            html.style.overflow = prev
        }
    }, [open])

    // Arrival from the landing page: the entrance (FieldTripIntro) plays over the world, which waits below the
    // screen at its opening view; the world's pictures load meanwhile.
    const [intro, setIntro] = useState(false)
    const [rising, setRising] = useState(false) // the world is coming up from below
    const loaded = useRef(false)
    useEffect(() => {
        if (!open) return
        skipRef.current = false
        setStage("map")
        setDestId(null)
        setSelected(null)
        setVeil(false)
        setCam(homeCam())
        setBus({ x: BUS_HOME.x, y: BUS_HOME.y, face: "right", moving: false })
        setBusy(true)
        setRising(false)
        setIntro(true)
        loaded.current = false
        const srcs = [`${base}map/world-map.webp`, `${base}map/sea-l.webp`, `${base}map/sea-r.webp`, `${base}bus/side-right-body.webp`, `${base}bus/side-left-body.webp`]
        if (!calm) srcs.push(`${base}map/world-map-live.webp`)
        Promise.all(
            srcs.map((src) => {
                const im = new Image()
                im.src = src
                return (im.decode ? im.decode() : new Promise((r) => (im.onload = r))).catch(() => {})
            })
        ).then(() => (loaded.current = true))
        // never hold the invitation forever on a slow connection
        const t = setTimeout(() => (loaded.current = true), 12000)
        return () => clearTimeout(t)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    // Travel: the bus drives to the stop, brakes, then the camera dives through the clouds to ground level.
    const go = async (id: DestId) => {
        const d = DESTINATIONS.find((x) => x.id === id)!
        if (busy) return
        setBusy(true)
        setSelected(null)
        setShowList(false)
        mamaStop()
        skipRef.current = false
        savedCam.current = camRef.current
        const from = { ...busRef.current }
        const face: Bus["face"] = d.stop[0] >= from.x ? "right" : "left"
        const to = { x: d.stop[0] + (face === "right" ? -70 : 70), y: d.stop[1] + 48 }
        const dist = Math.hypot(to.x - from.x, to.y - from.y)
        // an arc so the trip reads as travel, not a slide (and magically over the water)
        const ctrl = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - Math.min(160, dist * 0.35) }
        const dur = quick ? 0 : clamp(dist * 2.1, 700, 2200)
        // the engine zooms as the bus pulls away; the tires screech just before it stops
        if (!quick) {
            const goSfx = busSfx(base, "go", { sound: settings.sound })
            setTimeout(goSfx, Math.max(0, dur - 420))
            busSfx(base, "brake", { sound: settings.sound, delay: Math.max(0, dur - 380) })
        }
        await tween(dur, (t) => {
            const k = easeInOut(t)
            const u = 1 - k
            setBus({ x: u * u * from.x + 2 * u * k * ctrl.x + k * k * to.x, y: u * u * from.y + 2 * u * k * ctrl.y + k * k * to.y, face, moving: t < 1 })
        }, () => skipRef.current)
        setBus((b) => ({ ...b, moving: false }))
        if (!quick) {
            setBrake(true)
            await wait(skipRef.current ? 0 : 420)
            setBrake(false)
        }
        // dive: zoom onto the stop while the cloud bank closes in
        const c0 = camRef.current
        const c1s = clamp(c0.s * 3.2, cover, cover * 6)
        const c1 = { s: c1s, x: vp.w / 2 - d.stop[0] * c1s, y: vp.h / 2 - d.stop[1] * c1s }
        setVeil(true)
        await tween(quick ? 0 : 1100, (t) => {
            const k = easeInOut(t)
            setCam({ s: c0.s + (c1.s - c0.s) * k, x: c0.x + (c1.x - c0.x) * k, y: c0.y + (c1.y - c0.y) * k })
        }, () => skipRef.current)
        await wait(quick ? 60 : 250)
        setDestId(id)
        setStage("dest")
        setLanding(true)
        await wait(40)
        setVeil(false)
        setLanding(false) // the scene settles from just above the ground to ground level (CSS transition)
        await wait(quick ? 0 : 900)
        setBusy(false)
    }

    useEffect(() => {
        if (!pendingGo || busy || stage !== "map") return
        const id = pendingGo
        setPendingGo(null)
        go(id)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pendingGo, busy, stage])

    // Back to the map: rise through the clouds and land on the camera the child left.
    const backToMap = async () => {
        if (busy) return
        setBusy(true)
        skipRef.current = false
        setVeil(true)
        await wait(quick ? 60 : 650)
        const back = savedCam.current || homeCam()
        const s0 = back.s * 1.35
        const from = { s: s0, x: vp.w / 2 - ((vp.w / 2 - back.x) / back.s) * s0, y: vp.h / 2 - ((vp.h / 2 - back.y) / back.s) * s0 }
        setStage("map")
        setDestId(null)
        setCam(from)
        await wait(40)
        setVeil(false)
        await tween(quick ? 0 : 1000, (t) => {
            const k = easeOut(t)
            setCam({ s: from.s + (back.s - from.s) * k, x: from.x + (back.x - from.x) * k, y: from.y + (back.y - from.y) * k })
        }, () => skipRef.current)
        setBusy(false)
        mamaSay(base, Math.random() < 0.6 ? "trip-return" : "win-5", { sound: settings.sound })
    }

    const exit = async () => {
        mamaSay(base, "bye", { sound: settings.sound })
        setVeil(true)
        await wait(quick ? 0 : 500)
        onExit()
    }

    // pause the ambient animation while the tab is hidden
    const [hidden, setHidden] = useState(false)
    useEffect(() => {
        const f = () => setHidden(document.hidden)
        document.addEventListener("visibilitychange", f)
        return () => document.removeEventListener("visibilitychange", f)
    }, [])

    // Escape closes popovers, then goes back a level
    useEffect(() => {
        if (!open) return
        const k = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return
            if (showList) setShowList(false)
            else if (selected) setSelected(null)
            else if (stage === "dest") backToMap()
        }
        window.addEventListener("keydown", k)
        return () => window.removeEventListener("keydown", k)
    })

    if (!open || typeof document === "undefined") return null
    const dest = destId ? DESTINATIONS.find((d) => d.id === destId)! : null
    const vdur = quick ? 220 : 900

    return createPortal(
        <div
            className={`ft-root ${calm ? "ft-calm" : intro && !rising ? "ft-arriving" : ""} ${brake ? "ft-braking" : ""} ${hidden ? "ft-paused" : ""}`}
            role="application"
            aria-label="Sunday School Field Trip"
            onScrollCapture={(e) => {
                const t = e.target as HTMLElement
                if (t.scrollTop || t.scrollLeft) t.scrollTop = t.scrollLeft = 0
            }}
        >
            <style>{FIELD_TRIP_CSS}</style>
            {stage === "map" && (
                <WorldMap
                    base={base}
                    vp={vp}
                    cam={cam}
                    setCam={setCam}
                    bus={bus}
                    setBus={setBus}
                    busLocked={busy}
                    selected={selected}
                    onSelect={setSelected}
                    onGo={go}
                    preview={preview}
                    calm={calm}
                    below={intro && !rising && !calm}
                    busHidden={intro}
                />
            )}
            {intro && stage === "map" && (
                <FieldTripIntro
                    base={base}
                    calm={quick}
                    ready={() => loaded.current}
                    skipped={() => skipRef.current}
                    target={{ x: cam.x + BUS_HOME.x * cam.s, y: cam.y + BUS_HOME.y * cam.s, w: BUS_VIEWS.right.w * cam.s }}
                    onReveal={() => setRising(true)}
                    kid={playerAvatar(who) ? <Puppet base={base} m={avatarM} a={playerAvatar(who)!} /> : undefined}
                    say={() => mamaSay(base, "trip-loading", { sound: settings.sound })}
                    sound={settings.sound}
                    onDone={() => {
                        setIntro(false)
                        setBusy(false)
                        if (!goTo) mamaSay(base, "trip-map", { sound: settings.sound })
                    }}
                />
            )}
            {stage === "dest" && dest && (
                <DestinationScene
                    base={base}
                    dest={dest}
                    landing={landing}
                    onBack={backToMap}
                    onHome={exit}
                    game={game}
                    quick={quick}
                    sound={settings.sound}
                    onTrack={onTrack}
                    music={music}
                    onHalo={() => setShowHalo(true)}
                />
            )}

            {stage === "map" && (
                <>
                    <div className="ft-hud ft-hud-tl">
                        <RoundButton kind="purple" label="Home" onClick={exit}>
                            {Icon.home}
                        </RoundButton>
                    </div>
                    <div className="ft-hud ft-hud-bl">
                        <button type="button" className="ft-listbtn" onClick={() => setShowList((s) => !s)} aria-expanded={showList}>
                            {Icon.list} Places
                        </button>
                    </div>
                </>
            )}
            <div className="ft-hud ft-hud-tr">
                {stage === "map" && (
                    <button type="button" className={`ft-round ft-halo ${playerAvatar(who) ? "ft-me" : ""}`} aria-label="My profile, stickers and Halo Score" title="My profile" onClick={() => setShowHalo(true)}>
                        {playerAvatar(who) ? <Puppet base={base} m={avatarM} a={playerAvatar(who)!} view="head" /> : <span />}
                    </button>
                )}
                <RoundButton kind="yellow" label={settings.sound ? "Sound on" : "Sound off"} pressed={!settings.sound} onClick={() => setSettings({ sound: !settings.sound })}>
                    {settings.sound ? Icon.soundOn : Icon.soundOff}
                </RoundButton>
            </div>

            {showList && stage === "map" && (
                <div className="ft-sheet ft-places" role="dialog" aria-label="Places to visit">
                    <div className="ft-sheet-head">
                        <img className="ft-mama" src={`${base}ui/big-mama-face.webp`} alt="" draggable={false} />
                        <h2>Where to, baby?</h2>
                        <button type="button" className="ft-x" aria-label="Close" onClick={() => setShowList(false)}>
                            ×
                        </button>
                    </div>
                    <ul>
                        {DESTINATIONS.map((d) => {
                            const ok = d.released || preview
                            return (
                                <li key={d.id}>
                                    <button type="button" disabled={!ok || busy} onClick={() => go(d.id)}>
                                        <strong>{d.label}</strong>
                                        <span>{ok ? d.theme : "Coming soon"}</span>
                                    </button>
                                </li>
                            )
                        })}
                    </ul>
                </div>
            )}

            {showHalo && (
                <HaloBoard
                    base={base}
                    stickers={game?.stickers || []}
                    onClose={() => setShowHalo(false)}
                    hopSrc={game?.hopPin}
                    onHop={() => {
                        setShowHalo(false)
                        setPendingGo("chicago")
                    }}
                />
            )}
            <CloudVeil base={base} closed={veil} dur={vdur} />
        </div>,
        document.body
    )
}

// ---------------------------------------------------------------- styles
export const FIELD_TRIP_CSS = `
@import url("https://fonts.googleapis.com/css2?family=Anton&family=Nunito:wght@700;800;900&display=swap");
.ft-root{position:fixed;inset:0;z-index:2147483000;overflow:hidden;overflow:clip;background:#7fb7e6;font-family:Nunito,system-ui,sans-serif;color:#242222;-webkit-tap-highlight-color:transparent;touch-action:none;user-select:none;-webkit-user-select:none}
.ft-root *{box-sizing:border-box}
/* Arriving from the landing page we fall through its sky: the page drops away upward (SundaySchool.tsx), this
   layer starts see-through over the same cloud loop, and the entrance's clouds rush up from below and settle.
   With reduced motion the entrance simply fades in. */
.ft-root.ft-arriving{background:transparent}
.ft-arriving .ft-mapview{visibility:hidden} /* it waits below the screen, but its sky reaches up over it */
.ft-calm{animation:ft-open .3s ease both}
@keyframes ft-open{from{opacity:0}}
.ft-root button{font-family:inherit}
.ft-root :focus-visible{outline:4px solid #005BAA;outline-offset:3px}

/* map */
.ft-mapview{position:absolute;inset:0;cursor:grab;overflow:hidden;overflow:clip}
/* the entrance: the world waits below the screen, then rises as the camera sinks through the clouds */
.ft-mapview{transition:transform 2.3s cubic-bezier(.3,.62,.2,1)}
.ft-mapview.ft-below{transform:translateY(105%);transition:none}
.ft-bus-hidden{visibility:hidden}
.fti{position:absolute;inset:0;z-index:45;overflow:hidden;pointer-events:none}
.fti-skybg{position:absolute;inset:0;background:#7fb7e6;transition:opacity 1.5s .55s ease}
.fti-in .fti-skybg{animation:fti-skyin .5s .75s ease backwards}
@keyframes fti-skyin{from{opacity:0}}
.fti-skybg video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.fti-descend .fti-skybg{opacity:0}
.fti-calm.fti-descend{opacity:0;transition:opacity .5s ease}
.fti-cloud{position:absolute;left:calc(var(--x) * 1vw);top:calc(var(--y) * 1vh);width:calc(var(--w) * 1vw);min-width:calc(var(--w) * 4.2px);transform:translate(-50%,-50%);filter:blur(calc((1 - var(--d)) * 1.6px));opacity:calc(.72 + var(--d) * .28);transition:transform 2.2s cubic-bezier(.55,0,.75,.35),opacity 1.6s .6s ease}
.fti-in .fti-cloud{animation:fti-rise 1.6s cubic-bezier(.12,.7,.25,1) .15s backwards}
@keyframes fti-rise{from{transform:translate(-50%,-50%) translate(calc(var(--ox) * -.6vw),calc((70 + var(--d) * 110) * 1vh)) scale(calc(1 + var(--d) * .7));opacity:0}}
.fti-cloud img{width:100%;display:block;animation:fti-bob 7s ease-in-out infinite alternate}
@keyframes fti-bob{from{transform:translate(-1.5%,0)}to{transform:translate(1.5%,-4%)}}
.fti-descend .fti-cloud{transform:translate(-50%,-50%) translate(calc(var(--ox) * 1vw),calc((-55 - var(--d) * 95) * 1vh)) scale(calc(1 + var(--d) * .9));opacity:0}
.fti-text{position:absolute;left:50%;top:31%;transform:translate(-50%,-50%);width:min(94vw,1100px);text-align:center;z-index:2}
.fti-l1{font:800 clamp(22px,3.3vw,44px)/1.15 Nunito,system-ui,sans-serif;color:#fff;text-shadow:0 3px 0 rgba(0,50,110,.22),0 8px 18px rgba(0,50,110,.2)}
.fti-l2{margin-top:.12em;font:400 clamp(38px,7.2vw,104px)/1 Anton,Impact,sans-serif;color:#FFE600;letter-spacing:.01em;text-shadow:0 4px 0 #d6a400,0 7px 0 rgba(120,80,0,.35),0 14px 24px rgba(0,50,110,.3)}
.fti-w{white-space:nowrap}
.fti-ch{display:inline-block;opacity:0}
.fti-in .fti-ch,.fti-calm .fti-ch{animation:fti-chin .75s cubic-bezier(.3,1.7,.5,1) calc(1.15s + var(--i) * 32ms) both}
.fti-calm .fti-ch{animation:none;opacity:1}
.fti-out .fti-ch,.fti-descend .fti-ch{animation:fti-chout .42s ease-in calc(var(--i) * 12ms) both}
@keyframes fti-chin{from{opacity:0;transform:translateY(46px) scale(.45)}60%{opacity:1}to{opacity:1;transform:none}}
@keyframes fti-chout{from{opacity:1;transform:none}to{opacity:0;transform:translateY(-34px) scale(.75)}}
.fti-bus{position:absolute;left:50%;top:76%;width:clamp(150px,21vw,290px);transform:translate(-50%,-100%);z-index:2;transition:left 2.1s cubic-bezier(.45,.05,.3,1),top 2.1s cubic-bezier(.45,.05,.3,1),width 2.1s cubic-bezier(.45,.05,.3,1),opacity .35s 1.9s}
.fti-in .fti-bus,.fti-out .fti-bus{animation:fti-drive 1.7s cubic-bezier(.16,.84,.3,1) 1.3s both}
@keyframes fti-drive{from{transform:translate(calc(-50% + 75vw),-100%)}to{transform:translate(-50%,-100%)}}
.fti-bus-settle{opacity:0}
.fti-kid{position:absolute;left:-22%;bottom:-3%;width:34.5%;transform-origin:50% 100%;animation:fti-kid-in .5s cubic-bezier(.3,1.5,.5,1) 2.8s both}
.fti-kid > *{display:block;width:100%;height:auto;filter:drop-shadow(0 8px 8px rgba(0,40,90,.25))}
.fti-out .fti-kid,.fti-descend .fti-kid{animation:fti-kid-in .5s cubic-bezier(.3,1.5,.5,1) 2.8s both,fti-kid-board .5s ease-in forwards}
@keyframes fti-kid-in{from{opacity:0;transform:scale(.3) translateY(10%)}}
@keyframes fti-kid-board{to{opacity:0;transform:translateX(42%) scale(.82)}}
@media (prefers-reduced-motion:reduce){.fti-kid{animation:none!important}}
/* phones held upright: a big bus and big words (the loading screen is the first thing a child sees) */
@media (max-aspect-ratio:3/4){
  .fti-text{top:25%}
  .fti-l1{font-size:clamp(24px,6.8vw,40px)}
  .fti-l2{font-size:clamp(46px,15.5vw,100px);line-height:.98}
  .fti-bus{width:min(80vw,46vh);top:80%}
  .fti-kid{left:-3%;width:31%}
}
.fti-calm .fti-bus{display:none}
.fti-bus-b{transform-origin:50% 100%;animation:fti-susp .26s ease-in-out infinite alternate}
.fti-bus-b img{width:100%;display:block;filter:drop-shadow(0 10px 10px rgba(0,40,90,.25))}
@keyframes fti-susp{from{transform:translateY(0) rotate(-.4deg)}to{transform:translateY(-2.5px) rotate(.4deg)}}

.ft-mapview:active{cursor:grabbing}
.ft-map{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}
.ft-map-plate{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
/* sky above and beside the painting, and sea beyond its left and right edges (map px) */
.ft-sky{position:absolute;left:-6000px;right:-6000px;top:-3000px;height:${3000 + HORIZON + 40}px;pointer-events:none;background:linear-gradient(to bottom,#0152C4 0,#015ED2 2600px,#0164D8 3000px,#0573E3 3080px,#017CEA 3160px,#1E94F9 3240px,#4FACFD 3320px,#69BFFC 3370px,#80CDFE 3395px,#8AD2FE 100%)}
/* beyond the painting's sides: a strip of its own edge sea beside its mirror image, repeated (tools/prepare_world_map_v2.py) */
.ft-sea{position:absolute;top:${SEA_TOP}px;bottom:0;width:6000px;pointer-events:none;background:var(--tile) 0 0/auto 100% repeat-x}
.ft-sea-l{right:calc(100% - 1px);background-position:right top}
.ft-sea-r{left:calc(100% - 1px);background-position:left top}

.ft-stop{position:absolute;width:0;height:0}
.ft-landmark{position:absolute;display:block;pointer-events:none;filter:drop-shadow(0 3px 2px rgba(0,0,0,.3))}
/* the "start here" cloud over Chicago: glows and bobs, appears a moment after we land on the world */
.ft-first{position:absolute;left:0;bottom:218px;transform:translateX(-50%) scale(var(--inv));transform-origin:50% 100%;z-index:4;border:0;padding:0;background:none;cursor:pointer;animation:ft-firstin .6s 1.2s both}
.ft-first::before{content:"";position:absolute;inset:-34px -46px -40px;z-index:-1;background:var(--cloud) center/100% 100% no-repeat;filter:drop-shadow(0 0 10px rgba(255,248,190,1)) drop-shadow(0 0 22px rgba(255,230,0,.75));animation:ft-glow 2.2s 1.8s ease-in-out infinite}
.ft-first span,.ft-first small{display:block;position:relative;white-space:nowrap;text-align:center;color:#242222}
.ft-first span{font:900 21px/1.05 Nunito,sans-serif;color:#70257C}
.ft-first small{margin-top:3px;font:800 13px/1.1 Nunito,sans-serif}
@keyframes ft-firstin{from{opacity:0;transform:translateX(-50%) scale(var(--inv)) translateY(14px)}}
@keyframes ft-glow{0%,100%{filter:drop-shadow(0 0 6px rgba(255,248,190,.9)) drop-shadow(0 0 12px rgba(255,230,0,.45))}50%{filter:drop-shadow(0 0 14px rgba(255,248,190,1)) drop-shadow(0 0 30px rgba(255,230,0,.95))}}
.ft-stop-hit{position:absolute;left:-34px;top:-30px;width:68px;height:60px;border:0;background:none;padding:0;cursor:pointer;border-radius:50%}
.ft-stop-name{position:absolute;left:0;top:16px;transform:translateX(-50%) scale(var(--inv));transform-origin:50% 0;white-space:nowrap;font:800 15px/1 Nunito,sans-serif;color:#242222;background:rgba(250,245,237,.94);padding:5px 10px 6px;border-radius:999px;box-shadow:0 2px 0 rgba(0,0,0,.12),0 4px 10px rgba(0,40,90,.18);cursor:pointer}
.ft-stop-soon .ft-stop-name{color:#6d6a66}
.ft-card{position:absolute;left:0;bottom:30px;transform:translateX(-50%) scale(var(--inv));transform-origin:50% 100%;min-width:220px;padding:16px 18px 14px;background:#FAF5ED;border-radius:26px;box-shadow:0 10px 0 -4px rgba(0,0,0,.08),0 14px 30px rgba(0,40,90,.28);display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;z-index:5;cursor:default}
.ft-card::after{content:"";position:absolute;left:50%;bottom:-10px;margin-left:-11px;border:11px solid transparent;border-bottom:0;border-top-color:#FAF5ED}
.ft-card strong{font:900 22px/1.1 Nunito,sans-serif}
.ft-card-theme{font:700 15px/1.25 Nunito,sans-serif;color:#555}
.ft-go{margin-top:8px;display:inline-flex;align-items:center;gap:8px;border:3px solid #fff;cursor:pointer;background:linear-gradient(180deg,#fff38a 0%,#FFE600 50%,#e6b23c 100%);color:#242222;font:900 18px/1 Nunito,sans-serif;padding:12px 20px;border-radius:999px;box-shadow:inset 0 -4px 0 rgba(0,0,0,.12),0 4px 10px rgba(0,30,70,.28);min-height:48px}
.ft-go svg{width:18px;height:18px}
.ft-go:active{transform:translateY(3px);box-shadow:0 1px 0 #4a1652}
.ft-soon{margin-top:8px;font:800 16px/1 Nunito,sans-serif;color:#6d6a66;background:#ece6da;padding:10px 16px;border-radius:999px}
.ft-preview-tag{margin-top:4px;font:800 11px/1 Nunito,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#ED1C24}


/* ambient life */
.ft-amb{position:absolute;inset:0;pointer-events:none}
.ft-a{position:absolute;display:block;animation-iteration-count:infinite;animation-timing-function:ease-in-out;will-change:transform}
.ft-m-drift{animation-name:ft-drift2;animation-direction:alternate}
@keyframes ft-drift2{from{transform:translateX(-26px)}to{transform:translateX(30px)}}
.ft-m-float{animation:ft-float 8s ease-in-out infinite}
.ft-m-spin{animation:ft-spin 48s linear infinite}
.ft-leap{opacity:0;animation:ft-leap 9s linear infinite backwards}
@keyframes ft-leap{0%{opacity:0}0.01%,3.1%{opacity:1}3.11%,100%{opacity:0}}
@keyframes ft-spin{to{transform:rotate(360deg)}}
@keyframes ft-float{0%,100%{transform:translate(0,0) rotate(-1deg)}50%{transform:translate(6px,-9px) rotate(1.5deg)}}
.ft-m-spin{animation:ft-spin 48s linear infinite}
@keyframes ft-spin{to{transform:rotate(360deg)}}
.ft-m-rock{animation:ft-rock 4.6s ease-in-out infinite}
.ft-m-circle{animation:ft-sail 46s linear infinite}
${SAIL_LOOP}
@keyframes ft-rock{0%,100%{transform:rotate(-2.2deg) translateY(0)}50%{transform:rotate(2.2deg) translateY(1.5px)}}
.ft-m-sway{animation:ft-sway 5.5s ease-in-out infinite}
@keyframes ft-sway{0%,100%{transform:rotate(-2.5deg)}50%{transform:rotate(3deg)}}
.ft-m-breathe{animation:ft-breathe 3.4s ease-in-out infinite}
@keyframes ft-breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.012,1.028)}}
.ft-m-graze{animation:ft-graze 7s ease-in-out infinite}
@keyframes ft-graze{0%,55%,100%{transform:rotate(0)}65%,85%{transform:rotate(4deg)}}
.ft-m-hop{animation:ft-hop 6s ease-in-out infinite}
@keyframes ft-hop{0%,70%,100%{transform:translateY(0)}76%{transform:translateY(-5px) rotate(-3deg)}82%{transform:translateY(0)}88%{transform:translateY(-4px) rotate(2deg)}94%{transform:translateY(0)}}
.ft-m-jump{animation:ft-jump 9s ease-in-out infinite}
@keyframes ft-jump{0%,60%{transform:translate(-22px,26px) rotate(-28deg);opacity:0}66%{transform:translate(-15px,8px) rotate(-16deg);opacity:1}76%{transform:translate(0,0) rotate(0);opacity:1}86%{transform:translate(15px,9px) rotate(18deg);opacity:1}92%,100%{transform:translate(22px,26px) rotate(30deg);opacity:0}}
.ft-ripple{position:absolute;border-radius:50%;border:2px solid rgba(255,255,255,.55);animation:ft-ripple 4s ease-out infinite}
@keyframes ft-ripple{from{transform:scale(.75);opacity:.8}to{transform:scale(1.35);opacity:0}}
.ft-beam{position:absolute;width:0;height:0;transform:scaleY(.38)}
.ft-beam i{position:absolute;left:-150px;top:-150px;width:300px;height:300px;border-radius:50%;background:conic-gradient(from 0deg,rgba(255,240,170,.6) 0deg,rgba(255,240,170,0) 22deg,rgba(255,240,170,0) 180deg,rgba(255,240,170,.6) 180deg,rgba(255,240,170,0) 202deg,rgba(255,240,170,0) 360deg);-webkit-mask:radial-gradient(closest-side,#000 10%,rgba(0,0,0,.6) 55%,transparent);mask:radial-gradient(closest-side,#000 10%,rgba(0,0,0,.6) 55%,transparent);animation:ft-spin 7s linear infinite;mix-blend-mode:screen}
.ft-paused .ft-a,.ft-paused .ft-ripple,.ft-paused .ft-beam i{animation-play-state:paused}

/* bus */
.ft-bus{position:absolute;pointer-events:auto;cursor:grab;touch-action:none;z-index:3}
.ft-bus-body{width:100%;height:100%;transform-origin:50% 100%}
.ft-bus-body{position:relative}
.ft-bus .ft-bus-shell{position:relative;width:100%;height:100%;display:block;filter:drop-shadow(0 5px 4px rgba(0,30,70,.3))}
.ft-bus .ft-wheel{position:absolute;display:block;aspect-ratio:1;transform-origin:50% 50%;filter:drop-shadow(0 4px 3px rgba(0,30,70,.3))}
.ft-bus-moving .ft-bus-body{animation:ft-engine .22s ease-in-out infinite alternate}
@keyframes ft-engine{from{transform:translateY(0) rotate(-.4deg)}to{transform:translateY(-2px) rotate(.4deg)}}
.ft-braking .ft-bus-body{animation:ft-brake .42s cubic-bezier(.3,1.6,.5,1)}
@keyframes ft-brake{0%{transform:rotate(0)}35%{transform:rotate(-3deg) scaleX(1.02)}70%{transform:rotate(1deg)}100%{transform:rotate(0)}}
.ft-exhaust{position:absolute;bottom:14%;width:0;height:0;opacity:0;transition:opacity .3s}
.ft-exhaust-right{left:6%}
.ft-exhaust-left{right:4%}
.ft-bus-moving .ft-exhaust{opacity:1}
/* cotton-ball smoke: each puff is three soft white balls that swell, drift back and up, and fade */
.ft-exhaust i{position:absolute;width:18px;height:15px;margin:-8px 0 0 -9px;border-radius:50%;background:radial-gradient(circle at 36% 30%,#fff 0,#fdfbf7 40%,#e6e0d6 78%,#cfc7ba 100%);box-shadow:inset -2px -3px 4px rgba(140,128,110,.28),0 2px 3px rgba(0,40,90,.12);opacity:0;animation:ft-puff 1.35s cubic-bezier(.2,.7,.3,1) infinite}
.ft-exhaust i::before,.ft-exhaust i::after{content:"";position:absolute;border-radius:50%;background:inherit;box-shadow:inherit}
.ft-exhaust i::before{width:72%;height:78%;left:-38%;top:30%}
.ft-exhaust i::after{width:80%;height:86%;left:52%;top:-26%}
.ft-exhaust i:nth-child(2){animation-delay:.45s}
.ft-exhaust i:nth-child(3){animation-delay:.9s}
.ft-exhaust-right i{--dx:-30px}
.ft-exhaust-left i{--dx:30px}
@keyframes ft-puff{0%{transform:translate(0,0) scale(.25);opacity:0}14%{opacity:1}70%{opacity:.85}100%{transform:translate(var(--dx),-20px) scale(1.55);opacity:0}}

/* destination */
.ft-scene{position:absolute;inset:0;background:#55ADE7;overflow:hidden;overflow:clip}
.ft-scene-plate{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(1) translateY(0);transition:transform 1.1s cubic-bezier(.2,.8,.2,1)}
.ft-scene-landing .ft-scene-plate{transform:scale(1.18) translateY(-6%);transition:none}
.ft-court{position:absolute;inset:0}
.ft-court-in{animation:ft-courtin .6s ease both}
@keyframes ft-courtin{from{opacity:0}}
.ft-scene-missing{position:absolute;inset:0;display:grid;place-items:center;background:linear-gradient(#55ADE7,#9fd3f3 60%,#647D35 60%)}
.ft-scene-missing p{font:900 34px/1.2 Nunito,sans-serif;text-align:center;color:#242222;background:#FAF5ED;padding:24px 34px;border-radius:30px}
.ft-scene-missing small{font-size:18px;color:#6d6a66}
.ft-scene-live{position:absolute;inset:0;transition:transform 1.1s cubic-bezier(.2,.8,.2,1)}
.ft-scene-landing .ft-scene-live{transform:scale(1.18) translateY(-6%);transition:none}
/* turning around between the courtyard and the school: a quick whip pan */
.ft-pan{transition:transform .38s cubic-bezier(.6,0,.9,.5),filter .38s}
.ft-toSchool.ft-pan-courtyard,.ft-toCourt.ft-pan-school{transform:translateX(-60%);filter:blur(14px)}
.ft-toSchool.ft-pan-school,.ft-toCourt.ft-pan-courtyard{animation:ft-panin .42s cubic-bezier(.1,.5,.4,1) both}
@keyframes ft-panin{from{transform:translateX(60%);filter:blur(14px)}to{transform:none;filter:none}}
.ft-halo{background:radial-gradient(circle at 50% 45%,#123a63,#07192c)}
.ft-halo.ft-me{background:#fff;overflow:hidden}
.ft-me > *{width:100%;height:100%}
.ft-halo span{width:32px;height:32px;border-radius:50%;border:5px solid #FFE600;box-shadow:0 0 10px 2px rgba(255,230,0,.7)}

/* cotton-cloud UI */
.ft-cloud{position:relative;display:inline-grid;place-items:center;border:0;background:var(--cloud) center/100% 100% no-repeat;padding:0;filter:drop-shadow(0 8px 10px rgba(0,40,90,.22))}
.ft-cloud-body{position:relative;display:inline-flex;align-items:center;gap:.35em}
.ft-play{cursor:pointer;width:clamp(230px,26vw,340px);aspect-ratio:1200/660;color:#242222;transition:transform .15s}
.ft-play-word{font:400 clamp(40px,4.4vw,58px)/1 Anton,Impact,sans-serif;letter-spacing:.02em;text-transform:uppercase;padding-top:.06em}
.ft-play svg{width:clamp(26px,2.9vw,38px);height:auto}
.ft-play:hover{transform:scale(1.04)}
.ft-play:active{transform:scale(.97)}
.ft-backmap{cursor:pointer;width:262px;aspect-ratio:1500/600;font:900 15px/1.05 Nunito,sans-serif;color:#242222;text-align:left}
.ft-backmap .ft-cloud-body{gap:8px;padding-top:4px}
.ft-backmap img{width:54px;height:auto}
.ft-backmap-globe svg{width:26px;height:26px;display:block}

/* round buttons + hud */
.ft-hud{position:absolute;display:flex;gap:12px;align-items:center;z-index:20;transition:opacity .6s ease}
.ft-arriving .ft-hud{opacity:0;pointer-events:none}
.ft-hud-tl{left:max(16px,env(safe-area-inset-left));top:max(16px,env(safe-area-inset-top))}
.ft-hud-tr{right:max(16px,env(safe-area-inset-right));top:max(16px,env(safe-area-inset-top))}
.ft-hud-bl{left:max(16px,env(safe-area-inset-left));bottom:max(16px,env(safe-area-inset-bottom))}
.ft-round{width:60px;height:60px;border-radius:50%;border:3px solid #fff;display:grid;place-items:center;cursor:pointer;padding:0;box-shadow:inset 0 -5px 0 rgba(0,0,0,.18),inset 0 4px 6px rgba(255,255,255,.45),0 5px 10px rgba(0,30,70,.3);transition:transform .12s}
.ft-round svg{width:30px;height:30px}
.ft-round:active{transform:translateY(2px) scale(.96)}
.ft-purple{background:radial-gradient(circle at 35% 30%,#fff38a,#FFE600 55%,#e6b23c);color:#242222}
.ft-yellow{background:radial-gradient(circle at 35% 30%,#fff38a,#FFE600 55%,#e6b23c);color:#242222}
.ft-listbtn{display:inline-flex;align-items:center;gap:8px;height:52px;padding:0 20px 0 14px;border-radius:999px;border:3px solid #fff;background:#FAF5ED;color:#242222;font:900 17px/1 Nunito,sans-serif;cursor:pointer;box-shadow:0 5px 12px rgba(0,30,70,.3)}
.ft-listbtn svg{width:24px;height:24px;color:#ED1C24}
.ft-sheet{position:absolute;z-index:30;left:50%;bottom:max(84px,calc(env(safe-area-inset-bottom) + 84px));transform:translateX(-50%);width:min(420px,calc(100vw - 28px));max-height:calc(100svh - 120px);overflow:auto;background:#FAF5ED;border-radius:28px;padding:18px 18px 14px;box-shadow:0 18px 40px rgba(0,30,70,.35)}
.ft-sheet h2{margin:2px 6px 12px;font:900 22px/1.1 Nunito,sans-serif}
/* Places: see-through so the world shows behind it, Big Mama asking, and a close button */
.ft-places{background:rgba(250,245,237,.42);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);border:1.5px solid rgba(255,255,255,.6)}
.ft-places li button{background:transparent;box-shadow:none;border:2px solid rgba(255,255,255,.75)}
.ft-places li button:not(:disabled):hover{background:rgba(255,255,255,.22)}
.ft-sheet-head{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.ft-sheet-head h2{margin:0;flex:1}
.ft-mama{width:64px;height:64px;flex:none;filter:drop-shadow(0 3px 4px rgba(0,30,70,.25))}
.ft-x{flex:none;width:42px;height:42px;border-radius:50%;border:3px solid #fff;background:radial-gradient(circle at 35% 30%,#fff38a,#FFE600 55%,#e6b23c);color:#242222;font:900 24px/1 Nunito,sans-serif;cursor:pointer;box-shadow:0 3px 8px rgba(0,30,70,.25);display:grid;place-items:center;padding:0 0 2px}
.ft-x:active{transform:scale(.95)}
.ft-sheet ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.ft-sheet li button{width:100%;min-height:56px;display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left;border:0;border-radius:18px;background:#fff;padding:10px 16px;cursor:pointer;box-shadow:0 2px 0 rgba(0,0,0,.08)}
.ft-sheet li button strong{font:900 17px/1.1 Nunito,sans-serif;color:#242222}
.ft-sheet li button span{font:700 14px/1.2 Nunito,sans-serif;color:#555}
.ft-sheet li button:disabled{opacity:.6;cursor:default}

/* the cloud bank */
.ft-veil{position:absolute;inset:0;pointer-events:none;z-index:40}
.ft-veil-closed{pointer-events:auto}
.ft-veil-wash{position:absolute;inset:0;background:#FAF5ED;opacity:0;transition:opacity calc(var(--vdur) * .7) ease}
.ft-veil-closed .ft-veil-wash{opacity:1;transition-delay:calc(var(--vdur) * .3)}
.ft-veil img{position:absolute;left:50%;top:50%;width:max(110vmax,900px);transition:transform var(--vdur) cubic-bezier(.6,0,.3,1),opacity var(--vdur) ease;opacity:0}
.ft-veil-closed img{opacity:1}

/* calm mode / reduced motion */
.ft-calm .ft-bus-body,.ft-calm .ft-exhaust i{animation:none!important}
.ft-calm .ft-veil img{display:none}
.ft-calm .ft-scene-plate{transition:none}

/* phones held sideways: compact controls */
@media (max-height:520px) and (min-aspect-ratio:1/1){
  .ft-round{width:44px;height:44px}
  .ft-round svg{width:22px;height:22px}
  .ft-hud-tl,.ft-hud-tr{top:max(8px,env(safe-area-inset-top))}
  .ft-hud-bl{bottom:max(8px,env(safe-area-inset-bottom))}
  .ft-scene .ft-backmap{width:96px;height:50px}
  .ft-scene .ft-backmap-text{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
}
/* phones held upright: the scene's controls go top-left (the board fills the bottom) and Back to Map goes compact */
@media (max-aspect-ratio:9/10){
  .ft-scene .ft-hud-bl{top:max(16px,env(safe-area-inset-top));bottom:auto}
  .ft-scene .ft-backmap{width:108px;height:56px}
  .ft-scene .ft-backmap-text{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
}
@media (max-width:640px){
  .ft-round{width:52px;height:52px}
  .ft-round svg{width:26px;height:26px}
  .ft-backmap{height:62px;width:196px;font-size:13px}
  .ft-backmap img{width:48px}
}
`
