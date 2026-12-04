// The Sunday School building in Chicago (Field Trip). Arriving from the map, Big Mama's bus pulls up out front:
// outside → through the doors (walk-in video) → the hallway → tap your locker (video) → it swings open (video) →
// find the chalk → the locker shuts, back down the hallway and out to the courtyard (videos) → Tenny's hopscotch.
// From the courtyard, "Visit the school" comes back in at your open locker (Big Mama points you to the boombox).
// Every video starts and ends on one of the still plates. Each is laid over its plate at the rect its first frame
// was matched to, and on its last frame the next plate takes over at the rect that frame was matched to, so every
// hand-over is seamless on any screen shape. Nothing can be tapped while a video plays.
// Inside: a working boombox (original songs only), merch previews (no shopping) and the stickers on the door.
import * as React from "react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { usePlayer, playerAvatar, mamaSay, mamaStop, busSfx } from "./Family.tsx"
import { Puppet, useAvatarManifest, cssUrl, cdnUrl, rescueMedia } from "./Avatar.tsx"
import { startStage, PLATE as COURT } from "./ChicagoGame.tsx"

export type Track = { id: string; title: string; kind: "tape" | "cd"; src: string }
type Rect = [number, number, number, number] // plate px: x0, y0, x1, y1
type Spot = { id: string; label: string; box: Rect }
type PlateDef = { src: string; w: number; h: number; alt: string }
type Room = "outside" | "hallway" | "lockers" | "open"

const PLATES: Record<Room, PlateDef> = {
    outside: { src: "school/exterior.webp", w: 1672, h: 941, alt: "The Sunday School building: brick and stone, SUNDAY SCHOOL carved over the doors" },
    hallway: { src: "school/hallway.webp", w: 1672, h: 941, alt: "The school hallway with lockers on both sides. Over the far doors: TO GOD BE THE GLORY" },
    lockers: { src: "school/lockers-closed.webp", w: 1671, h: 941, alt: "Five lockers: teal, green, yellow, blue and blue" },
    open: { src: "school/locker-open.webp", w: 1671, h: 941, alt: "Your yellow locker, open" },
}
const full = (r: Room): Rect => [0, 0, PLATES[r].w, PLATES[r].h]
// the videos, with the plate rects their first and last frames match (measured frame by frame)
const VID = {
    walkIn: "school/walk-in.mp4", // exterior (whole) → hallway (whole)
    toLocker: "school/hall-to-locker.mp4", // hallway (whole) → lockers, LOCKER_END
    open: "school/locker-open.mp4", // lockers, LOCKER_NEAR → open, OPEN_NEAR
    close: "school/locker-close.mp4", // the same, backwards
    toHall: "school/locker-to-hall.mp4", // lockers, LOCKER_NEAR → hallway, HALL_BACK
    toCourt: "school/hall-to-court.mp4", // hallway (whole) → the courtyard plate (whole)
}
const LOCKER_END: Rect = [195.7, 174.9, 1441.7, 877.5]
const LOCKER_NEAR: Rect = [143.4, 175.6, 1494.4, 877.2]
const OPEN_NEAR: Rect = [320.6, 258, 1299, 766]
const HALL_BACK: Rect = [0, 36, 1672, 904]
// resting at the open locker: the whole locker, chalk and all, but only a short lean from OPEN_NEAR (where the close video
// starts), so shutting the door never zooms far in before the video pulls back
const OPEN_VIEW: Rect = [262, 218, 1358, 834]
// on a phone the camera looks at one slice; these keep it on the thing that matters (the x it centres on, in plate px)
const LOCKER_X = 838 // your yellow locker
const FOCUS: Record<Room, number> = { outside: 864, hallway: 836, lockers: LOCKER_X, open: LOCKER_X } // outside: the doors; hallway: straight down the middle
const fr = (r: Rect, x: number) => (x - r[0]) / (r[2] - r[0])
const CHALK = { x: 798, y: 700, w: 92, h: 100 } // the bucket on the locker floor, in front of the lunchbox
// Big Mama at the wheel, front-on, pulled up in the right-hand lane out front
const BUS = { src: "bus/intro-big-mama.webp", x: 892, y: 628, w: 236 }

