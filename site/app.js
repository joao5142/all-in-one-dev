// All in One Dev · página do projeto.
// Troca de telas, cursor próprio, prévias, efeitos de rolagem e de entrada.
// Sem dependências e sem nada vindo de fora. Com "reduzir movimento", tudo fica parado e visível.
;(() => {
  'use strict'

  const TOOLS = [
    {
      label: 'Horas',
      icon: 'calendar-clock',
      hue: '92,200,168',
      bar: 0,
      caption: 'Horas: o mês de cada projeto e o relatório em PDF com a sua marca',
    },
    {
      label: 'Código',
      icon: 'braces',
      hue: '111,168,255',
      bar: 1,
      caption: 'Código: formata, valida e compara JSON, SQL, JS, HTML, XML, YAML e Markdown',
    },
    {
      label: 'Assistente',
      icon: 'sparkles',
      hue: '169,147,255',
      bar: 2,
      caption: 'Assistente: uma IA que organiza seus arquivos, só dentro da biblioteca',
    },
    {
      label: 'Diagramas',
      icon: 'workflow',
      hue: '236,140,196',
      bar: 3,
      caption: 'Diagramas: o banco desenhado a partir do SQL ou DBML, e diagramas Mermaid',
    },
    {
      label: 'Notas',
      icon: 'notebook-pen',
      hue: '240,180,92',
      bar: 4,
      caption: 'Notas: Markdown, texto ou código, com pastas, tags e busca',
    },
    {
      label: 'SQL',
      icon: 'database',
      hue: '124,196,240',
      bar: 1,
      caption: 'SQL: MySQL, PostgreSQL e SQLite, abertos em só leitura até você destravar',
    },
  ]
  const ROTATION = [0, 1, 2, 3, 4] // a troca automática passa pelas cinco dos botões
  const EVERY_MS = 4500

  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)')
  const reduced = () => motion.matches
  const lerp = (a, b, t) => a + (b - a) * t
  const root = document.documentElement

  // Cores das linhas da lista (vindas do atributo, sem estilo inline no HTML).
  for (const row of $$('[data-c]')) row.style.setProperty('--c', row.dataset.c)

  /* ---------- Janela do app ---------- */
  const shots = $$('.shot')
  const picks = $$('.pick')
  const bars = $$('.hero .bar')
  const hots = $$('.hot')
  const bandWords = $$('.band [data-t]')
  const sweep = $('.sweep')
  const label = $('#win-label')
  const caption = $('#caption')
  const winIcon = $('#win-icon')
  let active = 0
  let timer = null
  let paused = false

  for (const h of hots) h.style.setProperty('--hc', TOOLS[Number(h.dataset.tool)].hue)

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
    bars.forEach((b, k) => b.classList.toggle('on', k === tool.bar))
    hots.forEach((h) => h.classList.toggle('on', Number(h.dataset.tool) === i))
    bandWords.forEach((w) => w.classList.toggle('on', Number(w.dataset.t) === i))
    label.textContent = tool.label
    winIcon.setAttribute('href', `#i-${tool.icon}`)
    caption.textContent = tool.caption
    progress()
  }

  function next() {
    const at = ROTATION.indexOf(active)
    show(ROTATION[(at + 1) % ROTATION.length], true)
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
    if (!paused && !reduced()) timer = setInterval(next, EVERY_MS)
    progress()
  }

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  function choose(i) {
    paused = true
    stop()
    show(i, true)
  }

  picks.forEach((b) => b.addEventListener('click', () => choose(Number(b.dataset.i))))
  // Passar o mouse numa palavra do título mostra aquela ferramenta.
  hots.forEach((h) => {
    h.addEventListener('mouseenter', () => choose(Number(h.dataset.tool)))
    h.addEventListener('click', () => choose(Number(h.dataset.tool)))
  })
  // Clicar na janela passa para a próxima.
  $('.screen').addEventListener('click', () => {
    paused = true
    stop()
    next()
  })

  // Pausa enquanto a aba está escondida (não gasta bateria nem "pula" telas).
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : play()))

  /* ---------- Texto que se monta letra por letra ---------- */
  function scramble(el, duration = 900) {
    if (reduced()) return
    const final = el.textContent
    const glyphs = '01/\\_-:.<>{}'
    const t0 = performance.now()
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration)
      const fixed = Math.floor(final.length * p)
      let out = final.slice(0, fixed)
      for (let k = fixed; k < final.length; k++)
        out += final[k] === ' ' ? ' ' : glyphs[(Math.random() * glyphs.length) | 0]
      el.textContent = out
      if (p < 1) requestAnimationFrame(step)
      else el.textContent = final
    }
    requestAnimationFrame(step)
  }
  for (const el of $$('[data-scramble]')) setTimeout(() => scramble(el), 250)
  // As notas dos downloads também se montam ao passar o mouse.
  for (const row of $$('.dl')) {
    const key = $('.key', row)
    row.addEventListener('mouseenter', () => scramble(key, 450))
  }

  /* ---------- Cursor próprio, prévias e botões magnéticos ---------- */
  const cursor = $('.cursor')
  const dot = $('.cursor-dot')
  const ring = $('.cursor-ring')
  const cursorLabel = $('.cursor-label')
  const peek = $('.peek')
  const peekImg = $('img', peek)
  const mouse = { x: -100, y: -100 }
  const ringPos = { x: -100, y: -100 }
  const peekPos = { x: -100, y: -100, rot: 0 }
  let cursorOn = false
  let peekOn = false

  function useCursor() {
    // O cursor próprio vale também com "reduzir movimento": só deixa de ter o atraso do anel.
    cursorOn = finePointer.matches
    document.body.classList.toggle('has-cursor', cursorOn)
  }
  useCursor()
  finePointer.addEventListener?.('change', useCursor)

  window.addEventListener(
    'mousemove',
    (e) => {
      mouse.x = e.clientX
      mouse.y = e.clientY
      cursor.classList.remove('is-hidden')
    },
    { passive: true },
  )
  document.addEventListener('mouseleave', () => cursor.classList.add('is-hidden'))
  window.addEventListener('mousedown', () => cursor.classList.add('is-down'))
  window.addEventListener('mouseup', () => cursor.classList.remove('is-down'))

  // O cursor muda conforme o que está embaixo dele.
  document.addEventListener('mouseover', (e) => {
    const t = e.target instanceof Element ? e.target : null
    const labeled = t?.closest('[data-cursor]')
    const row = t?.closest('.row[data-c]')
    const link = t?.closest('a, button, .hot')
    cursor.classList.remove('is-label', 'is-hue', 'is-link')
    if (labeled && !t.closest('a, button')) {
      cursorLabel.textContent = labeled.dataset.cursor
      cursor.classList.add('is-label')
    } else if (labeled && t.closest('.outro-link')) {
      cursorLabel.textContent = labeled.dataset.cursor
      cursor.classList.add('is-label')
    } else if (row) {
      cursor.style.setProperty('--cc', row.dataset.c)
      cursor.classList.add('is-hue')
    } else if (link) cursor.classList.add('is-link')
  })

  // Na lista, a tela da ferramenta acompanha o cursor.
  for (const row of $$('.row[data-shot]')) {
    row.addEventListener('mouseenter', () => {
      if (!finePointer.matches) return
      if (peekImg.getAttribute('src') !== row.dataset.shot) peekImg.src = row.dataset.shot
      peekOn = true
      peek.classList.add('on')
    })
    row.addEventListener('mouseleave', () => {
      peekOn = false
      peek.classList.remove('on')
    })
  }

  // Botões que "puxam" o cursor de leve.
  for (const el of $$('[data-magnetic]')) {
    el.addEventListener('mousemove', (e) => {
      if (reduced() || !finePointer.matches) return
      const r = el.getBoundingClientRect()
      const dx = e.clientX - (r.left + r.width / 2)
      const dy = e.clientY - (r.top + r.height / 2)
      el.style.transform = `translate(${(dx * 0.14).toFixed(1)}px, ${(dy * 0.24).toFixed(1)}px)`
    })
    el.addEventListener('mouseleave', () => (el.style.transform = ''))
  }

  /* ---------- Inclinação e paralaxe da janela ---------- */
  const heroShot = $('.hero-shot')
  const tilt = $('.tilt')
  heroShot.addEventListener('mousemove', (e) => {
    if (reduced() || !finePointer.matches) return
    const r = heroShot.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    tilt.style.transform = `perspective(1800px) rotateY(${(x * 6).toFixed(2)}deg) rotateX(${(-y * 5).toFixed(2)}deg)`
  })
  heroShot.addEventListener('mouseleave', () => (tilt.style.transform = ''))

  /* ---------- Rolagem: barra de leitura, menu, faixa de nomes e paralaxe ---------- */
  const band = $('#band')
  const nav = $('#nav')
  const scrollbarFill = $('#scrollbar')
  let lastY = window.scrollY
  // O menu entra com uma animação; depois dela, quem move o menu é a rolagem.
  nav.addEventListener('animationend', () => nav.classList.remove('rise'), { once: true })

  function onScrollFrame() {
    const y = window.scrollY
    const max = document.documentElement.scrollHeight - window.innerHeight
    scrollbarFill.style.transform = `scaleX(${max > 0 ? (y / max).toFixed(4) : 0})`
    nav.classList.toggle('is-scrolled', y > 8)
    nav.classList.toggle('is-away', !reduced() && y > 240 && y > lastY)
    lastY = y
    if (reduced()) {
      band.style.transform = ''
      heroShot.style.transform = ''
      return
    }
    const r = band.getBoundingClientRect()
    const vh = window.innerHeight
    const p = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)))
    const span = Math.max(0, band.scrollWidth - band.parentElement.clientWidth + 96)
    band.style.transform = `translate3d(${(-p * span).toFixed(1)}px,0,0)`
    heroShot.style.transform = `translate3d(0,${Math.min(y, vh) * 0.12}px,0)`
  }

  /* ---------- Um laço só para tudo o que segue o mouse ---------- */
  let lastScroll = -1
  function frame() {
    if (window.scrollY !== lastScroll) {
      lastScroll = window.scrollY
      onScrollFrame()
    }
    if (cursorOn) {
      const k = reduced() ? 1 : 0.2
      ringPos.x = lerp(ringPos.x, mouse.x, k)
      ringPos.y = lerp(ringPos.y, mouse.y, k)
      dot.style.transform = `translate3d(${mouse.x}px,${mouse.y}px,0)`
      ring.style.transform = `translate3d(${ringPos.x.toFixed(1)}px,${ringPos.y.toFixed(1)}px,0)`
    }
    if (peekOn || peek.classList.contains('on')) {
      const fast = reduced()
      const nx = fast ? mouse.x : lerp(peekPos.x, mouse.x, 0.14)
      const ny = fast ? mouse.y : lerp(peekPos.y, mouse.y, 0.14)
      // Inclina na direção do movimento, como uma foto sendo arrastada.
      const rot = fast ? 0 : lerp(peekPos.rot, Math.max(-8, Math.min(8, (mouse.x - peekPos.x) * 0.12)), 0.2)
      peekPos.x = nx
      peekPos.y = ny
      peekPos.rot = rot
      peek.style.transform = `translate3d(${nx.toFixed(1)}px,${ny.toFixed(1)}px,0) rotate(${rot.toFixed(2)}deg)`
    } else {
      peekPos.x = mouse.x
      peekPos.y = mouse.y
    }
    requestAnimationFrame(frame)
  }
  window.addEventListener('resize', () => (lastScroll = -1), { passive: true })

  /* ---------- Revelar ao rolar, contar até 14 e a marca do final ---------- */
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

  // Quebra "All in One Dev" em letras, cada uma subindo de trás de uma máscara.
  const outro = $('.outro')
  const word = $('[data-split]')
  const text = word.textContent
  word.textContent = ''
  word.setAttribute('aria-label', text)
  ;[...text].forEach((c, k) => {
    const clip = document.createElement('span')
    clip.className = 'clip'
    clip.setAttribute('aria-hidden', 'true')
    const ch = document.createElement('span')
    ch.className = 'ch'
    ch.textContent = c === ' ' ? '\u00a0' : c
    ch.style.transitionDelay = `${k * 35}ms`
    clip.append(ch)
    word.append(clip)
  })

  let io = null
  function reveal() {
    if (io) io.disconnect()
    const els = $$('[data-reveal]')
    if (reduced() || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.remove('pre'))
      outro.classList.remove('pre-split')
      outro.classList.add('in')
      return
    }
    io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue
          const el = en.target
          io.unobserve(el)
          if (el === outro) {
            outro.classList.remove('pre-split')
            outro.classList.add('in')
            continue
          }
          el.classList.remove('pre')
          if (el.contains(count)) countUp()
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
    if (outro.getBoundingClientRect().top > vh * 0.92) {
      outro.classList.add('pre-split')
      io.observe(outro)
    } else outro.classList.add('in')
  }

  motion.addEventListener?.('change', () => {
    useCursor()
    reveal()
    lastScroll = -1
    play()
  })

  show(0, false)
  reveal()
  play()
  requestAnimationFrame(frame)
})()
