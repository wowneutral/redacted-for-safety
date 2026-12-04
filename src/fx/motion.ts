import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

export const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Wraps each word of an element in a span (keeping <u> and <em> children intact). */
function splitWords(root: HTMLElement) {
  // Split once; React may run effects twice in development.
  if (root.dataset.split) return [...root.querySelectorAll<HTMLElement>('.w')]
  root.dataset.split = '1'
  const out: HTMLElement[] = []
  const walk = (node: Node) => {
    ;[...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const parts = (n.textContent ?? '').split(/(\s+)/)
        const frag = document.createDocumentFragment()
        parts.forEach((p) => {
          if (!p) return
          if (/^\s+$/.test(p)) frag.appendChild(document.createTextNode(p))
          else {
            const s = document.createElement('span')
            s.className = 'w'
            s.textContent = p
            frag.appendChild(s)
            out.push(s)
          }
        })
        n.parentNode!.replaceChild(frag, n)
      } else if (n.nodeType === 1) walk(n)
    })
  }
  walk(root)
  return out
}

/** Words sharpen out of a blur as the block scrolls up the screen. */
export function blurIn(el: HTMLElement, opts: { scrub?: boolean; delay?: number } = {}) {
  const words = splitWords(el)
  if (reduced) return () => {}
  const from = { opacity: 0, filter: 'blur(12px)', yPercent: 30 }
  const to = { opacity: 1, filter: 'blur(0px)', yPercent: 0, ease: 'power2.out', stagger: 0.05 }
  const tw = opts.scrub
    ? gsap.fromTo(words, from, { ...to, scrollTrigger: { trigger: el, start: 'top 88%', end: 'bottom 55%', scrub: 0.8 } })
    : gsap.fromTo(words, from, { ...to, duration: 1.2, delay: opts.delay ?? 0, stagger: 0.07 })
  return () => { tw.scrollTrigger?.kill(); tw.revert() }
}

/** Underlines that draw themselves once the line has been read. */
export function drawLines(el: HTMLElement) {
  const us = el.querySelectorAll<HTMLElement>('u')
  if (reduced) { us.forEach((u) => u.classList.add('is-drawn')); return () => {} }
  const st = ScrollTrigger.create({ trigger: el, start: 'top 45%', once: true, onEnter: () => us.forEach((u, i) => setTimeout(() => u.classList.add('is-drawn'), i * 380)) })
  return () => st.kill()
}

/** Numbers count up, then the ink stamp lands and the block takes the hit. */
export function countAndStamp(block: HTMLElement) {
  const nums = [...block.querySelectorAll<HTMLElement>('[data-count]')]
  const stamp = block.querySelector<SVGElement>('.stamp')
  if (reduced) { nums.forEach((n) => (n.textContent = n.dataset.count!)); stamp?.classList.add('is-down'); return () => {} }
  nums.forEach((n) => (n.textContent = '0'))
  const st = ScrollTrigger.create({
    trigger: block,
    start: 'top 62%',
    once: true,
    onEnter: () => {
      const tl = gsap.timeline()
      nums.forEach((n, i) => {
        const o = { v: 0 }
        tl.to(o, { v: +n.dataset.count!, duration: 1.6, ease: 'power3.out', onUpdate: () => (n.textContent = String(Math.round(o.v))) }, i * 0.15)
      })
      if (stamp) {
        tl.fromTo(stamp, { scale: 2.4, rotate: -24, opacity: 0 }, { scale: 1, rotate: -11, opacity: 1, duration: 0.32, ease: 'power4.in' }, 1.25)
        tl.add(() => stamp.classList.add('is-down'))
        tl.fromTo(block, { x: 0, y: 0 }, { keyframes: [{ x: -7, y: 3 }, { x: 6, y: -2 }, { x: -4, y: 1 }, { x: 2, y: 0 }, { x: 0, y: 0 }], duration: 0.36, ease: 'none' })
      }
    },
  })
  return () => st.kill()
}

export { gsap, ScrollTrigger }

/** A soft left-to-right wipe that writes a block in as it scrolls up (or once, on a delay). */
export function wipe(el: HTMLElement, opts: { scrub?: boolean; delay?: number; duration?: number } = {}) {
  el.classList.add('wipe')
  if (reduced) { el.style.setProperty('--p', '1'); return () => {} }
  const o = { p: 0 }
  const set = () => el.style.setProperty('--p', String(o.p))
  set()
  const tw = opts.scrub
    ? gsap.to(o, { p: 1, ease: 'none', onUpdate: set, scrollTrigger: { trigger: el, start: 'top 85%', end: 'bottom 50%', scrub: 0.6 } })
    : gsap.to(o, { p: 1, duration: opts.duration ?? 1.6, ease: 'power2.inOut', delay: opts.delay ?? 0, onUpdate: set })
  return () => { tw.scrollTrigger?.kill(); tw.kill() }
}

