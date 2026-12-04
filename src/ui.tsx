import { useEffect, useRef, useState } from 'react'
import { gsap, reduced } from './fx/motion'
import { FAQ, FOCUS, TEAM } from './content'

const BASE = import.meta.env.BASE_URL
export const media = (p: string) => `${BASE}media/${p}`

/* ---------------- cursor: a small dot that becomes a ring with a word over the reel ---------------- */
export function Cursor() {
  const dot = useRef<HTMLDivElement>(null)
  const [label, setLabel] = useState('')
  useEffect(() => {
    if (matchMedia('(pointer: coarse)').matches) return
    const p = { x: -50, y: -50, sx: -50, sy: -50 }
    const mv = (e: PointerEvent) => {
      p.x = e.clientX; p.y = e.clientY
      const t = (e.target as HTMLElement).closest?.('[data-cursor]') as HTMLElement | null
      setLabel(t?.dataset.cursor ?? '')
    }
    let raf = 0
    const tick = () => {
      p.sx += (p.x - p.sx) * 0.22; p.sy += (p.y - p.sy) * 0.22
      if (dot.current) dot.current.style.transform = `translate3d(${p.sx}px, ${p.sy}px, 0)`
      raf = requestAnimationFrame(tick)
    }
    tick()
    window.addEventListener('pointermove', mv)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', mv) }
  }, [])
  return (
    <div className={`cursor ${label ? 'is-big' : ''}`} ref={dot} aria-hidden="true">
      <span className="cursor__ring" />
      <span className="cursor__label">{label}</span>
    </div>
  )
}

/* ---------------- sound: one deep ambient loop, off until the visitor asks ---------------- */
export function useSound() {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [on, setOn] = useState(false)
  const [asked, setAsked] = useState(false)
  useEffect(() => {
    const a = new Audio(media('rfs-ambient.mp3'))
    a.loop = true
    a.volume = 0
    a.preload = 'auto'
    audio.current = a
    return () => { a.pause() }
  }, [])
  const fade = (to: number, then?: () => void) => {
    const a = audio.current
    if (!a) return
    gsap.to(a, { volume: to, duration: 1.4, ease: 'power1.inOut', onComplete: then })
  }
  const enable = () => { const a = audio.current; if (!a) return; setAsked(true); setOn(true); a.play().catch(() => setOn(false)); fade(0.55) }
  const disable = () => { setAsked(true); setOn(false); fade(0, () => audio.current?.pause()) }
  const duck = (down: boolean) => { if (!on) return; if (down) fade(0, () => audio.current?.pause()); else { audio.current?.play().catch(() => {}); fade(0.55) } }
  return { on, asked, enable, disable, toggle: () => (on ? disable() : enable()), duck }
}

export function SoundToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`sound ${on ? 'is-on' : ''}`} onClick={onToggle} aria-pressed={on} aria-label={on ? 'Turn sound off' : 'Turn sound on'} data-cursor="">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" className="sound__track" />
        <circle cx="12" cy="12" r="10" className="sound__arc" />
      </svg>
    </button>
  )
}

/** "Click to enable sound": a quiet line that follows the pointer until the first click. */
export function SoundHint({ show }: { show: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!show || matchMedia('(pointer: coarse)').matches) return
    const mv = (e: PointerEvent) => { if (ref.current) ref.current.style.transform = `translate3d(${e.clientX + 18}px, ${e.clientY - 26}px, 0)` }
    window.addEventListener('pointermove', mv)
    return () => window.removeEventListener('pointermove', mv)
  }, [show])
  return <div className={`hint ${show ? 'is-on' : ''}`} ref={ref} aria-hidden="true">Click to enable sound</div>
}

