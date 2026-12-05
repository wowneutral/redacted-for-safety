import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Lenis from 'lenis'
import { ORG, CONTACT, SERVICES, RECORD, STORY, CREDITS, SITE_BY, SITE_BY_URL } from './content'
import { checkReveal, countAndStamp, drawLines, gsap, reduced, reveal, ScrollTrigger, sweep } from './fx/motion'
import { fxReady, renderFx, setMenu as fxMenu, splat, unsplat } from './fx/overlay'
import { Crest, Cursor, Faq, Logo, Menu, Player, Reel, SoundHint, SoundToggle, Team, Teach, useSound } from './ui'

const World = lazy(() => import('./scene/World'))

function hasWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

// If WebGL fails, the page carries on as flat plaster.
class Quiet extends Component<{ children: React.ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e: unknown) { console.warn('wall off:', e); this.props.onFail() }
  render() { return this.state.failed ? null : this.props.children }
}

function ContactLines() {
  const has = CONTACT.email || CONTACT.formUrl || CONTACT.social.length
  if (!has) return <p className="contact__p">Email and booking details<br />are coming soon.</p>
  return (
    <p className="contact__p">
      {CONTACT.email && <><a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a><br /></>}
      {CONTACT.formUrl && <><a href={CONTACT.formUrl} target="_blank" rel="noreferrer">Request coaching or a file</a><br /></>}
      {CONTACT.social.map((s) => <span key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a><br /></span>)}
    </p>
  )
}

