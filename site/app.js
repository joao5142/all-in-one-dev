// All in One Dev · página do projeto: troca de telas, revelações na rolagem e a faixa de nomes.
// Sem dependências e sem nada vindo de fora. Com "reduzir movimento", tudo fica parado e visível.
;(() => {
  'use strict'

  const TOOLS = [
    {
      label: 'Horas',
      hue: '92,200,168',
      caption: 'Horas: o mês de cada projeto e o relatório em PDF com a sua marca',
    },
    {
      label: 'Código',
      hue: '111,168,255',
      caption: 'Código: formata, valida e compara JSON, SQL, JS, HTML, XML, YAML e Markdown',
    },
    {
      label: 'Assistente',
      hue: '169,147,255',
      caption: 'Assistente: uma IA que organiza seus arquivos, só dentro da biblioteca',
    },
    {
      label: 'Diagramas',
      hue: '236,140,196',
      caption: 'Diagramas: o banco desenhado a partir do SQL ou DBML, e diagramas Mermaid',
    },
    {
      label: 'Notas',
      hue: '240,180,92',
      caption: 'Notas: Markdown, texto ou código, com pastas, tags e busca',
    },
  ]
  const EVERY_MS = 4500

  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const reduced = () => motion.matches

  // Cores das linhas da lista (vindas do atributo, sem estilo inline no HTML).
  for (const row of $$('[data-c]')) row.style.setProperty('--c', row.dataset.c)

  /* ---------- Janela do app ---------- */
  const shots = $$('.shot')
  const picks = $$('.pick')
  const bars = $$('.bar')
  const bandWords = $$('.band [data-t]')
  const sweep = $('.sweep')
  const label = $('#win-label')
  const caption = $('#caption')
  const root = document.documentElement
  let active = 0
  let timer = null
  let paused = false

  function restart(el, cls) {
    el.classList.remove(cls)
    void el.offsetWidth // reinicia a animação
    el.classList.add(cls)
  }

  function show(i, animate) {
    if (i === active && animate) return
    const prev = active
    active = i
    const tool = TOOLS[i]
    root.style.setProperty('--hue', tool.hue)
    shots.forEach((img, k) => {
      img.classList.remove('is-prev', 'wipe')
      img.classList.toggle('is-active', k === i)
      if (k === prev && prev !== i) img.classList.add('is-prev')
    })
    if (animate && !reduced()) {
      shots[i].classList.add('wipe')
      restart(sweep, 'run')
    }
    picks.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)))
    bars.forEach((b, k) => b.classList.toggle('on', k === i))
    bandWords.forEach((w) => w.classList.toggle('on', Number(w.dataset.t) === i))
    label.textContent = tool.label
    caption.textContent = tool.caption
    progress()
  }

  function progress() {
    picks.forEach((b, k) => {
      const bar = $('.prog', b)
      bar.classList.remove('run')
      if (k === active && timer) restart(bar, 'run')
    })
  }

  function play() {
    stop()
    if (paused || reduced()) return progress()
    timer = setInterval(() => show((active + 1) % TOOLS.length, true), EVERY_MS)
    progress()
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  picks.forEach((b) =>
    b.addEventListener('click', () => {
      paused = true
      stop()
      show(Number(b.dataset.i), true)
    }),
  )

  // Pausa enquanto a aba está escondida (não gasta bateria nem "pula" telas).
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : play()))

  /* ---------- Inclinação da janela com o mouse ---------- */
  const tiltArea = $('.hero-shot')
  const tilt = $('.tilt')
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)')
  tiltArea.addEventListener('mousemove', (e) => {
    if (reduced() || !fine.matches) return
    const r = tiltArea.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    tilt.style.transform = `perspective(1800px) rotateY(${(x * 5).toFixed(2)}deg) rotateX(${(-y * 4).toFixed(2)}deg)`
  })
  tiltArea.addEventListener('mouseleave', () => (tilt.style.transform = ''))

  /* ---------- Faixa de nomes que anda com a rolagem ---------- */
  const band = $('#band')
  let raf = 0
  function moveBand() {
    raf = 0
    if (reduced()) return void (band.style.transform = '')
    const r = band.getBoundingClientRect()
    const vh = window.innerHeight
    const p = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)))
    const span = Math.max(0, band.scrollWidth - band.parentElement.clientWidth + 96)
    band.style.transform = `translate3d(${(-p * span).toFixed(1)}px,0,0)`
  }
  const onScroll = () => {
    if (!raf) raf = requestAnimationFrame(moveBand)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll, { passive: true })

  /* ---------- Revelar ao rolar e contar até 14 ---------- */
  const count = $('#count')
  function countUp() {
    if (reduced()) return
    const t0 = performance.now()
    const step = (now) => {
      const p = Math.min(1, (now - t0) / 1100)
      count.textContent = String(Math.round(14 * (1 - Math.pow(1 - p, 3))))
      if (p < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  let io = null
  function reveal() {
    if (io) io.disconnect()
    const els = $$('[data-reveal]')
    if (reduced() || !('IntersectionObserver' in window))
      return els.forEach((el) => el.classList.remove('pre'))
    io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue
          en.target.classList.remove('pre')
          io.unobserve(en.target)
          if (en.target.contains(count)) countUp()
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    )
    // Só esconde o que ainda está fora da tela: sem script, tudo aparece normalmente.
    const vh = window.innerHeight
    const groups = new Map()
    for (const el of els) {
      if (el.getBoundingClientRect().top <= vh * 0.92) continue
      // Linhas do mesmo grupo entram em cascata.
      const parent = el.parentElement
      const n = groups.get(parent) ?? 0
      groups.set(parent, n + 1)
      el.style.transitionDelay = `${Math.min(n, 8) * 45}ms`
      el.classList.add('pre')
      io.observe(el)
    }
  }

  motion.addEventListener?.('change', () => {
    reveal()
    moveBand()
    play()
  })

  show(0, false)
  reveal()
  moveBand()
  play()
})()