/* ---------------- the reel: a card on the wall that grows as you scroll, and a full-screen player ---------------- */
export function Reel({ onOpen }: { onOpen: () => void }) {
  const sec = useRef<HTMLElement>(null)
  const vid = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = sec.current
    if (!el) return
    if (reduced) { el.style.setProperty('--p', '1'); return }
    const o = { p: 0 }
    const tw = gsap.to(o, { p: 1, ease: 'none', onUpdate: () => el.style.setProperty('--p', o.p.toFixed(4)), scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom bottom', scrub: 0.6 } })
    const io = new IntersectionObserver(([e]) => { const v = vid.current; if (!v) return; v.dataset.want = e.isIntersecting ? '1' : '0'; if (e.isIntersecting) v.play().catch(() => {}); else v.pause() }, { threshold: 0.05 })
    io.observe(el)
    return () => { tw.scrollTrigger?.kill(); tw.kill(); io.disconnect() }
  }, [])
  return (
    <section className="reel" ref={sec} aria-label="Showreel">
      <div className="reel__stick">
        <button type="button" className="reel__card" onClick={onOpen} data-cursor="Play" aria-label="Play the showreel">
          <video ref={vid} className="reel__video" src={media('reel.mp4')} poster={media('reel-poster.jpg')} muted loop playsInline preload="metadata" />
          <span className="reel__label"><span aria-hidden="true">&#9656;</span> Showreel</span>
        </button>
      </div>
    </section>
  )
}

export function Player({ open, onClose }: { open: boolean; onClose: () => void }) {
  const vid = useRef<HTMLVideoElement>(null)
  const [p, setP] = useState(0)
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    const v = vid.current
    if (!v) return
    v.dataset.want = open ? '1' : '0'
    if (open) { v.currentTime = 0; v.muted = false; v.play().catch(() => { v.muted = true; v.play().catch(() => {}) }) } else v.pause()
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); else wake() }
    // the timeline and Close step back when the pointer rests, and return when it moves
    let t = 0
    const wake = () => { setIdle(false); clearTimeout(t); t = window.setTimeout(() => setIdle(true), 1800) }
    if (open) { window.addEventListener('keydown', key); window.addEventListener('pointermove', wake); wake() }
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('pointermove', wake); clearTimeout(t) }
  }, [open, onClose])
  useEffect(() => {
    const v = vid.current
    if (!v) return
    const up = () => setP(v.duration ? v.currentTime / v.duration : 0)
    v.addEventListener('timeupdate', up)
    return () => v.removeEventListener('timeupdate', up)
  }, [])
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const v = vid.current, r = e.currentTarget.getBoundingClientRect()
    if (v && v.duration) v.currentTime = ((e.clientX - r.left) / r.width) * v.duration
  }
  return (
    <div className={`player ${open ? 'is-open' : ''} ${idle ? 'is-idle' : ''}`} role="dialog" aria-modal="true" aria-label="Showreel" aria-hidden={!open}>
      <video ref={vid} className="player__video" src={media('reel.mp4')} playsInline preload="none" onEnded={onClose} onClick={() => { const v = vid.current; if (v) (v.paused ? v.play() : v.pause()) }} data-cursor="Pause" />
      <div className="player__bar">
        <div className="player__line" onClick={seek} role="slider" aria-label="Seek" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} tabIndex={open ? 0 : -1}>
          <span style={{ transform: `scaleX(${p})` }} />
        </div>
        <button type="button" className="player__close" onClick={onClose} tabIndex={open ? 0 : -1}>Close</button>
      </div>
    </div>
  )
}

/* ---------------- the crest: a thin shield with RFS, and a redaction bar under it ---------------- */
export function Crest({ className = '' }: { className?: string }) {
  return (
    <svg className={`crest ${className}`} viewBox="0 0 60 76" aria-hidden="true">
      <path d="M4 3.5 H56 V40 C56 57 43 67.5 30 72.5 C17 67.5 4 57 4 40 Z" fill="none" stroke="currentColor" strokeWidth="1.1" />
      <path d="M8 7.5 H52 V40 C52 54.5 41 63.6 30 68 C19 63.6 8 54.5 8 40 Z" fill="none" stroke="currentColor" strokeWidth="0.5" />
      <text x="30.4" y="41" textAnchor="middle" className="crest__rs">RFS</text>
      <rect x="15" y="46.5" width="30" height="3.4" fill="currentColor" />
      <path d="M21 55.5 H39" stroke="currentColor" strokeWidth="0.5" />
    </svg>
  )
}