const SPOTS: Record<Room, Spot[]> = {
    outside: [{ id: "doors", label: "Go inside", box: [806, 418, 922, 584] }],
    hallway: [
        { id: "lockers", label: "Find your locker", box: [318, 272, 492, 628] }, // the left-hand bank (camera left)
    ],
    lockers: [],
    open: [
        { id: "boombox", label: "Boombox", box: [722, 246, 880, 338] },
        { id: "music", label: "Tapes and CDs", box: [720, 350, 886, 418] },
        { id: "jacket", label: "Letterman jacket", box: [714, 456, 886, 624] },
        { id: "backpack", label: "Backpack", box: [711, 630, 784, 790] },
        { id: "lunchbox", label: "Lunchbox", box: [786, 706, 860, 795] },
        { id: "door", label: "Stickers on your locker door", box: [884, 300, 1012, 612] },
    ],
}
// a phone looks straight down the hallway, so it taps the lockers on the left wall that are in that view
const PHONE_SPOTS: Partial<Record<Room, Spot[]>> = {
    hallway: [{ id: "lockers", label: "Find your locker", box: [626, 368, 676, 472] }],
}
const MERCH: Record<string, { title: string; text: string }> = {
    jacket: { title: "Letterman jacket", text: "Green and white, with the big S. A Sunday School classic." },
    backpack: { title: "Sunday School backpack", text: "Room for your Bible, your notebook and a snack." },
    lunchbox: { title: "Sunday School lunchbox", text: "Big Mama says: don’t forget to say grace!" },
    door: { title: "Your locker stickers", text: "Number 10 and Tenny! Earn more stickers on your field trips." },
}

