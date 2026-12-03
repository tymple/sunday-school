// The Sunday School building, across the road from the church (Field Trip phase 4):
// outside → through the doors (a short walk-in video: street → doors swing open → hallway) → hallway → straight on to the lockers → the yellow locker swings open on its hinge.
// Inside: a working boombox (original songs only), merch previews (no shopping), the stickers on the door,
// and the corkboard that opens My Stickers / Halo Score.
import * as React from "react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { usePlayer, playerAvatar, mamaSay, mamaStop } from "./Family.tsx"
import { Puppet, useAvatarManifest, cssUrl, rescueMedia } from "./Avatar.tsx"

export type Track = { id: string; title: string; kind: "tape" | "cd"; src: string }
type Spot = { id: string; label: string; box: [number, number, number, number] } // plate px: x0, y0, x1, y1
type PlateDef = { src: string; w: number; h: number; focus: [number, number]; alt: string }
type Room = "outside" | "hallway" | "lockers" | "open"

const PLATES: Record<Room, PlateDef> = {
    outside: { src: "school/exterior.webp", w: 1672, h: 941, focus: [862, 520], alt: "The Sunday School building: brick and stone, SUNDAY SCHOOL carved over the doors" },
    hallway: { src: "school/hallway.webp", w: 1672, h: 941, focus: [1098, 520], alt: "The school hallway with lockers on both sides. Over the far doors: TO GOD BE THE GLORY" },
    lockers: { src: "school/lockers-closed.webp", w: 1671, h: 941, focus: [838, 520], alt: "Five lockers: teal, green, yellow, blue and blue" },
    open: { src: "school/locker-open.webp", w: 1671, h: 941, focus: [838, 520], alt: "Your yellow locker, open" },
}
const DOOR = { x: 745, y: 229, w: 186, h: 577 } // closed yellow door on the locker plates (hinge on its right edge)
const SWING_COVER = { x: 923, y: 190 }
// walk-in video: its first frame is the exterior plate and its last frame is the hallway plate (same 16:9 framing)
const WALK_IN = "school/walk-in.mp4"
const SPOTS: Record<Room, Spot[]> = {
    outside: [{ id: "doors", label: "Go inside", box: [806, 418, 922, 584] }],
    hallway: [
        { id: "lockers", label: "Go to the lockers", box: [318, 272, 492, 628] },
        // a portrait phone looks a little right, at this bank (the walk-in pans over to it)
        { id: "lockers", label: "Go to the lockers", box: [1176, 300, 1306, 606] },
    ],
    lockers: [
        { id: "yellow", label: "Open your yellow locker", box: [745, 229, 931, 806] },
        { id: "board", label: "My stickers and Halo Score", box: [0, 150, 205, 532] },
    ],
    open: [
        { id: "boombox", label: "Boombox", box: [722, 246, 880, 338] },
        { id: "music", label: "Tapes and CDs", box: [720, 350, 886, 418] },
        { id: "jacket", label: "Letterman jacket", box: [714, 456, 886, 624] },
        { id: "backpack", label: "Backpack", box: [711, 630, 784, 790] },
        { id: "lunchbox", label: "Lunchbox", box: [786, 706, 860, 795] },
        { id: "door", label: "Stickers on your locker door", box: [884, 300, 1012, 612] },
        { id: "board", label: "My stickers and Halo Score", box: [0, 150, 205, 532] },
    ],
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

function usePlateFit(room: Room, portrait: boolean) {
    const [vp, setVp] = useState({ w: 1280, h: 800 })
    useLayoutEffect(() => {
        const f = () => setVp({ w: window.innerWidth, h: window.innerHeight })
        f()
        window.addEventListener("resize", f)
        return () => window.removeEventListener("resize", f)
    }, [])
    const p = PLATES[room]
    const s = Math.max(vp.w / p.w, vp.h / p.h)
    const fx = portrait ? p.focus[0] : p.w / 2
    const fy = portrait ? p.focus[1] : p.h / 2
    const x = Math.min(0, Math.max(vp.w - p.w * s, vp.w / 2 - fx * s))
    const y = Math.min(0, Math.max(vp.h - p.h * s, vp.h / 2 - fy * s))
    return { s, x, y, vp }
}

export default function School({
    base,
    quick,
    sound,
    tracks,
    cloudBg,
    onOutside,
    onHalo,
    onTrack,
}: {
    base: string
    quick: boolean
    sound: boolean
    tracks: Track[]
    cloudBg: string
    onOutside: () => void // back across the road to the courtyard
    onHalo: () => void
    onTrack?: (e: string, d?: Record<string, any>) => void
}) {
    const [room, setRoom] = useState<Room>("outside")
    // Big Mama's welcome as the courtyard turns to the school
    useEffect(() => {
        const t = setTimeout(() => mamaSay(base, "school-arrive", { sound }), quick ? 0 : 600)
        return () => (clearTimeout(t), mamaStop())
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    // the profile button shows the player's own avatar (guests keep the halo ring)
    const who = usePlayer()
    const me = playerAvatar(who)
    const avatarM = useAvatarManifest(base)
    const [zoom, setZoom] = useState<{ x: number; y: number; k: number } | null>(null) // camera push toward a spot
    const [fade, setFade] = useState(false)
    const [swing, setSwing] = useState<"closed" | "opening" | "open" | "closing">("closed")
    const [card, setCard] = useState<string | null>(null)
    const [player, setPlayer] = useState(false)
    const [walk, setWalk] = useState<"off" | "ready" | "playing">("off") // the walk-in video over the exterior plate
    const walkRef = useRef<HTMLVideoElement | null>(null)
    const walkDone = useRef(false)
    const [portrait, setPortrait] = useState(false)
    useLayoutEffect(() => {
        const f = () => setPortrait(window.innerWidth / window.innerHeight < 0.9)
        f()
        window.addEventListener("resize", f)
        return () => window.removeEventListener("resize", f)
    }, [])
    const lockRoom: Room = room === "open" ? "lockers" : room // the open locker shares the closed plate's framing
    const fit = usePlateFit(lockRoom, portrait)
    const plate = PLATES[room]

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

    // ---------------- moving between rooms
    const go = async (to: Room, spot?: Spot) => {
        if (spot && !quick) {
            const cx = (spot.box[0] + spot.box[2]) / 2, cy = (spot.box[1] + spot.box[3]) / 2
            setZoom({ x: cx, y: cy, k: to === "hallway" ? 2.4 : 2.1 })
            await new Promise((r) => setTimeout(r, 520))
        }
        setFade(true)
        await new Promise((r) => setTimeout(r, quick ? 60 : 260))
        setZoom(null)
        setCard(null)
        setPlayer(false)
        setSwing("closed")
        setRoom(to)
        await new Promise((r) => setTimeout(r, 40))
        setFade(false)
        onTrack?.("school_room", { room: to })
    }
    // tap the doors: play the walk-in in place; the hallway plate takes over on its last frame
    const walkIn = () => {
        const v = walkRef.current
        if (quick || !v) return go("hallway")
        walkDone.current = false
        new Image().src = `${base}${PLATES.hallway.src}`
        v.muted = !sound
        v.currentTime = 0
        setWalk("playing")
        const fail = () => {
            if (walkDone.current) return
            walkDone.current = true
            setWalk("off")
            go("hallway")
        }
        v.play().catch(() => {
            v.muted = true // autoplay with sound refused: try it silent
            v.play().catch(fail)
        })
        onTrack?.("school_walk_in")
    }
    const walkEnd = () => {
        if (walkDone.current) return
        walkDone.current = true
        walkRef.current?.pause()
        setCard(null)
        setRoom("hallway")
        // keep the video's last frame up until the hallway plate has painted underneath
        setTimeout(() => setWalk("off"), 120)
        onTrack?.("school_room", { room: "hallway" })
    }
    // a stalled video never strands the child on the steps
    useEffect(() => {
        if (walk !== "playing") return
        const t = setTimeout(() => {
            if (!walkDone.current) walkEnd()
        }, 9000)
        return () => clearTimeout(t)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [walk])
    const openLocker = async () => {
        setRoom("open")
        mamaSay(base, "school-locker", { sound })
        setSwing(quick ? "open" : "opening")
        if (!quick) {
            await new Promise((r) => setTimeout(r, 900))
            setSwing("open")
        }
    }
    const closeLocker = async () => {
        setCard(null)
        setPlayer(false)
        setSwing(quick ? "closed" : "closing")
        if (!quick) await new Promise((r) => setTimeout(r, 750))
        setSwing("closed")
        setRoom("lockers")
    }
    const back = () => {
        if (room === "open") return closeLocker()
        if (room === "lockers") return go("hallway")
        if (room === "hallway") return go("outside")
        onOutside()
    }
    const tap = (sp: Spot) => {
        if (sp.id === "doors") return walkIn()
        if (sp.id === "lockers") return go("lockers", sp)
        if (sp.id === "yellow") return openLocker()
        if (sp.id === "board") return onHalo()
        if (sp.id === "boombox" || sp.id === "music") return setPlayer(true), void mamaSay(base, "school-music", { sound })
        setCard(sp.id)
    }

    const walking = walk === "playing"
    const hint = walking ? null : room === "outside" ? "Tap the doors to go inside." : room === "hallway" ? "Find your locker!" : room === "lockers" ? "Tap your yellow locker." : null
    const showOpenLayers = room === "open"
    const stageStyle: React.CSSProperties = {
        width: plate.w,
        height: plate.h,
        transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.s})`,
        // portrait: the hallway looks right at the lockers, so the walk-in ends with a short pan over to them
        transition: portrait && room === "hallway" ? "transform .9s cubic-bezier(.45,0,.25,1)" : undefined,
    }
    const camStyle: React.CSSProperties = zoom
        ? { transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.k}) translate(${-zoom.x}px, ${-zoom.y}px)`, transition: "transform .55s cubic-bezier(.5,0,.8,.6)" }
        : { transform: "none", transition: "none" }

    return (
        <div className={`sc-root ${portrait ? "sc-portrait" : ""}`} style={{ ["--cloud" as any]: cloudBg, ["--soft" as any]: cssUrl(`${base}ui/simple-cloud-wide.webp`), ["--soft-tall" as any]: cssUrl(`${base}ui/simple-cloud-tall.webp`) }}>
            <style>{CSS}</style>
            <div className={`sc-fade ${fade ? "sc-fade-on" : ""}`} aria-hidden="true" />
            <div className="sc-stage" style={stageStyle}>
                <div className="sc-cam" style={camStyle}>
                    {showOpenLayers ? (
                        <>
                            <img className="sc-plate" src={`${base}${PLATES.open.src}`} alt={PLATES.open.alt} draggable={false} />
                            {/* until the swing ends, the closed shot hides the painted open door; the closed door swings on its hinge */}
                            <img className={`sc-cover sc-${swing}`} src={`${base}school/locker-swingcover.webp`} alt="" style={{ left: SWING_COVER.x, top: SWING_COVER.y }} />
                            <div className={`sc-door sc-${swing}`} style={{ left: DOOR.x, top: DOOR.y, width: DOOR.w, height: DOOR.h }}>
                                <img src={`${base}school/locker-door.webp`} alt="" />
                            </div>
                            {playing && (
                                <div className="sc-speakers" aria-hidden="true">
                                    <i style={{ left: 744, top: 293 }} />
                                    <i style={{ left: 858, top: 293 }} />
                                </div>
                            )}
                        </>
                    ) : (
                        <img className="sc-plate" src={`${base}${plate.src}`} alt={plate.alt} draggable={false} />
                    )}
                    {(room === "outside" || walk !== "off") && !quick && (
                        <video
                            ref={walkRef}
                            className={`sc-walk ${walk !== "off" ? "sc-walk-on" : ""}`}
                            src={`${base}${WALK_IN}`}
                            preload="auto"
                            playsInline
                            muted={!sound}
                            disablePictureInPicture
                            aria-hidden="true"
                            onEnded={walkEnd}
                        />
                    )}
                    {!zoom &&
                        !walking &&
                        (swing === "closed" || swing === "open") &&
                        SPOTS[room].map((sp, i) => (
                            <button
                                key={`${sp.id}-${i}`}
                                type="button"
                                className={`sc-spot ${sp.id === "yellow" || sp.id === "doors" || sp.id === "lockers" ? "sc-spot-pulse" : ""}`}
                                aria-label={sp.label}
                                title={sp.label}
                                style={{ left: sp.box[0], top: sp.box[1], width: sp.box[2] - sp.box[0], height: sp.box[3] - sp.box[1], ["--d" as any]: `${ringSize(sp.box)}px` }}
                                onClick={() => tap(sp)}
                            />
                        ))}
                </div>
            </div>

            {hint && !zoom && (
                <div className="sc-hint" key={room}>
                    {hint}
                </div>
            )}

            {!walking && (
                <div className="sc-hud">
                    <button type="button" className="sc-back" onClick={back}>
                        ‹ {room === "outside" ? "Back to the courtyard" : room === "open" ? "Close locker" : "Back"}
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
.sc-cam{position:absolute;inset:0;transform-origin:0 0}
.sc-plate{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.sc-walk{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:fill;opacity:0;pointer-events:none;background:transparent}
.sc-walk-on{opacity:1;pointer-events:auto;cursor:pointer}
.sc-fade{position:absolute;inset:0;z-index:5;background:#FAF5ED;opacity:0;pointer-events:none;transition:opacity .25s ease}
.sc-fade-on{opacity:1}

/* the hinged door: swings out toward the viewer around its right edge */
.sc-door{position:absolute;transform-origin:100% 50%;transform:perspective(900px) rotateY(0deg);backface-visibility:hidden}
.sc-door img{width:100%;height:100%;display:block}
.sc-door.sc-opening{animation:sc-swing .9s cubic-bezier(.35,0,.25,1) both}
.sc-door.sc-open{opacity:0;pointer-events:none}
.sc-door.sc-closing{animation:sc-swing .75s cubic-bezier(.4,0,.6,1) reverse both}
@keyframes sc-swing{0%{transform:perspective(900px) rotateY(0deg);opacity:1}80%{opacity:1}100%{transform:perspective(900px) rotateY(104deg);opacity:0}}
.sc-cover{position:absolute;pointer-events:none}
.sc-cover.sc-opening{animation:sc-uncover .9s linear both}
.sc-cover.sc-open{opacity:0}
.sc-cover.sc-closing{animation:sc-uncover .75s linear reverse both}
@keyframes sc-uncover{0%,70%{opacity:1}100%{opacity:0}}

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

@media (prefers-reduced-motion: reduce){.sc-door,.sc-cover{animation:none!important}.sc-speakers i,.sc-eq i{animation:none}.sc-spot-pulse::after{animation:none;opacity:1}.sc-cam{transition:none!important}}
`