export function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <a href="#top" className="logo" aria-label="Redacted for Safety, back to top" onClick={onClick}>
      <Crest />
      <span className="logo__word">Redacted<br />for Safety</span>
    </a>
  )
}

/* ---------------- menu: a dark wreath opens from the corner; pick a line and ink takes the screen ---------------- */
export const MENU: { label: string; href: string }[] = [
  { label: 'Why we started', href: '#why' },
  { label: 'The reel', href: '#reel' },
  { label: 'What we teach', href: '#focus' },
  { label: 'The team', href: '#team' },
  { label: 'Prices', href: '#prices' },
  { label: 'Questions', href: '#questions' },
  { label: 'Contact', href: '#contact' },
]

export function Menu({ open, onClose, go }: { open: boolean; onClose: () => void; go: (href: string, x: number, y: number) => void }) {
  const [hover, setHover] = useState(-1)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    if (open) { window.addEventListener('keydown', key); setLeaving(false) }
    return () => window.removeEventListener('keydown', key)
  }, [open, onClose])
  return (
    <div className={`menu ${open ? 'is-open' : ''} ${leaving ? 'is-leaving' : ''}`} aria-hidden={!open}>
      <nav className="menu__panel" aria-label="Menu">
        <ul className="menu__list" onPointerLeave={() => setHover(-1)}>
          {MENU.map((m, i) => (
            <li key={m.label} style={{ ['--i' as string]: i }} className={hover === i ? 'is-hover' : hover >= 0 ? 'is-dim' : ''}>
              <a href={m.href} tabIndex={open ? 0 : -1} onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)}
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setLeaving(true); const r = e.currentTarget.getBoundingClientRect(); go(m.href, e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2) }}>
                <span className="menu__n">{String(i + 1).padStart(2, '0')}</span>{m.label}
              </a>
            </li>
          ))}
        </ul>
        <p className="menu__hint">Scroll to turn the wall</p>
      </nav>
    </div>
  )
}

/* ---------------- what we teach: lines with plates that fly out when you scroll fast ---------------- */
export function Teach() {
  const ref = useRef<HTMLUListElement>(null)
  const [hover, setHover] = useState(-1)
  useEffect(() => {
    const ul = ref.current
    if (!ul || reduced) return
    const imgs = [...ul.querySelectorAll<HTMLElement>('.teach__img')]
    let lastY = window.scrollY, v = 0, raf = 0, still = 0
    imgs.forEach((im, i) => im.style.setProperty('--s', String(i % 2 ? 1 : -1)))
    // runs only while the list is on screen, and stops writing styles once the page is still
    const tick = () => {
      const y = window.scrollY
      v += ((y - lastY) - v) * 0.18
      lastY = y
      if (Math.abs(v) < 0.05) { if (still++ > 2) { raf = requestAnimationFrame(tick); return } } else still = 0
      const k = Math.min(1, Math.abs(v) / 28)
      imgs.forEach((im, i) => {
        im.style.setProperty('--k', k.toFixed(3))
        im.style.setProperty('--v', (Math.max(-60, Math.min(60, v)) * (0.8 + (i % 3) * 0.35)).toFixed(1))
      })
      raf = requestAnimationFrame(tick)
    }
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf); raf = 0
      if (e.isIntersecting) { lastY = window.scrollY; raf = requestAnimationFrame(tick) }
    })
    io.observe(ul)
    return () => { cancelAnimationFrame(raf); io.disconnect() }
  }, [])
  return (
    <ul className="teach" ref={ref} onPointerLeave={() => setHover(-1)}>
      {FOCUS.items.map((f, i) => (
        <li key={f.t} className={`teach__item ${hover === i ? 'is-hover' : hover >= 0 ? 'is-dim' : ''}`} onPointerEnter={() => setHover(i)}>
          <span className="teach__t">{f.t}</span>
          <span className="teach__d">{f.d}</span>
          <img className={`teach__img ${i % 2 ? 'is-r' : 'is-l'}`} src={media(`plates/${f.img}.jpg`)} alt="" loading="lazy" />
        </li>
      ))}
    </ul>
  )
}