/** Letters dissolve in out of order, each sharpening from a blur, as the block scrolls up
    (or once, after a delay). Words stay whole so lines never break mid-word. */
export function dissolve(el: HTMLElement, opts: { scrub?: boolean; delay?: number; duration?: number } = {}) {
  if (!el.dataset.split) {
    el.dataset.split = '1'
    const walk = (node: Node) => {
      ;[...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment()
          ;(n.textContent ?? '').split(/(\s+)/).forEach((w) => {
            if (!w) return
            if (/^\s+$/.test(w)) { frag.appendChild(document.createTextNode(w)); return }
            const word = document.createElement('span')
            word.className = 'dw'
            ;[...w].forEach((ch) => {
              const c = document.createElement('span')
              c.className = 'dc'
              c.textContent = ch
              c.style.setProperty('--r', (Math.random() * 0.62).toFixed(3))
              word.appendChild(c)
            })
            frag.appendChild(word)
          })
          n.parentNode!.replaceChild(frag, n)
        } else if (n.nodeType === 1) walk(n)
      })
    }
    walk(el)
  }
  el.classList.add('dissolve')
  if (reduced) { el.style.setProperty('--p', '1'); return () => {} }
  const o = { p: 0 }
  const set = () => el.style.setProperty('--p', o.p.toFixed(4))
  set()
  const tw = opts.scrub
    ? gsap.to(o, { p: 1, ease: 'none', onUpdate: set, scrollTrigger: { trigger: el, start: 'top 92%', end: 'top 40%', scrub: 0.5 } })
    : gsap.to(o, { p: 1, duration: opts.duration ?? 1.8, ease: 'power1.inOut', delay: opts.delay ?? 0, onUpdate: set })
  return () => { tw.scrollTrigger?.kill(); tw.kill() }
}

/** Each line slides up out of its own mask, line after line, once the block is in view. */
export function riseLines(el: HTMLElement) {
  if (!el.dataset.rise) {
    el.dataset.rise = '1'
    const walk = (node: Node) => {
      ;[...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment()
          ;(n.textContent ?? '').split(/(\s+)/).forEach((w) => {
            if (!w) return
            if (/^\s+$/.test(w)) { frag.appendChild(document.createTextNode(w)); return }
            const m = document.createElement('span'); m.className = 'mw'
            const i = document.createElement('span'); i.className = 'mi'; i.textContent = w
            m.appendChild(i); frag.appendChild(m)
          })
          n.parentNode!.replaceChild(frag, n)
        } else if (n.nodeType === 1) walk(n)
      })
    }
    walk(el)
  }
  const words = [...el.querySelectorAll<HTMLElement>('.mi')]
  const lineOf = () => {
    const tops: number[] = []
    words.forEach((w) => { const t = Math.round((w.parentElement as HTMLElement).offsetTop); if (!tops.includes(t)) tops.push(t) })
    tops.sort((a, b) => a - b)
    words.forEach((w) => w.style.setProperty('--line', String(tops.indexOf(Math.round((w.parentElement as HTMLElement).offsetTop)))))
  }
  lineOf()
  el.classList.add('rise')
  if (reduced) { el.classList.add('is-in'); return () => {} }
  const st = ScrollTrigger.create({ trigger: el, start: 'top 78%', once: true, onEnter: () => { lineOf(); el.classList.add('is-in') } })
  const ro = new ResizeObserver(lineOf)
  ro.observe(el)
  return () => { st.kill(); ro.disconnect() }
}

/** Adds .is-in to each element as it scrolls into view (CSS does the rest). */
export function enterEach(els: Element[]) {
  if (reduced) { els.forEach((e) => e.classList.add('is-in')); return () => {} }
  const io = new IntersectionObserver((list) => list.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target) } }), { rootMargin: '0px 0px -12% 0px' })
  els.forEach((e) => io.observe(e))
  return () => io.disconnect()
}

/* ---------------------------------------------------------------------------------------
   Sweep: each line of a block writes itself in from left to right behind a soft mask,
   line after line, the way the Immersive Garden headings arrive. Lines are rebuilt on
   resize. Inline wrappers like <u> or <em> survive the split.
   ------------------------------------------------------------------------------------- */