export default function App() {
  const [gl, setGl] = useState(() => hasWebGL())
  const [ready, setReady] = useState(!gl)
  const [count, setCount] = useState(0)
  const [lifted, setLifted] = useState(false)
  const [inkOpen, setInkOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [player, setPlayer] = useState(false)
  const sound = useSound()
  const inkT = useRef(0)
  const ink = useRef(0)
  const grow = useRef(reduced ? 1 : 0)
  const lenisRef = useRef<Lenis | null>(null)
  const loadWord = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (reduced) { setCount(100); return }
    const o = { v: 0 }
    const tw = gsap.to(o, { v: 100, duration: 2.8, ease: 'power2.inOut', delay: 0.2, onUpdate: () => setCount(Math.round(o.v)) })
    return () => { tw.kill() }
  }, [])
  useEffect(() => {
    if (count < 100 || !ready) return
    const t = window.setTimeout(() => {
      setLifted(true)
      if (!reduced) gsap.to(grow, { current: 1, duration: 3.6, ease: 'power2.inOut', delay: 0.4 })
      requestAnimationFrame(() => { ScrollTrigger.refresh(); checkReveal() })
    }, reduced ? 0 : 450)
    return () => clearTimeout(t)
  }, [count, ready])
  useEffect(() => { document.documentElement.classList.toggle('no-gl', !gl) }, [gl])
  useEffect(() => {
    document.documentElement.classList.toggle('is-lifted', lifted)
    // warm up the menu backdrop while nobody is looking, so opening the menu costs nothing
    if (lifted) { const w = window as unknown as { requestIdleCallback?: (f: () => void) => void }; (w.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1200)))(() => fxReady()) }
  }, [lifted])

  // first click anywhere (outside the sound button) turns the sound on, as on a gallery site
  useEffect(() => {
    if (sound.asked) return
    const first = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.sound')) sound.enable() }
    window.addEventListener('pointerdown', first, { once: true })
    return () => window.removeEventListener('pointerdown', first)
  }, [sound.asked])

  // lock scrolling while the menu or the player is open
  useEffect(() => {
    const l = lenisRef.current
    if (menu || player) l?.stop(); else l?.start()
    document.documentElement.classList.toggle('is-locked', menu || player)
    document.documentElement.classList.toggle('is-menu', menu)
  }, [menu, player])
  // the wall underneath stops drawing while the menu covers it, so the menu gets the whole GPU
  const menuT = useRef(0)
  const pauseWall = (on: boolean) => { import('./scene/World').then((w) => w.wall.pause(on)) }
  const toggleMenu = useCallback((open: boolean) => {
    setMenu(open); fxMenu(open)
    clearTimeout(menuT.current)
    if (open) menuT.current = window.setTimeout(() => pauseWall(true), 1350)
    else pauseWall(false)
  }, [])

  useEffect(() => {
    const offs: (() => void)[] = []
    // the loader's wordmark writes itself in first
    if (loadWord.current) offs.push(sweep(loadWord.current))
    requestAnimationFrame(() => loadWord.current?.setAttribute('data-in', ''))
    document.querySelectorAll<HTMLElement>('[data-sweep]').forEach((el) => offs.push(sweep(el, { delay: Number(el.dataset.sweep) || 0 })))
    const why = document.querySelector<HTMLElement>('.why__body')
    if (why) offs.push(drawLines(why))
    const rec = document.querySelector<HTMLElement>('.record__grid')
    if (rec) offs.push(countAndStamp(rec))
    offs.push(reveal([...document.querySelectorAll('[data-sweep], .plist__item, .qa__item, .stat, .teach__item, .team__wrap, .contact__in, .rule')]))

    const end = document.querySelector<HTMLElement>('.end')
    const onScroll = () => {
      if (end) {
        const b = end.getBoundingClientRect()
        const p = Math.max(0, (window.innerHeight - b.top) / window.innerHeight)
        ink.current = 1100 * Math.pow(Math.min(p, 1), 1.7) + Math.max(0, p - 1) * 3000
        document.documentElement.classList.toggle('is-inked', p > 0.7)
      }
      document.documentElement.classList.toggle('is-past', window.scrollY > 90)
      checkReveal()
    }
    let lenis: Lenis | null = null
    let tick: ((t: number) => void) | null = null
    const capture = location.search.includes('capture')
    if (capture) {
      // A recorder steps everything (GSAP, CSS transitions, the wall) on a virtual clock.
      // take GSAP off the real clock entirely (sleep() alone wakes again when a tween is added)
      gsap.ticker.remove(gsap.updateRoot)
      let t = 0
      ;(window as unknown as { __frame?: (ms: number) => Promise<void> }).__frame = async (ms: number) => {
        t += ms / 1000
        gsap.updateRoot(t)
        document.getAnimations().forEach((a) => { a.pause(); a.currentTime = ((a.currentTime as number) ?? 0) + ms })
        ScrollTrigger.update()
        onScroll()
        await Promise.all([...document.querySelectorAll('video')].map((v) => {
          if (v.dataset.want !== '1' || !v.duration) return null
          v.pause()
          return new Promise<void>((res) => { v.addEventListener('seeked', () => res(), { once: true }); v.currentTime = (v.currentTime + ms / 1000) % v.duration; setTimeout(res, 400) })
        }))
        const w = await import('./scene/World')
        w.stepWorld(t)
        renderFx(t, ms / 1000)
      }
    } else if (!reduced) {
      lenis = new Lenis({ lerp: 0.075, wheelMultiplier: 0.9 })
      lenis.on('scroll', () => { ScrollTrigger.update(); onScroll() })
      tick = (t: number) => lenis!.raf(t * 1000)
      gsap.ticker.add(tick)
      gsap.ticker.lagSmoothing(0)
    }
    lenisRef.current = lenis
    ;(window as unknown as { __lenis?: Lenis | null }).__lenis = lenis
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a[href^="#"]') as HTMLAnchorElement | null
      if (!a || a.closest('.menu')) return
      const t = document.querySelector(a.getAttribute('href')!)
      if (!t) return
      e.preventDefault()
      if (lenis) lenis.scrollTo(t as HTMLElement, { duration: 2 })
      else (t as HTMLElement).scrollIntoView()
    }
    document.addEventListener('click', onClick)
    return () => {
      offs.forEach((f) => f())
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('click', onClick)
      if (tick) gsap.ticker.remove(tick)
      lenis?.destroy()
    }
  }, [])

  const showInk = () => { clearTimeout(inkT.current); setInkOpen(true) }
  const hideInk = () => { clearTimeout(inkT.current); inkT.current = window.setTimeout(() => setInkOpen(false), 1300) }
  // pick a menu line: ink is thrown from the click, the page moves underneath, the ink drains away
  const go = useCallback(async (href: string, x: number, y: number) => {
    const t = document.querySelector(href) as HTMLElement | null
    if (reduced) { setMenu(false); fxMenu(false); t?.scrollIntoView(); return }
    await splat(x, y)
    clearTimeout(menuT.current); pauseWall(false)
    setMenu(false); fxMenu(false)
    const l = lenisRef.current
    if (t) { if (l) { l.start(); l.scrollTo(t, { immediate: true, force: true }) } else t.scrollIntoView() }
    checkReveal()
    await new Promise((r) => setTimeout(r, 380))
    await unsplat()
  }, [])
  const openPlayer = () => { setPlayer(true); sound.duck(true) }
  const closePlayer = useCallback(() => { setPlayer(false); sound.duck(false) }, [sound])

  return (
    <>
      <svg className="defs" aria-hidden="true" focusable="false">
        <filter id="ink-edge" x="-10%" y="-40%" width="120%" height="180%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.11" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="stamp-edge">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="2" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>

      {gl && (
        <Quiet onFail={() => { setGl(false); setReady(true) }}>
          <Suspense fallback={null}>
            <World ink={ink} grow={grow} onReady={() => setReady(true)} />
          </Suspense>
        </Quiet>
      )}

      {/* the opening: the crest, then the name written in from left to right */}
      <div className={`loader ${lifted ? 'is-gone' : ''}`} aria-hidden="true">
        <div className="loader__mark">
          <Crest />
          <p className="loader__word" ref={loadWord}>Redacted for Safety</p>
        </div>
        <p className="loader__count">{String(count).padStart(3, '0')}</p>
      </div>

      <a className="skip" href="#why">Skip to the content</a>
      <header className="top">
        <div className="top__brand">
          <Logo />
          <p className="top__desc">Coaching and file cutting<br />from small schools, for small schools</p>
        </div>
        <button type="button" className={`top__menu ${menu ? 'is-open' : ''}`} onClick={() => toggleMenu(!menu)} aria-expanded={menu}>
          <span className="top__menu-a">Menu</span><span className="top__menu-b">Close</span>
        </button>
      </header>
      <a className={`corner corner--bl ${lifted ? 'is-on' : ''}`} href="#prices">See prices <span aria-hidden="true">&#8600;</span></a>
      <div className={`corner corner--br ${lifted ? 'is-on' : ''}`}><SoundToggle on={sound.on} onToggle={sound.toggle} /></div>
      <SoundHint show={lifted && !sound.asked} />
      <Cursor />
      <Menu open={menu} onClose={() => toggleMenu(false)} go={go} />
      <Player open={player} onClose={closePlayer} />

      <main id="top">
        {/* Each box below says where a relief sits in the wall and how much of it shows before the pointer finds it. */}
        <section className="hero">
          <div className="z z--hero-cast" data-cast="hummingbird" data-show="0.9" aria-hidden="true" />
          <div className="z z--hero-cast2" data-cast="rose" data-show="0" aria-hidden="true" />
          <div className="hero__row">
            <p className="hero__kicker">{lifted && <span className="fade-in">By small schools,<br />for small schools</span>}</p>
            <h1 className="hero__name">
              <span className={`hero__word ${lifted ? 'is-on' : ''}`}>Redacted</span>{' '}
              <span className={`ink ${lifted ? 'is-armed' : ''} ${inkOpen ? 'is-open' : ''}`} onPointerEnter={showInk} onPointerLeave={hideInk} onFocus={showInk} onBlur={hideInk} tabIndex={0} onClick={() => (inkOpen ? hideInk() : showInk())}>
                <span className="ink__text">for Safety</span>
                <span className="ink__bar" aria-hidden="true" />
              </span>
            </h1>
            <p className="hero__side" aria-hidden="true">{lifted && <span className="fade-in">Scroll down</span>}</p>
          </div>
        </section>

        <section className="lede">
          <div className="z" style={{ left: '56%', top: '-2%', width: '40%', height: '100%' }} data-cast="parrots" data-show="0.7" aria-hidden="true" />
          <p className="lede__text" data-sweep>
            {ORG.line} High quality work at a lower cost, from people who know what debating without a big program feels like.
          </p>
        </section>

        <div id="reel"><Reel onOpen={openPlayer} /></div>

        <section className="why" id="why" aria-labelledby="why-h">
          <div className="z" style={{ left: '1%', top: '2%', width: '27%', height: '92%' }} data-cast="squirrels" data-show="0" aria-hidden="true" />
          <div className="z" style={{ right: '1%', top: '4%', width: '24%', height: '92%' }} data-cast="iris" data-show="0" data-flip="1" aria-hidden="true" />
          <h2 className="label label--serif" id="why-h" data-sweep>Why we started</h2>
          <p className="why__body" data-sweep="0.15">
            Big schools have older coaches with years in the activity. <u>We came from small schools without them</u>, so we couldn’t approach debate the way they could. <u>We banded together instead.</u> RFS has been a group effort from the start, and <u>all of us have come out of it better debaters.</u>
          </p>
        </section>

        <section className="focus" id="focus" aria-labelledby="focus-h">
          <div className="z" style={{ left: '34%', top: '6%', width: '32%', height: '88%' }} data-cast="bluejay" data-show="0" aria-hidden="true" />
          <h2 className="label label--serif" id="focus-h" data-sweep>What we teach</h2>
          <Teach />
        </section>

        <section className="record" id="record" aria-labelledby="record-h">
          <div className="z" style={{ left: '4%', top: '-6%', width: '26%', height: '108%' }} data-cast="lily" data-show="0.6" aria-hidden="true" />
          <h2 className="label label--serif" id="record-h" data-sweep>This season</h2>
          <div className="record__grid">
            {RECORD.stats.map((s) => (
              <div className="stat" key={s.label}>
                <p className="stat__n"><span className="stat__num" data-count={s.n}>{s.n}</span></p>
                <p className="stat__label">{s.label}</p>
                <p className="stat__note">{s.note}</p>
              </div>
            ))}
            <svg className="stamp" viewBox="0 0 200 200" aria-hidden="true">
              <defs>
                <path id="stamp-ring" d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0" />
              </defs>
              <circle cx="100" cy="100" r="96" fill="none" stroke="currentColor" strokeWidth="5" />
              <circle cx="100" cy="100" r="56" fill="none" stroke="currentColor" strokeWidth="2" />
              <text className="stamp__ring"><textPath href="#stamp-ring">BY SMALL SCHOOLS &#183; FOR SMALL SCHOOLS &#183;</textPath></text>
              <text x="100" y="114" textAnchor="middle" className="stamp__mid">RFS</text>
            </svg>
          </div>
          <p className="record__growing" data-sweep>{RECORD.growing}</p>
        </section>

        <section className="team" id="team" aria-labelledby="team-h">
          <div className="z" style={{ left: '-3%', top: '-12%', width: '26%', height: '34%' }} data-cast="rose" data-show="0" data-flip="1" aria-hidden="true" />
          <h2 className="label label--serif" id="team-h" data-sweep>The team</h2>
          <p className="team__intro" data-sweep="0.1">Every coach debates for a small school. Pick a name.</p>
          <Team />
        </section>

        <section className="prices" id="prices" aria-labelledby="prices-h">
          <div className="z" style={{ left: '62%', top: '0%', width: '32%', height: '100%' }} data-cast="iris" data-show="0.65" aria-hidden="true" />
          <div className="prices__copy">
            <h2 className="label label--serif" id="prices-h" data-sweep>Prices</h2>
            <dl className="plist">
              <div className="plist__item">
                <dt>Coaching<span>{SERVICES[0].text}</span></dt>
                <dd>$35<small>an hour</small></dd>
              </div>
              <div className="plist__item">
                <dt>File cutting, case and extensions<span>Your case, cut, plus the evidence to extend it.</span></dt>
                <dd>$75</dd>
              </div>
              <div className="plist__item">
                <dt>File cutting, full file<span>The complete file, cut and ready to read in round.</span></dt>
                <dd>$125</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="mission" aria-labelledby="mission-h">
          <div className="z" style={{ left: '8%', top: '-10%', width: '84%', height: '120%' }} data-cast="parrots" data-show="0" data-flip="1" aria-hidden="true" />
          <h2 className="label label--serif" id="mission-h" data-sweep>Mission</h2>
          <p className="mission__line" data-sweep="0.1">{STORY.mission}</p>
          <span className="rule" aria-hidden="true" />
        </section>

        <section className="end">
          <div className="end__drop" data-ink aria-hidden="true" />
          <div className="z" style={{ left: '7%', bottom: '17%', width: '30%', height: '40%' }} data-cast="lily" data-show="0.9" aria-hidden="true" />
          <div className="faq" id="questions" aria-labelledby="faq-h">
            <h2 className="label label--serif" id="faq-h" data-sweep>Questions</h2>
            <Faq />
          </div>
          <div className="contact" id="contact" aria-labelledby="contact-h">
            <div className="contact__in">
              <div className="contact__emblem"><Crest /></div>
              <div className="contact__copy">
                <h2 className="contact__h" id="contact-h">Contact us</h2>
                <p className="contact__p">Every student starts<br />with a conversation.</p>
                <ContactLines />
              </div>
            </div>
          </div>
          <footer className="foot">
            <p>&copy; 2026 {ORG.name}. Run by students from small schools.</p>
            <p>Site by <a className="foot__by" href={SITE_BY_URL} target="_blank" rel="noreferrer">{SITE_BY}</a></p>
            <p className="foot__credits">{CREDITS}</p>
          </footer>
        </section>
      </main>
    </>
  )
}
