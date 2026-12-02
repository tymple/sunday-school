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
import PlaceGame, { PLACE_IDS, type PlaceId } from "./Places.tsx"

// ---------------------------------------------------------------- destinations (release flags live here)
export type DestId = "chicago" | "baa" | "salt" | "timbuktu" | "bird-island" | "palmas" | "happy-valley"
export type Dest = {
    id: DestId
    label: string // approved creative destination name
    theme: string // the song / lesson it belongs to
    stop: [number, number] // the yellow stop on the 1671x941 map
    released: boolean // public; everything else is "Coming soon" unless the preview flag is on
    scene?: string // ground-level plate
}
export const DESTINATIONS: Dest[] = [
    { id: "chicago", label: "Chicago", theme: "Hop with Tenny · Ten Commandments", stop: [357, 408], released: true, scene: "scenes/chicago-courtyard.webp" },
    { id: "baa", label: "Baa, England", theme: "Jesus Loves Me", stop: [840, 339], released: true },
    { id: "bird-island", label: "Bird Island, China", theme: "His Eye Is on the Sparrow", stop: [1369, 342], released: true },
    { id: "salt", label: "Salt, Jordan", theme: "Feeding the 5,000", stop: [1124, 482], released: true },
    { id: "timbuktu", label: "Timbuktu, Mali", theme: "Books of the Bible", stop: [867, 664], released: true },
    { id: "palmas", label: "Palmas, Brazil", theme: "Shout Day · Praise on the Beat", stop: [417, 672], released: true },
    { id: "happy-valley", label: "Happy Valley, Australia", theme: "Be a Good Neighbor", stop: [1477, 799], released: true },
]
const MAP_W = 1671
const MAP_H = 941
// The whole globe: the painting (0..MAP_W x 0..MAP_H) sits on a bigger ocean globe with sky around it,
// so zooming out shows the globe's left, right and bottom edges and sky above. The painting fades into
// the globe's ocean at its sides and bottom; its own sky and skyline stay on top.
const GLOBE = { cx: MAP_W / 2, cy: 600, rx: 1060, ry: 680 }
// the globe's own rim is hidden above this line (map px): up there the painting's horizon is the horizon
const GLOBE_TOP = 190
// how far the camera may roam (map px): the globe plus a margin of sky, and more sky above
const WORLD = { x0: GLOBE.cx - GLOBE.rx - 130, x1: GLOBE.cx + GLOBE.rx + 130, y0: -280, y1: GLOBE.cy + GLOBE.ry + 110 }
function camLimits(vp: { w: number; h: number }) {
    const cover = Math.max(vp.w / MAP_W, vp.h / MAP_H) // the painting fills the screen
    const fit = Math.min(vp.w / (WORLD.x1 - WORLD.x0), vp.h / (WORLD.y1 - WORLD.y0)) // the whole globe and sky fit
    return { cover, min: Math.min(fit, cover), max: cover * 2.6 }
}
// keep the camera on the world; an axis smaller than the screen is centred
function clampCamTo(c: { s: number; x: number; y: number }, vp: { w: number; h: number }) {
    const { min, max } = camLimits(vp)
    const s = clamp(c.s, min, max)
    const ax = (lo: number, hi: number, view: number, pos: number) => ((hi - lo) * s <= view ? (view - (hi - lo) * s) / 2 - lo * s : clamp(pos, view - hi * s, -lo * s))
    return { s, x: ax(WORLD.x0, WORLD.x1, vp.w, c.x), y: ax(WORLD.y0, WORLD.y1, vp.h, c.y) }
}