type Tok = { word: string; chain: HTMLElement[]; glue: boolean }

function tokens(root: HTMLElement) {
  const out: Tok[] = []
  let pendingSpace = false
  const walk = (node: Node, chain: HTMLElement[]) => {
    node.childNodes.forEach((n) => {
      if (n.nodeType === 3) {
        const txt = n.textContent ?? ''
        // a word that follows the previous one with no space (a comma after </u>) stays glued to it
        txt.split(/\s+/).forEach((w, k) => { if (w) out.push({ word: w, chain, glue: k === 0 && out.length > 0 && !/^\s/.test(txt) && !pendingSpace }) })
        pendingSpace = /\s$/.test(txt)
      }
      else if (n.nodeType === 1) walk(n, [...chain, n as HTMLElement])
    })
  }
  walk(root, [])
  return out
}

function layoutLines(root: HTMLElement, toks: Tok[]) {
  // pass 1: one span per word, so the browser tells us where the lines break
  root.textContent = ''
  const spans = toks.map((t, i) => {
    const s = document.createElement('span')
    s.textContent = t.word
    root.appendChild(s)
    if (i < toks.length - 1 && !toks[i + 1].glue) root.appendChild(document.createTextNode(' '))
    return s
  })
  const tops: number[] = []
  const lineOf = spans.map((s) => { const t = Math.round(s.offsetTop); let k = tops.findIndex((x) => Math.abs(x - t) < 4); if (k < 0) { tops.push(t); k = tops.length - 1 } return k })
  toks.forEach((t, i) => { if (t.glue && i > 0) lineOf[i] = lineOf[i - 1] })
  // pass 2: rebuild as one block per line, grouping neighbours that share a wrapper
  root.textContent = ''
  const lines: HTMLElement[] = []
  toks.forEach((t, i) => {
    const li = lineOf[i]
    if (!lines[li]) {
      const l = document.createElement('span'); l.className = 'sl'; l.style.setProperty('--li', String(li))
      lines[li] = l; root.appendChild(l)
    }
    const line = lines[li]
    let host: HTMLElement = line
    // reuse the last wrapper in this line if the chain matches
    for (const anc of t.chain) {
      const last = host.lastElementChild as HTMLElement | null
      if (last && (last as HTMLElement & { __src?: HTMLElement }).__src === anc) host = last
      else {
        const c = anc.cloneNode(false) as HTMLElement & { __src?: HTMLElement }
        c.__src = anc
        host.appendChild(c); host = c
      }
    }
    if (line.textContent && !t.glue) host.appendChild(document.createTextNode(' '))
    host.appendChild(document.createTextNode(t.word))
  })
}

export function sweep(el: HTMLElement, opts: { delay?: number } = {}) {
  const toks = tokens(el)
  const html = el.innerHTML
  el.classList.add('sweep')
  if (opts.delay) el.style.setProperty('--d', `${opts.delay}s`)
  const build = () => layoutLines(el, toks)
  build()
  let w = el.clientWidth
  const ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 2) { w = el.clientWidth; build() } })
  ro.observe(el)
  return () => { ro.disconnect(); el.innerHTML = html; el.classList.remove('sweep') }
}

/* ---------------------------------------------------------------------------------------
   Reveal: marks elements .is-in once their top passes 88% of the screen. Checked on every
   scroll frame rather than only by an observer, so a block you fling past still arrives
   (an IntersectionObserver can miss an element that crosses the screen between frames).
   ------------------------------------------------------------------------------------- */
const watched = new Set<Element>()
export function reveal(els: Element[]) {
  els.forEach((e) => (reduced ? e.setAttribute('data-in', '') : watched.add(e)))
  checkReveal()
  return () => els.forEach((e) => watched.delete(e))
}
export function checkReveal() {
  if (!watched.size) return
  const vh = window.innerHeight
  watched.forEach((e) => {
    const r = e.getBoundingClientRect()
    if (r.top < vh * 0.88) {
      e.setAttribute('data-in', ''); watched.delete(e)
      // once a sweep has finished, drop its masks: masked layers cost a repaint on every scroll
      if (e.classList.contains('sweep')) {
        const lines = e.querySelectorAll('.sl').length
        setTimeout(() => e.setAttribute('data-done', ''), 2400 + lines * 160 + (parseFloat(getComputedStyle(e).getPropertyValue('--d')) || 0) * 1000)
      }
    }
  })
}