/* ---------------- the team: names on the left, the portrait and bio on the right ---------------- */
export function Team() {
  const [cur, setCur] = useState(0)
  const [shown, setShown] = useState(0)
  const [swap, setSwap] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cur === shown) return
    if (reduced) { setShown(cur); return }
    setSwap(true)
    const t = window.setTimeout(() => { setShown(cur); setSwap(false) }, 420)
    return () => clearTimeout(t)
  }, [cur, shown])
  // the portrait leans a touch toward the pointer
  useEffect(() => {
    const el = frame.current
    if (!el || reduced || matchMedia('(pointer: coarse)').matches) return
    const mv = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      const x = (e.clientX - (r.left + r.width / 2)) / window.innerWidth, y = (e.clientY - (r.top + r.height / 2)) / window.innerHeight
      el.style.setProperty('--rx', (-y * 2.5).toFixed(2) + 'deg'); el.style.setProperty('--ry', (x * 3.5).toFixed(2) + 'deg')
    }
    window.addEventListener('pointermove', mv)
    return () => window.removeEventListener('pointermove', mv)
  }, [])
  const m = TEAM[shown]
  return (
    <div className="team__wrap">
      <ol className="team__list" onPointerLeave={() => setCur((c) => c)}>
        {TEAM.map((t, i) => (
          <li key={t.name} className={i === cur ? 'is-on' : ''}>
            <button type="button" onPointerEnter={() => setCur(i)} onFocus={() => setCur(i)} onClick={() => setCur(i)} aria-pressed={i === cur}>
              <span className="team__name">{t.name}</span>
              <span className="team__role">{t.role}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="team__card" aria-live="polite">
        <div className={`team__frame ${swap ? 'is-swap' : ''}`} ref={frame}>
          {m.photo ? (
            <img key={m.name} className="team__photo" src={media(`team/${m.photo}.jpg`)} alt={`Portrait of ${m.name}`} />
          ) : (
            <div key={m.name} className="team__medal" role="img" aria-label={`${m.name}, portrait coming soon`}><Crest /></div>
          )}
        </div>
        <div className={`team__bio ${swap ? 'is-swap' : ''}`}>
          <p className="team__bio-name">{m.name}<span>{m.role}</span></p>
          <p className="team__bio-text">{m.bio}</p>
        </div>
      </div>
    </div>
  )
}

/* ---------------- questions: whole rows open, and the answer slides out smoothly ---------------- */
export function Faq() {
  const [open, setOpen] = useState<number>(-1)
  return (
    <div className="qa">
      {FAQ.map((f, i) => (
        <div key={f.q} className={`qa__item ${open === i ? 'is-open' : ''}`}>
          <h3 className="qa__h">
            <button type="button" aria-expanded={open === i} aria-controls={`qa-${i}`} id={`qa-b-${i}`} onClick={() => setOpen(open === i ? -1 : i)}>
              <span>{f.q}</span><span className="qa__icon" aria-hidden="true" />
            </button>
          </h3>
          <div className="qa__a" id={`qa-${i}`} role="region" aria-labelledby={`qa-b-${i}`}>
            <div><p>{f.a}</p></div>
          </div>
        </div>
      ))}
    </div>
  )
}