// where the bus sits when the world opens (bottom-centre of the bus, in map px): where the art painted it
const BUS_HOME = { x: 556, y: 528 }
// map-space size of each bus view (the map bus was cut 184x124 straight from the map, so it is 1:1)
const BUS_VIEWS = {
    right: { src: "bus/map-rear34-right.webp", w: 184, h: 124, foot: 0.93 },
    left: { src: "bus/side-left.webp", w: 172, h: 109, foot: 0.97 },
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

/** Live text on the approved cotton-ball cloud. */
export function CloudPanel({ base, children, className = "", style, as = "div", ...rest }: { base: string; children: React.ReactNode; className?: string; style?: React.CSSProperties; as?: "div" | "button" } & Record<string, any>) {
    const Tag = as as any
    return (
        <Tag className={`ft-cloud ${className}`} style={{ ...style, ["--cloud" as any]: `url(${base}ui/cotton-cloud.webp)` }} {...rest}>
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
        <CloudPanel base={base} as="button" className="ft-backmap" onClick={onClick} aria-label="Back to world map">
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

// ---------------------------------------------------------------- ambient life on the map (phase 6)
type Amb = { src?: string; x: number; y: number; w?: number; h?: number; pivot?: [number, number]; motion: string; at?: number[][] }
let ambPromise: Promise<Record<string, Amb>> | null = null
function useAmbient(base: string, on: boolean) {
    const [a, setA] = useState<Record<string, Amb> | null>(null)
    useEffect(() => {
        if (!on) return
        if (!ambPromise) ambPromise = fetch(`${base}map/ambient.json`).then((r) => r.json())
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
                if (a.motion === "beam")
                    return (
                        <div key={k} className="ft-beam" style={{ left: a.x, top: a.y }}>
                            <i />
                        </div>
                    )
                const [px, py] = a.pivot || [0.5, 1]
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

// The painting, twice: once masked to the globe (its sides and bottom fade into the globe's ocean), once for
// its sky and skyline above the horizon.
const PLATE_GLOBE_MASK = `radial-gradient(${GLOBE.rx}px ${GLOBE.ry}px at ${GLOBE.cx}px ${GLOBE.cy}px, #000 90%, transparent 98%), linear-gradient(to right, transparent 0, #000 8%, #000 92%, transparent 100%), linear-gradient(to bottom, #000 84%, transparent 99%)`
const PLATE_SKY_MASK = `linear-gradient(to bottom, #000 0, #000 230px, transparent 330px), linear-gradient(to right, transparent 0, #000 13%, #000 87%, transparent 100%)`
// fades a globe layer in below GLOBE_TOP (pad = how far the layer sticks out above the globe)
const globeTopMask = (pad: number) => {
    const t = GLOBE_TOP - (GLOBE.cy - GLOBE.ry) + pad
    const m = `linear-gradient(to bottom, transparent ${t}px, #000 ${t + 110}px)`
    return { maskImage: m, WebkitMaskImage: m }
}
function Plate({ src }: { src: string }) {
    return (
        <>
            <img className="ft-map-plate" src={src} alt="" draggable={false} style={{ maskImage: PLATE_GLOBE_MASK, WebkitMaskImage: PLATE_GLOBE_MASK }} />
            <img className="ft-map-plate ft-map-plate-sky" src={src} alt="" draggable={false} style={{ maskImage: PLATE_SKY_MASK, WebkitMaskImage: PLATE_SKY_MASK }} />
        </>
    )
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
}: {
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
    const target = useRef<{ x: number; y: number } | null>(null)
    const drag = useRef<{ kind: "pan" | "bus"; id: number; sx: number; sy: number; cam: Cam; moved: boolean } | null>(null)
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

    // desktop: the bus eases after the pointer while it's over the map play area
    useEffect(() => {
        if (calm) return
        let raf = 0
        let last = performance.now()
        const tick = (now: number) => {
            const dt = Math.min(50, now - last) / 1000
            last = now
            const t = target.current
            if (t && !lockedRef.current && !drag.current) {
                const b = busRef.current
                const dx = t.x - b.x, dy = t.y - b.y
                const d = Math.hypot(dx, dy)
                if (d > 3) {
                    const step = Math.min(d, Math.max(40, d * 2.2) * dt) // smooth catch-up, never faster than the gap
                    const face = Math.abs(dx) > 6 ? (dx > 0 ? "right" : "left") : b.face
                    setBus({ x: b.x + (dx / d) * step, y: b.y + (dy / d) * step, face, moving: true })
                } else if (b.moving) setBus({ ...b, moving: false })
            }
            raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        const vis = () => {
            if (document.hidden) cancelAnimationFrame(raf)
            else {
                last = performance.now()
                raf = requestAnimationFrame(tick)
            }
        }
        document.addEventListener("visibilitychange", vis)
        return () => {
            cancelAnimationFrame(raf)
            document.removeEventListener("visibilitychange", vis)
        }
    }, [calm, setBus])

    const inPlayArea = (m: { x: number; y: number }) => m.x > 60 && m.x < MAP_W - 60 && m.y > 150 && m.y < MAP_H - 30

    const onPointerDown = (e: React.PointerEvent) => {
        const el = e.target as HTMLElement
        if (el.closest("button,.ft-card")) return
        pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        const onBus = !!el.closest(".ft-bus")
        if (busLocked && onBus) return
        drag.current = { kind: onBus ? "bus" : "pan", id: e.pointerId, sx: e.clientX, sy: e.clientY, cam: camRef.current, moved: false }
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        if (onBus) target.current = null
    }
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
                const m = toMap(e.clientX, e.clientY + 30)
                const b = busRef.current
                setBus({ x: clamp(m.x, 80, MAP_W - 80), y: clamp(m.y, 160, MAP_H - 20), face: m.x >= b.x ? "right" : "left", moving: true })
            }
            return
        }
        if (e.pointerType === "mouse" && !busLocked) {
            const m = toMap(e.clientX, e.clientY)
            target.current = inPlayArea(m) && !(e.target as HTMLElement).closest(".ft-card,.ft-hud") ? { x: m.x, y: m.y + 40 } : null
        }
    }
    const onPointerUp = (e: React.PointerEvent) => {
        pinch.current.delete(e.pointerId)
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        drag.current = null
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
        <div className="ft-mapview" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onPointerLeave={() => (target.current = null)} onWheel={onWheel}>
            <div ref={layer} className="ft-map" style={{ width: MAP_W, height: MAP_H, transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.s})`, ["--inv" as any]: 1 / cam.s }}>
                <div className="ft-sky" style={{ left: WORLD.x0 - 4000, top: WORLD.y0 - 4000, width: WORLD.x1 - WORLD.x0 + 8000, height: WORLD.y1 - WORLD.y0 + 8000 }} />
                <div className="ft-globe-glow" style={{ left: GLOBE.cx - GLOBE.rx - 90, top: GLOBE.cy - GLOBE.ry - 90, width: GLOBE.rx * 2 + 180, height: GLOBE.ry * 2 + 180, ...globeTopMask(90) }} />
                <div className="ft-globe" style={{ left: GLOBE.cx - GLOBE.rx, top: GLOBE.cy - GLOBE.ry, width: GLOBE.rx * 2, height: GLOBE.ry * 2, ...globeTopMask(0) }} />
                <Plate src={`${base}map/world-map.webp`} />
                {amb && <Plate src={`${base}map/world-map-live.webp`} />}
                {amb && <Ambient base={base} amb={amb} />}
                <div className="ft-globe-shade" style={{ left: GLOBE.cx - GLOBE.rx, top: GLOBE.cy - GLOBE.ry, width: GLOBE.rx * 2, height: GLOBE.ry * 2 }} />
                {DESTINATIONS.map((d) => {
                    const open = d.released || preview
                    const sel = selected === d.id
                    return (
                        <div key={d.id} className={`ft-stop ${sel ? "ft-stop-sel" : ""} ${open ? "" : "ft-stop-soon"}`} style={{ left: d.stop[0], top: d.stop[1] }}>
                            <button type="button" className="ft-stop-hit" aria-label={`${d.label}${open ? "" : ", coming soon"}`} aria-expanded={sel} onClick={() => onSelect(sel ? null : d.id)}>
                                <span className="ft-stop-glow" />
                            </button>
                            <span className="ft-stop-name" aria-hidden="true">
                                {d.label}
                            </span>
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
                    className={`ft-bus ${bus.moving ? "ft-bus-moving" : ""}`}
                    style={{ left: bus.x, top: bus.y, width: view.w, height: view.h, transform: `translate(-50%, -${view.foot * 100}%)` }}
                    aria-label="Big Mama’s Sunday School bus"
                    role="img"
                >
                    <div className="ft-bus-body">
                        <img src={`${base}${view.src}`} alt="" draggable={false} />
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
    // Chicago has two places: the church courtyard and, across the road (turn around), the Sunday School building
    const [place, setPlace] = useState<"courtyard" | "school">("courtyard")
    const [pan, setPan] = useState<null | "toSchool" | "toCourt">(null)
    const turn = async (to: "courtyard" | "school") => {
        if (pan) return
        onTrack?.("turn", { to })
        if (quick) return setPlace(to)
        setPan(to === "school" ? "toSchool" : "toCourt")
        await wait(380)
        setPlace(to)
        await wait(420)
        setPan(null)
    }
    const cloudBg = `url(${base}ui/cotton-cloud.webp)`
    return (
        <div className={`ft-scene ${landing ? "ft-scene-landing" : ""}`}>
            {dest.id === "chicago" && game ? (
                <div className={`ft-scene-live ${pan ? `ft-pan ft-${pan} ft-pan-${place}` : ""}`}>
                    {place === "courtyard" ? (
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
                            onSchool={() => turn("school")}
                            PlayButton={PlayButton}
                        />
                    ) : (
                        <School base={base} quick={quick} sound={sound} tracks={music} cloudBg={cloudBg} onOutside={() => turn("courtyard")} onHalo={onHalo} onTrack={onTrack} />
                    )}
                </div>
            ) : (PLACE_IDS as string[]).includes(dest.id) && game ? (
                <div className="ft-scene-live">
                    <PlaceGame base={base} id={dest.id as PlaceId} sound={sound} quick={quick} dingSrc={`${game.game}/sfx/ding.mp3`} PlayButton={PlayButton} onTrack={onTrack} onMap={onBack} bigMama={game.bigMama} />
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
export type GameAssets = { game: string; clips: string; bigMama: string; stickers: StickerDef[] }
export default function FieldTrip({
    base,
    open,
    onExit,
    game,
    onTrack,
    preview = false,
    music = [],
}: {
    base: string
    open: boolean
    onExit: () => void
    game?: GameAssets // the existing Tenny game content (voice-over, scenes, clips)
    onTrack?: (e: string, d?: Record<string, any>) => void
    preview?: boolean
    music?: Track[] // boombox songs (original recordings only)
}) {
    const vp = useViewport()
    const sysReduced = useSystemReducedMotion()
    const [settings, setSettingsState] = useState<Settings>(() => (typeof window === "undefined" ? { sound: true, calm: false, skipTravel: false } : loadSettings()))
    const setSettings = (s: Partial<Settings>) =>
        setSettingsState((o) => {
            const n = { ...o, ...s }
            try {
                localStorage.setItem(SETTINGS_KEY, JSON.stringify(n))
            } catch {}
            return n
        })
    const calm = sysReduced || settings.calm
    const quick = calm || settings.skipTravel

    const [stage, setStage] = useState<Stage>("map")
    const [destId, setDestId] = useState<DestId | null>(null)
    const [selected, setSelected] = useState<DestId | null>(null)
    const [veil, setVeil] = useState(true)
    const [busy, setBusy] = useState(false)
    const [landing, setLanding] = useState(false)
    const [showList, setShowList] = useState(false)
    const [showSettings, setShowSettings] = useState(false)
    const [showHalo, setShowHalo] = useState(false)
    const skipRef = useRef(false)
    const savedCam = useRef<Cam | null>(null)

    const { cover, min: minS } = camLimits(vp)
    const fitCam = useCallback((s: number, cx = BUS_HOME.x, cy = MAP_H / 2): Cam => clampCamTo({ s, x: vp.w / 2 - cx * s, y: vp.h / 2 - cy * s }, vp), [vp])
    // the opening view: the whole globe on wide screens; phones start on the bus with the painting filling the screen
    const homeCam = () => (vp.w < vp.h ? fitCam(cover, BUS_HOME.x, MAP_H / 2) : fitCam(minS, GLOBE.cx, (WORLD.y0 + WORLD.y1) / 2))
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

    // Arrival from the landing page: drop down out of the sky, through the clouds, onto the map.
    useEffect(() => {
        if (!open) return
        let live = true
        skipRef.current = false
        setStage("map")
        setDestId(null)
        setSelected(null)
        setVeil(true)
        const start = fitCam(cover * 1.9, BUS_HOME.x, 420)
        const end = homeCam()
        setCam(start)
        ;(async () => {
            setBusy(true)
            await wait(quick ? 30 : 350)
            if (!live) return
            setVeil(false)
            await tween(quick ? 0 : 1700, (t) => {
                const k = easeOut(t)
                setCam({ s: start.s + (end.s - start.s) * k, x: start.x + (end.x - start.x) * k, y: start.y + (end.y - start.y) * k })
            }, () => skipRef.current)
            if (live) setBusy(false)
        })()
        return () => {
            live = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    // Travel: the bus drives to the stop, brakes, then the camera dives through the clouds to ground level.
    const go = async (id: DestId) => {
        const d = DESTINATIONS.find((x) => x.id === id)!
        if (busy) return
        setBusy(true)
        setSelected(null)
        setShowList(false)
        skipRef.current = false
        savedCam.current = camRef.current
        const from = { ...busRef.current }
        const face: Bus["face"] = d.stop[0] >= from.x ? "right" : "left"
        const to = { x: d.stop[0] + (face === "right" ? -70 : 70), y: d.stop[1] + 48 }
        const dist = Math.hypot(to.x - from.x, to.y - from.y)
        // an arc so the trip reads as travel, not a slide (and magically over the water)
        const ctrl = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - Math.min(160, dist * 0.35) }
        await tween(quick ? 0 : clamp(dist * 2.1, 700, 2200), (t) => {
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
    }

    const exit = async () => {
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
            if (showSettings) setShowSettings(false)
            else if (showList) setShowList(false)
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
            className={`ft-root ${calm ? "ft-calm" : ""} ${brake ? "ft-braking" : ""} ${hidden ? "ft-paused" : ""}`}
            role="application"
            aria-label="Sunday School Field Trip"
            onScrollCapture={(e) => {
                const t = e.target as HTMLElement
                if (t.scrollTop || t.scrollLeft) t.scrollTop = t.scrollLeft = 0
            }}
        >
            <style>{CSS}</style>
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
                    <button type="button" className="ft-round ft-halo" aria-label="My stickers and Halo Score" title="My stickers and Halo Score" onClick={() => setShowHalo(true)}>
                        <span />
                    </button>
                )}
                <RoundButton kind="yellow" label={settings.sound ? "Sound on" : "Sound off"} pressed={!settings.sound} onClick={() => setSettings({ sound: !settings.sound })}>
                    {settings.sound ? Icon.soundOn : Icon.soundOff}
                </RoundButton>
                <RoundButton kind="purple" label="Settings" onClick={() => setShowSettings((s) => !s)} pressed={showSettings}>
                    {Icon.gear}
                </RoundButton>
            </div>

            {showList && stage === "map" && (
                <div className="ft-sheet" role="dialog" aria-label="Places to visit">
                    <h2>Where to, baby?</h2>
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
            {showSettings && (
                <div className="ft-sheet ft-settings" role="dialog" aria-label="Settings">
                    <h2>Settings</h2>
                    <label>
                        <input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ sound: e.target.checked })} /> Sound
                    </label>
                    <label>
                        <input type="checkbox" checked={settings.skipTravel} onChange={(e) => setSettings({ skipTravel: e.target.checked })} /> Skip travel animations
                    </label>
                    <label>
                        <input type="checkbox" checked={calm || false} disabled={sysReduced} onChange={(e) => setSettings({ calm: e.target.checked })} /> Calm mode (less movement)
                    </label>
                    {sysReduced && <p className="ft-note">Your device asks for reduced motion, so calm mode is on.</p>}
                    <button type="button" className="ft-go" onClick={() => setShowSettings(false)}>
                        Done
                    </button>
                </div>
            )}

            {showHalo && <HaloBoard base={base} stickers={game?.stickers || []} onClose={() => setShowHalo(false)} />}
            <CloudVeil base={base} closed={veil} dur={vdur} />
            {busy && !quick && (
                <button type="button" className="ft-skip" onClick={() => (skipRef.current = true)}>
                    Skip ›
                </button>
            )}
        </div>,
        document.body
    )
}

// ---------------------------------------------------------------- styles
const CSS = `
@import url("https://fonts.googleapis.com/css2?family=Anton&family=Nunito:wght@700;800;900&display=swap");
.ft-root{position:fixed;inset:0;z-index:2147483000;overflow:hidden;overflow:clip;background:#55ADE7;font-family:Nunito,system-ui,sans-serif;color:#242222;-webkit-tap-highlight-color:transparent;touch-action:none;user-select:none;-webkit-user-select:none}
.ft-root *{box-sizing:border-box}
.ft-root button{font-family:inherit}
.ft-root :focus-visible{outline:4px solid #005BAA;outline-offset:3px}

/* map */
.ft-mapview{position:absolute;inset:0;cursor:grab;overflow:hidden;overflow:clip}
.ft-mapview:active{cursor:grabbing}
.ft-map{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}
.ft-map-plate{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;mask-size:100% 100%;-webkit-mask-size:100% 100%;mask-repeat:no-repeat;-webkit-mask-repeat:no-repeat;mask-composite:intersect;-webkit-mask-composite:source-in}
/* the whole globe: sky all around, an ocean globe under the painting, and shading on its sides and bottom */
.ft-sky{position:absolute;pointer-events:none;background:linear-gradient(to bottom,#2672BE 0,#2672BE 3700px,#3A8FD8 4280px,#4A9CE3 4430px,#62AEEB 4520px,#8BC6F4 4590px,#A4D4F9 4680px,#BFE1FB 5000px,#D3EBFC 5700px,#D3EBFC 100%)}
.ft-globe{position:absolute;border-radius:50%;pointer-events:none;background:radial-gradient(ellipse 70% 70% at 46% 38%,#2C82C2 0,#1F74B0 45%,#175F9C 72%,#0E4A86 92%,#0A3D74 100%);box-shadow:inset 0 0 0 4px rgba(255,255,255,.18)}
.ft-globe-glow{position:absolute;pointer-events:none;background:radial-gradient(closest-side,rgba(225,243,255,.95) 88%,rgba(205,235,255,.45) 93%,rgba(205,235,255,0) 100%)}
.ft-globe-shade{position:absolute;border-radius:50%;pointer-events:none;background:radial-gradient(ellipse 50% 50% at 50% 46%,transparent 70%,rgba(6,36,82,.22) 86%,rgba(6,36,82,.5) 100%);box-shadow:inset 0 -14px 30px rgba(255,255,255,.12);mask-image:linear-gradient(to bottom,transparent 22%,#000 44%);-webkit-mask-image:linear-gradient(to bottom,transparent 22%,#000 44%)}
.ft-map-sky{position:absolute;left:0;right:0;top:0;height:300px;overflow:hidden;pointer-events:none}
.ft-map-sky img{position:absolute;left:-260px;animation:ft-drift linear infinite;filter:drop-shadow(0 6px 6px rgba(0,40,90,.12))}
@keyframes ft-drift{from{transform:translateX(0)}to{transform:translateX(${MAP_W + 520}px)}}

.ft-stop{position:absolute;width:0;height:0}
.ft-stop-hit{position:absolute;left:-34px;top:-30px;width:68px;height:60px;border:0;background:none;padding:0;cursor:pointer;border-radius:50%}
.ft-stop-glow{position:absolute;left:50%;top:50%;width:34px;height:20px;margin:-10px 0 0 -17px;border-radius:50%;box-shadow:0 0 0 3px rgba(255,230,0,.0);animation:ft-pulse 2.4s ease-in-out infinite}
.ft-stop-soon .ft-stop-glow{animation:none}
@keyframes ft-pulse{0%,100%{box-shadow:0 0 0 2px rgba(255,255,255,.0),0 0 10px 2px rgba(255,230,0,.0)}50%{box-shadow:0 0 0 3px rgba(255,255,255,.85),0 0 18px 6px rgba(255,230,0,.75)}}
.ft-stop-sel .ft-stop-glow{box-shadow:0 0 0 3px #fff,0 0 20px 8px rgba(255,230,0,.9);animation:none}
.ft-stop-name{position:absolute;left:0;top:16px;transform:translateX(-50%) scale(var(--inv));transform-origin:50% 0;white-space:nowrap;font:800 15px/1 Nunito,sans-serif;color:#242222;background:rgba(250,245,237,.94);padding:5px 10px 6px;border-radius:999px;box-shadow:0 2px 0 rgba(0,0,0,.12),0 4px 10px rgba(0,40,90,.18);pointer-events:none}
.ft-stop-soon .ft-stop-name{color:#6d6a66}
.ft-card{position:absolute;left:0;bottom:30px;transform:translateX(-50%) scale(var(--inv));transform-origin:50% 100%;min-width:220px;padding:16px 18px 14px;background:#FAF5ED;border-radius:26px;box-shadow:0 10px 0 -4px rgba(0,0,0,.08),0 14px 30px rgba(0,40,90,.28);display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;z-index:5;cursor:default}
.ft-card::after{content:"";position:absolute;left:50%;bottom:-10px;margin-left:-11px;border:11px solid transparent;border-bottom:0;border-top-color:#FAF5ED}
.ft-card strong{font:900 22px/1.1 Nunito,sans-serif}
.ft-card-theme{font:700 15px/1.25 Nunito,sans-serif;color:#555}
.ft-go{margin-top:8px;display:inline-flex;align-items:center;gap:8px;border:0;cursor:pointer;background:#70257C;color:#fff;font:900 18px/1 Nunito,sans-serif;padding:12px 20px;border-radius:999px;box-shadow:0 4px 0 #4a1652;min-height:48px}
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
@keyframes ft-float{0%,100%{transform:translate(0,0) rotate(-1deg)}50%{transform:translate(6px,-9px) rotate(1.5deg)}}
.ft-m-spin{animation:ft-spin 48s linear infinite}
@keyframes ft-spin{to{transform:rotate(360deg)}}
.ft-m-rock{animation:ft-rock 4.6s ease-in-out infinite}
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
.ft-bus img{width:100%;height:100%;display:block;filter:drop-shadow(0 5px 4px rgba(0,30,70,.3))}
.ft-bus-moving .ft-bus-body{animation:ft-engine .22s ease-in-out infinite alternate}
@keyframes ft-engine{from{transform:translateY(0) rotate(-.4deg)}to{transform:translateY(-2px) rotate(.4deg)}}
.ft-braking .ft-bus-body{animation:ft-brake .42s cubic-bezier(.3,1.6,.5,1)}
@keyframes ft-brake{0%{transform:rotate(0)}35%{transform:rotate(-3deg) scaleX(1.02)}70%{transform:rotate(1deg)}100%{transform:rotate(0)}}
.ft-exhaust{position:absolute;bottom:14%;width:0;height:0;opacity:0;transition:opacity .3s}
.ft-exhaust-right{left:6%}
.ft-exhaust-left{right:4%}
.ft-bus-moving .ft-exhaust{opacity:1}
.ft-exhaust i{position:absolute;width:22px;height:18px;margin:-9px 0 0 -11px;border-radius:50%;background:radial-gradient(circle at 40% 40%,#fff,#e9e4da 70%);animation:ft-puff 1s ease-out infinite}
.ft-exhaust i:nth-child(2){animation-delay:.33s}
.ft-exhaust i:nth-child(3){animation-delay:.66s}
.ft-exhaust-right i{--dx:-34px}
.ft-exhaust-left i{--dx:34px}
@keyframes ft-puff{0%{transform:translate(0,0) scale(.3);opacity:.95}100%{transform:translate(var(--dx),-14px) scale(1.25);opacity:0}}

/* destination */
.ft-scene{position:absolute;inset:0;background:#55ADE7;overflow:hidden;overflow:clip}
.ft-scene-plate{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(1) translateY(0);transition:transform 1.1s cubic-bezier(.2,.8,.2,1)}
.ft-scene-landing .ft-scene-plate{transform:scale(1.18) translateY(-6%);transition:none}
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
.ft-halo span{width:32px;height:32px;border-radius:50%;border:5px solid #FFE600;box-shadow:0 0 10px 2px rgba(255,230,0,.7)}

/* cotton-cloud UI */
.ft-cloud{position:relative;display:inline-grid;place-items:center;border:0;background:var(--cloud) center/100% 100% no-repeat;padding:0;filter:drop-shadow(0 8px 10px rgba(0,40,90,.22))}
.ft-cloud-body{position:relative;display:inline-flex;align-items:center;gap:.35em}
.ft-play{cursor:pointer;width:clamp(190px,24vw,300px);aspect-ratio:2/1;color:#70257C;transition:transform .15s}
.ft-play-word{font:400 clamp(44px,5.6vw,70px)/1 Anton,Impact,sans-serif;letter-spacing:.02em;text-transform:uppercase;padding-top:.06em}
.ft-play svg{width:clamp(30px,3.6vw,46px);height:auto}
.ft-play:hover{transform:scale(1.04)}
.ft-play:active{transform:scale(.97)}
.ft-backmap{cursor:pointer;height:72px;width:230px;font:900 15px/1.05 Nunito,sans-serif;color:#242222;text-align:left}
.ft-backmap .ft-cloud-body{gap:8px}
.ft-backmap img{width:58px;height:auto}
.ft-backmap-globe svg{width:26px;height:26px;display:block}

/* round buttons + hud */
.ft-hud{position:absolute;display:flex;gap:12px;align-items:center;z-index:20}
.ft-hud-tl{left:max(16px,env(safe-area-inset-left));top:max(16px,env(safe-area-inset-top))}
.ft-hud-tr{right:max(16px,env(safe-area-inset-right));top:max(16px,env(safe-area-inset-top))}
.ft-hud-bl{left:max(16px,env(safe-area-inset-left));bottom:max(16px,env(safe-area-inset-bottom))}
.ft-round{width:60px;height:60px;border-radius:50%;border:3px solid #fff;display:grid;place-items:center;cursor:pointer;padding:0;box-shadow:inset 0 -5px 0 rgba(0,0,0,.18),inset 0 4px 6px rgba(255,255,255,.45),0 5px 10px rgba(0,30,70,.3);transition:transform .12s}
.ft-round svg{width:30px;height:30px}
.ft-round:active{transform:translateY(2px) scale(.96)}
.ft-purple{background:radial-gradient(circle at 35% 30%,#9a4aa8,#70257C 60%,#561a60);color:#fff}
.ft-yellow{background:radial-gradient(circle at 35% 30%,#fff38a,#FFE600 55%,#e6b23c);color:#242222}
.ft-listbtn{display:inline-flex;align-items:center;gap:8px;height:52px;padding:0 20px 0 14px;border-radius:999px;border:3px solid #fff;background:#FAF5ED;color:#242222;font:900 17px/1 Nunito,sans-serif;cursor:pointer;box-shadow:0 5px 12px rgba(0,30,70,.3)}
.ft-listbtn svg{width:24px;height:24px;color:#ED1C24}
.ft-sheet{position:absolute;z-index:30;left:50%;bottom:max(84px,calc(env(safe-area-inset-bottom) + 84px));transform:translateX(-50%);width:min(420px,calc(100vw - 28px));max-height:calc(100svh - 120px);overflow:auto;background:#FAF5ED;border-radius:28px;padding:18px 18px 14px;box-shadow:0 18px 40px rgba(0,30,70,.35)}
.ft-sheet h2{margin:2px 6px 12px;font:900 22px/1.1 Nunito,sans-serif}
.ft-sheet ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.ft-sheet li button{width:100%;min-height:56px;display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left;border:0;border-radius:18px;background:#fff;padding:10px 16px;cursor:pointer;box-shadow:0 2px 0 rgba(0,0,0,.08)}
.ft-sheet li button strong{font:900 17px/1.1 Nunito,sans-serif;color:#242222}
.ft-sheet li button span{font:700 14px/1.2 Nunito,sans-serif;color:#555}
.ft-sheet li button:disabled{opacity:.6;cursor:default}
.ft-settings{top:max(88px,calc(env(safe-area-inset-top) + 88px));bottom:auto;left:auto;right:max(16px,env(safe-area-inset-right));transform:none;width:min(340px,calc(100vw - 28px))}
.ft-settings label{display:flex;align-items:center;gap:12px;min-height:48px;font:800 17px/1.2 Nunito,sans-serif;cursor:pointer}
.ft-settings input{width:24px;height:24px;accent-color:#70257C}
.ft-note{margin:4px 0 8px;font:700 14px/1.3 Nunito,sans-serif;color:#555}

/* the cloud bank */
.ft-veil{position:absolute;inset:0;pointer-events:none;z-index:40}
.ft-veil-closed{pointer-events:auto}
.ft-veil-wash{position:absolute;inset:0;background:#FAF5ED;opacity:0;transition:opacity calc(var(--vdur) * .7) ease}
.ft-veil-closed .ft-veil-wash{opacity:1;transition-delay:calc(var(--vdur) * .3)}
.ft-veil img{position:absolute;left:50%;top:50%;width:max(110vmax,900px);transition:transform var(--vdur) cubic-bezier(.6,0,.3,1),opacity var(--vdur) ease;opacity:0}
.ft-veil-closed img{opacity:1}
.ft-skip{position:absolute;z-index:50;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));min-height:48px;padding:0 20px;border-radius:999px;border:0;background:rgba(36,34,34,.72);color:#fff;font:900 16px/1 Nunito,sans-serif;cursor:pointer}

/* calm mode / reduced motion */
.ft-calm .ft-stop-glow,.ft-calm .ft-bus-body,.ft-calm .ft-exhaust i{animation:none!important}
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