// the glowing white circle that shows where to tap: round, about the size of the thing
const ringSize = (b: number[]) => {
    const w = b[2] - b[0], h = b[3] - b[1]
    return Math.round(Math.min(Math.max(w, h), Math.min(w, h) * 1.4))
}
// cover the screen with rect r of the plate; a phone sees a slice of it, centred at fraction fx across
function fitCam(vp: { w: number; h: number }, r: Rect, fx: number) {
    const rw = r[2] - r[0], rh = r[3] - r[1]
    const s = Math.max(vp.w / rw, vp.h / rh)
    const vw = vp.w / s, vh = vp.h / s
    const left = Math.min(r[2] - vw, Math.max(r[0], r[0] + fx * rw - vw / 2))
    const top = Math.min(r[3] - vh, Math.max(r[1], r[1] + rh / 2 - vh / 2))
    return { s, x: -left * s, y: -top * s }
}
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export default function School({
    base,
    quick,
    sound,
    tracks,
    cloudBg,
    entry,
    landing,
    chalk,
    onChalk,
    onCourtyard,
    onHalo,
    onTrack,
}: {
    base: string
    quick: boolean
    sound: boolean
    tracks: Track[]
    cloudBg: string
    entry: "arrive" | "visit" // off the bus from the map (out front), or back in from the courtyard (the hallway)
    landing: boolean // still dropping in from the map
    chalk: boolean // already picked up the chalk on this trip
    onChalk: () => void
    onCourtyard: () => void // out the back doors: the courtyard takes over on the video's last frame
    onHalo: () => void
    onTrack?: (e: string, d?: Record<string, any>) => void
}) {
    const [vp, setVp] = useState({ w: 1280, h: 800 })
    useLayoutEffect(() => {
        const f = () => setVp({ w: window.innerWidth, h: window.innerHeight })
        f()
        window.addEventListener("resize", f)
        return () => window.removeEventListener("resize", f)
    }, [])
    const portrait = vp.w / vp.h < 0.9
    const first: Room = entry === "arrive" ? "outside" : "open"
    const firstR: Rect = first === "open" ? OPEN_VIEW : full(first)
    const [room, setRoom] = useState<Room>(first)
    // the camera: which rect of the plate fills the screen, where a phone's slice sits, and how long the move takes
    const [cam, setCam] = useState<{ r: Rect; fx: number; ms: number }>({ r: firstR, fx: fr(firstR, FOCUS[first]), ms: 0 })
    const [lock, setLock] = useState(false) // a video or a camera move is running: nothing to tap
    const busy = useRef(false)
    const alive = useRef(true)
    useEffect(() => () => void (alive.current = false), [])
    const heardHall = useRef(entry === "visit")
    const [taking, setTaking] = useState(false)
    const [court, setCourt] = useState(false) // heading out the back: frame the hallway as the courtyard will be framed
    const gone = useRef(false) // the courtyard has taken over: nothing here shows again (it fades out under the courtyard)
    // back in from the courtyard: Big Mama points you at the boombox, which glows until you open it
    const [invite, setInvite] = useState(entry === "visit")
    useEffect(() => {
        if (entry !== "visit") return
        const t = setTimeout(() => mamaSay(base, "school-music", { sound }), quick ? 0 : 500)
        return () => {
            clearTimeout(t)
            mamaStop()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // the profile button shows the player's own avatar (guests keep the halo ring)
    const who = usePlayer()
    const me = playerAvatar(who)
    const avatarM = useAvatarManifest(base)
    const [card, setCard] = useState<string | null>(null)
    const [player, setPlayer] = useState(false)

    // ---------------- Big Mama's bus pulls up out front, then her welcome
    const [bus, setBus] = useState<"off" | "in" | "gone">(entry === "arrive" && quick ? "in" : "off")
    useEffect(() => {
        if (entry !== "arrive" || landing) return
        if (quick) {
            mamaSay(base, "chicago-welcome", { sound })
            return () => mamaStop()
        }
        const a = setTimeout(() => setBus((b) => (b === "off" ? "in" : b)), 200)
        const screech = busSfx(base, "brake", { sound, delay: 1350 })
        const b = setTimeout(() => mamaSay(base, "chicago-welcome", { sound }), 2300)
        return () => {
            screech()
            clearTimeout(a)
            clearTimeout(b)
            mamaStop()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [landing])

    // ---------------- music
    const audio = useRef<HTMLAudioElement | null>(null)
    const [cur, setCur] = useState<number>(-1)
    const [playing, setPlaying] = useState(false)
    const [vol, setVol] = useState(0.7)
    useEffect(() => () => audio.current?.pause(), [])
    useEffect(() => {
        if (!sound) audio.current?.pause()
    }, [sound])
    const playTrack = (i: number) => {
        if (!sound) return
        const t = tracks[i]
        if (!t) return
        if (!audio.current) {
            audio.current = rescueMedia(new Audio())
            audio.current.onended = () => setCur((c) => {
                const n = (c + 1) % tracks.length
                setTimeout(() => playTrack(n), 400)
                return c
            })
            audio.current.onpause = () => setPlaying(false)
            audio.current.onplay = () => setPlaying(true)
        }
        audio.current.volume = vol
        if (cur !== i) audio.current.src = t.src
        mamaStop()
        audio.current.play().catch(() => {})
        setCur(i)
        onTrack?.("boombox_play", { song: t.id })
    }
    const togglePlay = () => {
        if (playing) audio.current?.pause()
        else playTrack(cur < 0 ? 0 : cur)
    }
    useEffect(() => {
        if (audio.current) audio.current.volume = vol
    }, [vol])

    // ---------------- the videos
    // One <video> plays them all, so a phone that let it play once with sound keeps letting it. It sits in the
    // stage over rect vidAt of the current plate; it shows only once its first frame is up (that frame matches the
    // plate under it), and its last frame stays up until the next plate has painted under it.
    const vidRef = useRef<HTMLVideoElement | null>(null)
    const [vidAt, setVidAt] = useState<Rect>(full(first))
    const vidEnd = useRef<(() => void) | null>(null)
    const hideT = useRef<any>(0)
    const vidUrl = (src: string) => cdnUrl(`${base}${src}`)
    // load a video into the player ahead of time (paused, hidden), so it starts the moment it's asked for
    const primeVid = (src: string, at: Rect) =>
        new Promise<void>((resolve) => {
            const v = vidRef.current
            if (quick || !v) return resolve()
            clearTimeout(hideT.current)
            v.style.opacity = "0"
            setVidAt(at)
            if (v.src === vidUrl(src) && v.readyState >= 2) return resolve()
            const t = setTimeout(done, 1500)
            function done() {
                clearTimeout(t)
                v!.removeEventListener("loadeddata", done)
                resolve()
            }
            v.addEventListener("loadeddata", done)
            v.muted = !sound
            v.preload = "auto"
            v.src = vidUrl(src)
            v.load()
        })
    // play a video over rect `at`; onShow runs as its first frame comes up (a camera move can ride along with it)
    const runVid = (src: string, at: Rect, onShow?: () => void) =>
        new Promise<void>((resolve) => {
            const v = vidRef.current
            if (quick || !v) return onShow?.(), resolve()
            clearTimeout(hideT.current)
            vidEnd.current?.()
            let done = false
            const finish = () => {
                if (done) return
                done = true
                clearTimeout(t)
                v.onplaying = v.onended = v.oncanplay = null
                vidEnd.current = null
                resolve()
            }
            const t = setTimeout(finish, 12000) // a stalled video never strands anyone
            vidEnd.current = finish
            v.style.opacity = "0"
            setVidAt(at)
            let shown = false
            const show = () => {
                const up = () => {
                    if (done) return
                    v.style.opacity = "1"
                    if (!shown) (shown = true), onShow?.()
                }
                const rv = (v as any).requestVideoFrameCallback
                if (rv) rv.call(v, up)
                else up()
            }
            v.onplaying = show
            v.onended = finish
            const go = () =>
                v.play().catch(() => {
                    v.muted = true // sound refused: play it silent
                    v.play().catch(() => {})
                })
            v.oncanplay = () => v.paused && !done && go() // after a refused CDN file is fetched again
            v.muted = !sound
            v.volume = 0.7
            if (v.src === vidUrl(src)) v.currentTime = 0 // primed: already loaded
            else v.src = vidUrl(src)
            go()
        })
    const hideVid = () => {
        clearTimeout(hideT.current)
        hideT.current = setTimeout(() => vidRef.current && (vidRef.current.style.opacity = "0"), 150)
    }
    useEffect(
        () => () => {
            vidEnd.current?.()
            vidRef.current?.pause()
        },
        []
    )
    // on a video's last frame: the next plate, framed exactly as that frame (same screen mapping, no jump)
    const land = (to: Room, r: Rect, fx: number) => {
        setRoom(to)
        setCam({ r, fx, ms: 0 })
        setVidAt(r)
        onTrack?.("school_room", { room: to })
    }
    const ease = (r: Rect, x: number, ms: number) => setCam({ r, fx: fr(r, x), ms: quick ? 0 : ms })
    const seq = async (f: () => Promise<void>) => {
        if (busy.current) return
        busy.current = true
        setLock(true)
        setCard(null)
        setPlayer(false)
        try {
            await f()
        } finally {
            busy.current = false
            if (alive.current && !gone.current) setLock(false)
        }
    }

    // out front → the hallway
    const goInside = () =>
        seq(async () => {
            mamaStop()
            setBus((b) => (b === "off" ? b : "gone"))
            onTrack?.("school_walk_in")
            new Image().src = `${base}${PLATES.hallway.src}`
            // a phone turns toward the lockers while we walk in (the move rides on the video, so nothing jumps after it)
            const fx = fr(full("hallway"), FOCUS.hallway)
            await runVid(VID.walkIn, full("outside"), () => setCam({ r: full("outside"), fx, ms: quick ? 0 : 4200 }))
            if (!alive.current) return
            land("hallway", full("hallway"), fx)
            hideVid()
            if (!heardHall.current) {
                heardHall.current = true
                mamaSay(base, "school-find-locker", { sound })
            }
        })
    // the hallway → your locker → it opens
    const toLocker = () =>
        seq(async () => {
            mamaStop()
            ;[PLATES.lockers.src, PLATES.open.src, "school/chalk.webp"].forEach((s) => (new Image().src = `${base}${s}`))
            const fx = fr(LOCKER_END, LOCKER_X) // the phone's slice ends on the yellow locker, panning there as we walk
            await runVid(VID.toLocker, full("hallway"), () => setCam({ r: full("hallway"), fx, ms: quick ? 0 : 4200 }))
            if (!alive.current) return
            land("lockers", LOCKER_END, fx)
            await wait(40)
            ease(LOCKER_NEAR, LOCKER_X, 500) // a half step closer, where the door-opening shot begins
            const fx2 = fr(LOCKER_NEAR, LOCKER_X)
            await runVid(VID.open, LOCKER_NEAR)
            if (!alive.current) return
            land("open", OPEN_NEAR, fx2)
            hideVid()
            await wait(60)
            ease(OPEN_VIEW, LOCKER_X, 900) // step back to see the whole locker, floor and all
            if (!chalk) mamaSay(base, "school-open-locker", { sound })
            await wait(quick ? 0 : 900)
        })
    // the locker shuts and we walk back up the hallway
    const shutLocker = async () => {
        const fx = fr(OPEN_NEAR, LOCKER_X)
        setInvite(false)
        // a short lean in to where the close video starts, with the video already loaded so it runs on straight away
        setCam({ r: OPEN_NEAR, fx, ms: quick ? 0 : 380 })
        await Promise.all([primeVid(VID.close, OPEN_NEAR), wait(quick ? 0 : 380)])
        if (!alive.current) return false
        await runVid(VID.close, OPEN_NEAR)
        if (!alive.current) return false
        land("lockers", LOCKER_NEAR, fx)
        await runVid(VID.toHall, LOCKER_NEAR)
        if (!alive.current) return false
        land("hallway", HALL_BACK, fx)
        return true
    }
    // the hallway → out the back doors to the courtyard
    const outBack = async () => {
        new Image().src = `${base}scenes/chicago-courtyard.webp`
        onTrack?.("school_out_back")
        // the camera eases to the courtyard's framing while we walk out (not before), so the hand-over never jumps
        await runVid(VID.toCourt, full("hallway"), () => setCourt(true))
        if (!alive.current) return
        gone.current = true
        onCourtyard()
    }
    const closeLocker = () =>
        seq(async () => {
            mamaStop()
            if (!(await shutLocker())) return
            hideVid()
            await wait(60)
            ease(full("hallway"), FOCUS.hallway, 700)
            await wait(quick ? 0 : 700)
        })
    // the chalk: the locker shuts straight away while Big Mama talks, then back down the hallway and out to recess
    const takeChalk = () =>
        seq(async () => {
            setTaking(true)
            onTrack?.("school_chalk")
            const said = mamaSay(base, "school-chalk", { sound })
            setTimeout(() => alive.current && onChalk(), quick ? 0 : 650)
            if (!(await shutLocker())) return
            await Promise.race([said, wait(6000)]) // she finishes before the courtyard's own voices start (never a hang)
            if (!alive.current) return
            await outBack()
        })
    const tap = (sp: Spot) => {
        if (lock) return
        if (sp.id === "doors") return goInside()
        if (sp.id === "lockers") return toLocker()
        if (sp.id === "boombox" || sp.id === "music") {
            setPlayer(true)
            if (invite) return setInvite(false) // she has just said it
            return void mamaSay(base, "school-music", { sound })
        }
        setCard(sp.id)
    }
    const back = () => {
        if (room === "open") return closeLocker()
        if (room === "hallway") return seq(outBack)
    }

    const showChalk = room === "open" && !chalk
    const hint = lock ? null : room === "outside" ? "Tap the doors to go inside." : room === "hallway" ? "Which locker is yours? Tap it!" : showChalk ? "Find the chalk!" : invite ? "Tap the boombox to play some music!" : null
    // the last video ends on the courtyard plate (same shape as the hallway), framed as ChicagoGame frames it
    const fit = court ? ((c) => ({ ...c, s: (c.s * COURT.w) / PLATES.hallway.w }))(startStage(vp)) : fitCam(vp, cam.r, portrait ? cam.fx : 0.5)
    const plate = PLATES[room]
    const stageStyle: React.CSSProperties = {
        width: plate.w,
        height: plate.h,
        transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.s})`,
        transition: court && !quick ? "transform 4200ms cubic-bezier(.45,0,.25,1)" : cam.ms ? `transform ${cam.ms}ms cubic-bezier(.45,0,.25,1)` : "none",
    }
    // what's worth fetching before it's needed
    const next = room === "outside" ? [VID.walkIn, VID.toLocker] : room === "hallway" ? [VID.toLocker, VID.open, VID.toCourt] : [VID.close, VID.toHall, VID.toCourt]

    return (
        <div className={`sc-root ${portrait ? "sc-portrait" : ""} ${lock ? "sc-locked" : ""}`} style={{ ["--cloud" as any]: cloudBg, ["--soft" as any]: cssUrl(`${base}ui/simple-cloud-wide.webp`), ["--soft-tall" as any]: cssUrl(`${base}ui/simple-cloud-tall.webp`) }}>
            <style>{CSS}</style>
            <div className="sc-stage" style={stageStyle}>
                <img className="sc-plate" src={`${base}${plate.src}`} alt={plate.alt} draggable={false} />
                {room === "outside" && bus !== "off" && (
                    <div className={`sc-bus sc-bus-${bus} ${quick ? "sc-noanim" : ""}`} style={{ left: BUS.x, top: BUS.y, width: BUS.w }}>
                        <img src={`${base}${BUS.src}`} alt="Big Mama’s Sunday School bus, parked out front" draggable={false} />
                    </div>
                )}
                {room === "open" && playing && (
                    <div className="sc-speakers" aria-hidden="true">
                        <i style={{ left: 744, top: 293 }} />
                        <i style={{ left: 858, top: 293 }} />
                    </div>
                )}
                {!quick && (
                    <video
                        ref={vidRef}
                        className="sc-vid"
                        style={{ left: vidAt[0], top: vidAt[1], width: vidAt[2] - vidAt[0], height: vidAt[3] - vidAt[1] }}
                        preload="auto"
                        playsInline
                        disablePictureInPicture
                        aria-hidden="true"
                    />
                )}
                {!lock &&
                    ((portrait && PHONE_SPOTS[room]) || SPOTS[room]).map((sp, i) => (
                        <button
                            key={`${room}-${sp.id}-${i}`}
                            type="button"
                            className={`sc-spot ${sp.id === "doors" || sp.id === "lockers" || (invite && sp.id === "boombox") ? "sc-spot-pulse" : ""}`}
                            aria-label={sp.label}
                            title={sp.label}
                            style={{ left: sp.box[0], top: sp.box[1], width: sp.box[2] - sp.box[0], height: sp.box[3] - sp.box[1], ["--d" as any]: `${ringSize(sp.box)}px` }}
                            onClick={() => tap(sp)}
                        />
                    ))}
                {showChalk && (
                    <button
                        type="button"
                        className={`sc-chalk ${taking ? "sc-chalk-took" : ""} ${lock ? "" : "sc-spot-pulse"}`}
                        style={{ left: CHALK.x - 18, top: CHALK.y - 14, width: CHALK.w + 36, height: CHALK.h + 28, ["--d" as any]: `${CHALK.w + 50}px` }}
                        aria-label="The bucket of sidewalk chalk"
                        title="The chalk"
                        disabled={lock}
                        onClick={takeChalk}
                    >
                        <img src={`${base}school/chalk.webp`} alt="" draggable={false} style={{ left: 18, top: 14, width: CHALK.w, height: CHALK.h }} />
                    </button>
                )}
            </div>
            {!quick && (
                <div className="sc-preload" aria-hidden="true">
                    {next.map((s) => (
                        <video key={s} src={`${base}${s}`} preload="auto" muted playsInline />
                    ))}
                </div>
            )}

            {hint && (
                <div className="sc-hint" key={`${room}-${hint}`}>
                    {hint}
                </div>
            )}

            {!lock && room !== "outside" && (
                <div className="sc-hud">
                    <button type="button" className="sc-back" onClick={back}>
                        ‹ {room === "open" ? "Close locker" : "Back to the courtyard"}
                    </button>
                </div>
            )}

            <button type="button" className={`sc-halo ${me ? "sc-me" : ""}`} onClick={onHalo} aria-label="My profile, stickers and Halo Score" title="My profile">
                {me ? <Puppet base={base} m={avatarM} a={me} view="head" /> : <span className="sc-halo-ring" />}
            </button>

            {card && MERCH[card] && (
                <div className="sc-card" role="dialog" aria-label={MERCH[card].title}>
                    <strong>{MERCH[card].title}</strong>
                    <p>{MERCH[card].text}</p>
                    <button type="button" className="sc-btn" onClick={() => setCard(null)}>
                        OK
                    </button>
                </div>
            )}

            {player && (
                <div className="sc-player" role="dialog" aria-label="Boombox">
                    <div className="sc-player-in">
                    <div className="sc-player-head">
                        <strong>Boombox</strong>
                        <button type="button" className="sc-x" onClick={() => setPlayer(false)} aria-label="Close the boombox">
                            ✕
                        </button>
                    </div>
                    {!sound && <p className="sc-note">Sound is off. Turn it on with the yellow button to listen.</p>}
                    {(["tape", "cd"] as const).map((kind) => {
                        const list = tracks.map((t, i) => ({ t, i })).filter((x) => x.t.kind === kind)
                        if (!list.length) return null
                        return (
                            <div key={kind}>
                                <h3>{kind === "tape" ? "Tapes" : "CDs"}</h3>
                                <ul className={`sc-shelf sc-${kind}`}>
                                    {list.map(({ t, i }) => (
                                        <li key={t.id}>
                                            <button type="button" className={cur === i ? "sc-on" : ""} onClick={() => playTrack(i)} disabled={!sound} aria-pressed={cur === i && playing}>
                                                <span className="sc-label">{t.title}</span>
                                                {cur === i && playing && <span className="sc-eq" aria-hidden="true"><i /><i /><i /></span>}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )
                    })}
                    <div className="sc-controls">
                        <button type="button" onClick={() => playTrack((cur - 1 + tracks.length) % tracks.length)} disabled={!sound} aria-label="Previous song">
                            ⏮
                        </button>
                        <button type="button" className="sc-big" onClick={togglePlay} disabled={!sound} aria-label={playing ? "Pause" : "Play"}>
                            {playing ? "❚❚" : "▶"}
                        </button>
                        <button type="button" onClick={() => playTrack((cur + 1) % tracks.length)} disabled={!sound} aria-label="Next song">
                            ⏭
                        </button>
                        <label className="sc-vol">
                            <span>Volume</span>
                            <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={vol} onChange={(e) => setVol(parseFloat(e.target.value))} />
                        </label>
                    </div>
                    {cur >= 0 && <p className="sc-now">{playing ? "Now playing: " : "Paused: "}{tracks[cur].title}</p>}
                    </div>
                </div>
            )}
        </div>
    )
}

const CSS = `
.sc-root{position:absolute;inset:0;overflow:hidden;overflow:clip;background:#2a1a12}
.sc-stage{position:absolute;left:0;top:0;transform-origin:0 0}
.sc-plate{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.sc-vid{position:absolute;display:block;object-fit:fill;opacity:0;pointer-events:none;background:transparent}
.sc-preload{position:absolute;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none}
.sc-preload video{width:1px;height:1px}
.sc-locked .sc-stage{pointer-events:none}
/* Big Mama's bus comes down the road toward us and stops out front */
.sc-bus{position:absolute;transform-origin:50% 100%;transition:opacity .3s}
.sc-bus img{width:100%;display:block;filter:drop-shadow(0 12px 10px rgba(0,0,0,.35))}
.sc-bus-in{animation:sc-busin 1.9s cubic-bezier(.2,.6,.3,1) both,sc-brake .5s 1.75s ease-out}
.sc-bus-gone{opacity:0}
.sc-noanim{animation:none!important}
@keyframes sc-busin{from{transform:translate(-84px,-232px) scale(.3);opacity:0}12%{opacity:1}to{transform:none}}
@keyframes sc-brake{0%{transform:none}35%{transform:translateY(5px) scale(1.012,.982)}70%{transform:translateY(-2px)}100%{transform:none}}
/* the chalk bucket: its own layer on the locker floor */
.sc-chalk{position:absolute;border:0;background:transparent;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent;animation:sc-chalkin .5s .25s both}
.sc-chalk img{position:absolute;display:block;pointer-events:none;filter:drop-shadow(0 5px 4px rgba(0,0,0,.3))}
.sc-chalk::after{content:"";position:absolute;left:50%;top:50%;width:var(--d);height:var(--d);transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;opacity:0;
 box-shadow:0 0 0 7px rgba(255,255,255,.95),0 0 34px 12px rgba(255,255,255,.75),inset 0 0 30px 8px rgba(255,255,255,.5)}
.sc-chalk:focus-visible{outline:none}
.sc-chalk:disabled{cursor:default}
.sc-chalk-took{animation:sc-took .65s ease-in both}
.sc-chalk-took::after{display:none}
@keyframes sc-chalkin{from{opacity:0;transform:translateY(10px)}}
@keyframes sc-took{0%{transform:none}35%{transform:translateY(-40px) scale(1.25)}100%{transform:translateY(-120px) scale(1.6);opacity:0}}


.sc-speakers i{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;box-shadow:0 0 0 3px rgba(255,255,255,.7);animation:sc-thump .45s ease-out infinite}
.sc-speakers i:nth-child(2){animation-delay:.22s}
@keyframes sc-thump{from{transform:scale(.8);opacity:.9}to{transform:scale(1.5);opacity:0}}

.sc-spot{position:absolute;border:0;background:transparent;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
.sc-spot::after{content:"";position:absolute;left:50%;top:50%;width:var(--d);height:var(--d);transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;opacity:0;transition:opacity .2s;
 box-shadow:0 0 0 7px rgba(255,255,255,.95),0 0 34px 12px rgba(255,255,255,.75),inset 0 0 30px 8px rgba(255,255,255,.5)}
.sc-spot:hover::after,.sc-spot:focus-visible::after{opacity:1}
.sc-spot:focus-visible{outline:none}
.sc-spot-pulse::after{animation:sc-pulse 2.2s ease-in-out infinite}
@keyframes sc-pulse{0%,100%{opacity:.15}50%{opacity:1}}

.sc-hint{position:absolute;left:50%;top:max(18px,env(safe-area-inset-top));transform:translateX(-50%);z-index:6;isolation:isolate;box-sizing:border-box;max-width:calc(100vw - 170px);padding:26px 58px 30px;font:800 clamp(16px,1.6vw,21px)/1.25 Nunito,sans-serif;color:#242222;text-align:center;white-space:nowrap;animation:sc-in .4s .2s both}
.sc-hint::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:var(--soft) center/100% 100% no-repeat;opacity:.86;filter:drop-shadow(0 6px 10px rgba(0,40,90,.22))}
@keyframes sc-in{from{opacity:0;transform:translate(-50%,-8px)}}
.sc-portrait .sc-hint{top:calc(env(safe-area-inset-top) + 152px);font-size:16px;white-space:normal;width:max-content;max-width:calc(100vw - 32px);padding:24px 46px 28px}

.sc-hud{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));display:flex;gap:12px;align-items:center;z-index:6}
.sc-back{min-height:52px;padding:0 20px;border-radius:999px;border:3px solid #fff;background:#FAF5ED;color:#242222;font:900 16px/1 Nunito,sans-serif;cursor:pointer;box-shadow:0 5px 12px rgba(0,0,0,.3)}
.sc-halo{position:absolute;left:max(16px,env(safe-area-inset-left));top:max(16px,env(safe-area-inset-top));z-index:6;width:60px;height:60px;padding:0;border-radius:50%;border:3px solid #fff;background:radial-gradient(circle at 50% 45%,#123a63,#07192c);cursor:pointer;display:grid;place-items:center;box-shadow:0 5px 12px rgba(0,0,0,.3)}
.sc-halo.sc-me{background:#fff;overflow:hidden}
.sc-me > *{width:100%;height:100%}
.sc-portrait .sc-halo{top:calc(env(safe-area-inset-top) + 84px)}
.sc-portrait .sc-player{top:calc(env(safe-area-inset-top) + 160px)}
.sc-portrait .sc-player-in{max-height:calc(100svh - 300px)}
@media (max-width:520px){.sc-vol span{display:none}}
.sc-halo-ring{width:34px;height:34px;border-radius:50%;border:5px solid #FFE600;box-shadow:0 0 10px 2px rgba(255,230,0,.7)}

.sc-card{position:absolute;left:50%;bottom:max(90px,calc(env(safe-area-inset-bottom) + 90px));transform:translateX(-50%);z-index:7;width:min(380px,92vw);background:#FAF5ED;border-radius:26px;padding:18px 20px 16px;text-align:center;box-shadow:0 16px 34px rgba(0,0,0,.35)}
.sc-card strong{font:900 21px/1.1 Nunito,sans-serif}
.sc-card p{margin:6px 0 10px;font:700 16px/1.35 Nunito,sans-serif;color:#333}
.sc-btn{min-height:48px;padding:0 26px;border-radius:999px;border:3px solid #fff;background:linear-gradient(180deg,#fff38a 0%,#FFE600 50%,#e6b23c 100%);color:#242222;font:900 16px/1 Nunito,sans-serif;cursor:pointer}

.sc-player{position:absolute;z-index:7;right:max(80px,calc(env(safe-area-inset-right) + 80px));top:calc(env(safe-area-inset-top) + 100px);box-sizing:border-box;width:min(330px,calc(100vw - 160px));isolation:isolate;color:#242222}
.sc-player::before{content:"";position:absolute;inset:-62px -80px -70px;z-index:-1;pointer-events:none;background:var(--soft-tall) center/100% 100% no-repeat;opacity:.93;filter:drop-shadow(0 16px 24px rgba(0,40,90,.3))}
.sc-player-in{max-height:calc(100svh - 240px);overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain}
.sc-player-head{display:flex;align-items:center;justify-content:space-between}
.sc-player-head strong{font:400 26px/1 Anton,Impact,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#70257C}
.sc-x{flex:none;width:40px;height:40px;border-radius:50%;border:0;background:#242222;color:#fff;font:900 16px/1 Nunito,sans-serif;cursor:pointer}
.sc-player h3{margin:12px 0 6px;font:800 13px/1 Nunito,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#5e5850}
.sc-shelf{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.sc-shelf button{width:100%;min-height:40px;display:flex;align-items:center;justify-content:space-between;gap:8px;border:0;border-radius:10px;padding:8px 12px;cursor:pointer;text-align:left;font:800 15px/1.2 Nunito,sans-serif}
.sc-tape button{background:linear-gradient(#f7f2e6,#efe7d6);color:#242222;box-shadow:inset 0 0 0 2px #d9cfbb}
.sc-cd button{background:radial-gradient(circle at 18px 50%,#fff 3px,#cfd8e3 4px,#eef2f6 12px,#c8d4e2 20px,#f4f6f8 21px);padding-left:46px;color:#242222}
.sc-shelf button.sc-on{box-shadow:inset 0 0 0 3px #FFE600}
.sc-shelf button:disabled{opacity:.55;cursor:default}
.sc-eq{display:inline-flex;gap:3px;align-items:flex-end;height:16px}
.sc-eq i{width:4px;background:#70257C;animation:sc-eq .6s ease-in-out infinite alternate}
.sc-eq i:nth-child(2){animation-delay:.2s}
.sc-eq i:nth-child(3){animation-delay:.4s}
@keyframes sc-eq{from{height:4px}to{height:16px}}
.sc-controls{display:flex;align-items:center;gap:8px;margin-top:14px;min-width:0}
.sc-controls button{flex:none;width:44px;height:44px;padding:0;border-radius:50%;border:0;background:#242222;color:#fff;font:900 15px/1 Nunito,sans-serif;cursor:pointer}
.sc-controls .sc-big{width:52px;height:52px;background:#FFE600;color:#242222;font-size:19px;box-shadow:inset 0 0 0 2px #242222}
.sc-controls button:disabled{opacity:.5;cursor:default}
.sc-vol{display:flex;align-items:center;gap:6px;flex:1 1 0;min-width:0;font:800 12px/1 Nunito,sans-serif;color:#5e5850}
.sc-vol input{flex:1 1 0;min-width:0;width:100%;margin:0;accent-color:#70257C}
.sc-note{margin:8px 0 0;font:700 14px/1.3 Nunito,sans-serif;color:#70257C}
.sc-now{margin:10px 0 0;font:700 14px/1.3 Nunito,sans-serif;color:#242222}

@media (prefers-reduced-motion: reduce){.sc-bus,.sc-chalk{animation:none!important}.sc-speakers i,.sc-eq i{animation:none}.sc-spot-pulse::after{animation:none;opacity:1}}
`
