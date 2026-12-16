// All in One Dev · página do projeto.
// Animações com GSAP (ScrollTrigger, SplitText e ScrambleText), copiado para vendor/ na publicação.
// Com "reduzir movimento", nada se desloca: os textos só aparecem esmaecendo.
;(() => {
  'use strict'

  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))
  const root = document.documentElement
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  const fineQuery = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 768px)')
  const reduced = () => motionQuery.matches
  const { gsap, ScrollTrigger, SplitText, ScrambleTextPlugin } = window

  if (!gsap) {
    // Sem as animações (falha ao baixar): mostra tudo como está.
    root.classList.remove('js')
    return
  }
  gsap.registerPlugin(ScrollTrigger, SplitText, ScrambleTextPlugin)
  window.__aioAnimReady = true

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
  const ROTATION = [0, 1, 2, 3, 4]
  const EVERY_MS = 4500

  for (const row of $$('[data-c]')) row.style.setProperty('--c', row.dataset.c)

  /* ================= Janela do app ================= */
  const shots = $$('.shot')
  const picks = $$('.pick')
  const bars = $$('.hero .bar')
  const hots = $$('.hot')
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
    void el.offsetWidth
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
    // No celular a linha de atalhos desliza: traz o atual para a vista, sem mexer na rolagem da página.
    const row = picks[0].parentElement
    if (row.scrollWidth > row.clientWidth) {
      const b = picks[i]
      if (b)
        row.scrollTo({ left: b.offsetLeft - row.offsetLeft - 20, behavior: reduced() ? 'auto' : 'smooth' })
    }
    bars.forEach((b, k) => b.classList.toggle('on', k === tool.bar))
    hots.forEach((h) => h.classList.toggle('on', Number(h.dataset.tool) === i))
    // inclui as cópias da faixa que roda sozinha no celular
    $$('.band [data-t]').forEach((w) => w.classList.toggle('on', Number(w.dataset.t) === i))
    winIcon.setAttribute('href', `#i-${tool.icon}`)
    if (animate && !reduced()) {
      gsap.to(label, { duration: 0.6, scrambleText: { text: tool.label, chars: 'lowerCase', speed: 0.8 } })
      gsap.fromTo(caption, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power2.out' })
    } else label.textContent = tool.label
    caption.textContent = tool.caption
    progress()
  }

  const next = () => show(ROTATION[(ROTATION.indexOf(active) + 1) % ROTATION.length], true)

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
  hots.forEach((h) => {
    h.addEventListener('mouseenter', () => choose(Number(h.dataset.tool)))
    h.addEventListener('click', () => choose(Number(h.dataset.tool)))
  })
  $('.screen').addEventListener('click', () => {
    paused = true
    stop()
    next()
  })
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : play()))

  /* ================= Cursor ================= */
  const cursor = $('.cursor')
  const tag = $('.cursor-tag')
  const tagText = $('span', tag)
  const ring = $('.cursor-ring')
  let cursorOn = false

  function useCursor() {
    cursorOn = fineQuery.matches
    document.body.classList.toggle('has-cursor', cursorOn)
  }
  useCursor()
  fineQuery.addEventListener?.('change', useCursor)

  // O círculo e o rótulo seguem o mouse com um leve atraso (nenhum com reduzir movimento).
  const lag = () => (reduced() ? 0.001 : 0.3)
  const ringX = gsap.quickTo(ring, 'x', { duration: lag(), ease: 'power3' })
  const ringY = gsap.quickTo(ring, 'y', { duration: lag(), ease: 'power3' })
  const tagX = gsap.quickTo(tagText, 'x', { duration: lag(), ease: 'power3' })
  const tagY = gsap.quickTo(tagText, 'y', { duration: lag(), ease: 'power3' })
  // O rótulo fica centrado no ponteiro (o GSAP junta isso ao x/y).
  gsap.set(tagText, { xPercent: -50, yPercent: -50 })

  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return
      ringX(e.clientX)
      ringY(e.clientY)
      tagX(e.clientX)
      tagY(e.clientY)
      cursor.classList.remove('is-hidden')
      tag.classList.remove('is-hidden')
    },
    { passive: true },
  )
  const hide = () => {
    cursor.classList.add('is-hidden')
    tag.classList.add('is-hidden')
  }
  document.documentElement.addEventListener('mouseleave', hide)
  // "Apertado" nunca fica preso: solta no mouseup, ao perder o foco ou ao trocar de aba.
  const release = () => cursor.classList.remove('is-down')
  window.addEventListener('pointerdown', (e) => e.pointerType === 'mouse' && cursor.classList.add('is-down'))
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
  window.addEventListener('blur', () => {
    release()
    hide()
  })

  document.addEventListener('mouseover', (e) => {
    const t = e.target instanceof Element ? e.target : null
    if (!t) return
    const labeled = t.closest('[data-cursor]')
    const row = t.closest('.row[data-c]')
    const link = t.closest('a, button, .hot')
    const text = t.closest('h1, h2, .outro-word, .count, .band')
    cursor.classList.remove('is-label', 'is-hue', 'is-link', 'is-text')
    tag.classList.remove('is-label')
    // Rótulo só quando não há um link mais próximo dentro da área rotulada.
    if (labeled && (!link || link === labeled || !labeled.contains(link))) {
      tagText.textContent = labeled.dataset.cursor
      cursor.classList.add('is-label')
      tag.classList.add('is-label')
      return
    }
    if (row) {
      cursor.style.setProperty('--cc', row.dataset.c)
      cursor.classList.add('is-hue')
    } else if (link) cursor.classList.add('is-link')
    else if (text) cursor.classList.add('is-text')
  })

  /* ================= Prévia na lista ================= */
  const peek = $('.peek')
  const peekImg = $('img', peek)
  const peekX = gsap.quickTo(peek, 'x', { duration: 0.6, ease: 'power3' })
  const peekY = gsap.quickTo(peek, 'y', { duration: 0.6, ease: 'power3' })
  const peekR = gsap.quickTo(peek, 'rotation', { duration: 0.5, ease: 'power3' })
  let lastX = 0
  for (const row of $$('.row[data-shot]')) {
    row.addEventListener('mouseenter', (e) => {
      if (!fineQuery.matches) return
      if (peekImg.getAttribute('src') !== row.dataset.shot) peekImg.src = row.dataset.shot
      gsap.set(peek, { x: e.clientX, y: e.clientY })
      lastX = e.clientX
      gsap.to(peek, {
        autoAlpha: 1,
        scale: 1,
        duration: reduced() ? 0.2 : 0.45,
        ease: 'power3.out',
        overwrite: 'auto',
      })
      peek.classList.add('on')
    })
    row.addEventListener('mousemove', (e) => {
      peekX(e.clientX)
      peekY(e.clientY)
      if (!reduced()) peekR(gsap.utils.clamp(-10, 10, (e.clientX - lastX) * 0.6))
      lastX = e.clientX
    })
    row.addEventListener('mouseleave', () => {
      peek.classList.remove('on')
      gsap.to(peek, {
        autoAlpha: 0,
        scale: 0.85,
        rotation: 0,
        duration: 0.3,
        ease: 'power2.in',
        overwrite: 'auto',
      })
    })
  }
  gsap.set(peek, { scale: 0.85 })

  /* ================= Botões magnéticos e inclinação da janela ================= */
  for (const el of $$('[data-magnetic]')) {
    const mx = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3' })
    const my = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3' })
    el.addEventListener('mousemove', (e) => {
      if (reduced() || !fineQuery.matches) return
      const r = el.getBoundingClientRect()
      mx((e.clientX - (r.left + r.width / 2)) * 0.3)
      my((e.clientY - (r.top + r.height / 2)) * 0.4)
    })
    el.addEventListener('mouseleave', () =>
      gsap.to(el, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1, 0.4)' }),
    )
  }

  const heroShot = $('.hero-shot')
  const tilt = $('.tilt')
  heroShot.addEventListener('mousemove', (e) => {
    if (reduced() || !fineQuery.matches) return
    const r = heroShot.getBoundingClientRect()
    gsap.to(tilt, {
      rotateY: ((e.clientX - r.left) / r.width - 0.5) * 7,
      rotateX: -((e.clientY - r.top) / r.height - 0.5) * 6,
      transformPerspective: 1800,
      duration: 0.8,
      ease: 'power3.out',
    })
  })
  heroShot.addEventListener('mouseleave', () =>
    gsap.to(tilt, { rotateX: 0, rotateY: 0, duration: 1, ease: 'power3.out' }),
  )

  // Notas dos downloads se reembaralham ao passar o mouse.
  for (const row of $$('.dl')) {
    const key = $('.key', row)
    const text = key.textContent
    row.addEventListener('mouseenter', () => {
      if (!reduced()) gsap.to(key, { duration: 0.6, scrambleText: { text, chars: '01/\\_-:.<>', speed: 1 } })
    })
  }

  /* ================= Rolagem: barra, menu ================= */
  const nav = $('#nav')
  gsap.to('#scrollbar', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } })
  ScrollTrigger.create({
    start: 0,
    end: 'max',
    onUpdate: (self) => {
      nav.classList.toggle('is-scrolled', self.scroll() > 8)
      nav.classList.toggle('is-away', !reduced() && self.scroll() > 240 && self.direction === 1)
    },
  })

  /* ================= Entradas e revelações ================= */
  // Divide os textos em linhas com máscara: cada linha sobe de trás de uma "janela".
  const splitLines = (el) => SplitText.create(el, { type: 'lines', mask: 'lines', linesClass: 'ln' })
  const metaEl = $('.meta')
  const metaText = metaEl.textContent
  const outroWord = $('.outro-word')
  const outroText = outroWord.textContent.trim()

  const mm = gsap.matchMedia()
  mm.add(
    { move: '(prefers-reduced-motion: no-preference)', still: '(prefers-reduced-motion: reduce)' },
    (ctx) => {
      const { move } = ctx.conditions
      const reveal = ['.nav', '.hero-text > *', '.hero-shot', '[data-reveal]', '.outro-word', '.band']
      gsap.set(reveal, { autoAlpha: 0 })
      root.classList.remove('js')

      if (!move) {
        // Reduzir movimento: só esmaecer, sem deslocar nada.
        gsap.to(['.nav', '.hero-text > *', '.hero-shot', '.band'], {
          autoAlpha: 1,
          duration: 0.6,
          stagger: 0.05,
        })
        ScrollTrigger.batch('[data-reveal], .outro-word', {
          start: 'top 92%',
          onEnter: (els) => gsap.to(els, { autoAlpha: 1, duration: 0.6, stagger: 0.04 }),
        })
        $('.outro').classList.add('in')
        return
      }

      /* ---- Hero ---- */
      const lead = splitLines('.lead')
      const tl = gsap.timeline({ defaults: { ease: 'expo.out', duration: 1.2 } })
      tl.set(['.nav', '.hero-text > *', '.hero-shot', '.band'], { autoAlpha: 1 })
        .from('.nav > *', { y: -24, autoAlpha: 0, stagger: 0.08, duration: 1, clearProps: 'transform' }, 0)
        .from(
          '.hero .bar',
          { scaleY: 0, transformOrigin: '50% 100%', stagger: 0.08, duration: 1, clearProps: 'transform' },
          0.1,
        )
        .fromTo(
          metaEl,
          { textContent: '' },
          {
            duration: 1.4,
            ease: 'none',
            scrambleText: { text: metaText, chars: '01/\\_-:.<>{}', speed: 0.5, revealDelay: 0.2 },
          },
          0.15,
        )
        .from('h1 .w > span', { yPercent: 115, rotate: 4, stagger: 0.045, duration: 1.3 }, 0.2)
        .from(lead.lines, { yPercent: 110, stagger: 0.08 }, 0.6)
        .from('.actions > *', { y: 30, autoAlpha: 0, stagger: 0.1, clearProps: 'transform' }, 0.75)
        .from('.picker .small', { autoAlpha: 0, duration: 0.8 }, 0.85)
        .from('.pick', { y: 24, autoAlpha: 0, stagger: 0.06, clearProps: 'transform' }, 0.9)
        .from(
          '.win',
          {
            rotateX: 22,
            y: 120,
            z: -200,
            autoAlpha: 0,
            transformPerspective: 1800,
            transformOrigin: '50% 100%',
            duration: 1.8,
          },
          0.35,
        )
        .from('.caption', { autoAlpha: 0, y: 12 }, 1.2)
        .from('.band span', { yPercent: 60, autoAlpha: 0, stagger: 0.03 }, 0.9)

      /* ---- Paralaxe da janela e faixa de nomes ---- */
      gsap.to('.hero-shot', {
        yPercent: 14,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
      })

      /* ---- Títulos e parágrafos: linhas subindo ao entrar na tela ---- */
      for (const el of $$('h2, .side .body, .fact .body')) {
        if (el.closest('.fact')) continue
        const block = el.closest('[data-reveal]') ?? el
        const split = splitLines(el)
        gsap.set(block, { autoAlpha: 1 })
        gsap.from(split.lines, {
          yPercent: 110,
          duration: 1.1,
          ease: 'expo.out',
          stagger: 0.08,
          scrollTrigger: { trigger: el, start: 'top 88%' },
        })
      }

      // O "14" conta de 0 a 14.
      const count = $('#count')
      gsap.from(count, {
        textContent: 0,
        duration: 1.4,
        ease: 'power2.out',
        snap: { textContent: 1 },
        scrollTrigger: { trigger: count, start: 'top 88%' },
      })

      // Linhas da lista, fatos e downloads em cascata.
      ScrollTrigger.batch('[data-reveal]:not(.side, .h2-wide)', {
        start: 'top 92%',
        onEnter: (els) =>
          gsap.fromTo(
            els,
            { autoAlpha: 0, y: 40 },
            { autoAlpha: 1, y: 0, duration: 1, ease: 'expo.out', stagger: 0.06, clearProps: 'transform' },
          ),
      })
      for (const el of $$('.fact .body')) {
        const split = splitLines(el)
        gsap.from(split.lines, {
          yPercent: 110,
          duration: 1.1,
          ease: 'expo.out',
          stagger: 0.06,
          delay: 0.15,
          scrollTrigger: { trigger: el, start: 'top 92%' },
        })
      }
      gsap.set('.draw', { scaleX: 0 })
      ScrollTrigger.batch('.draw', {
        start: 'top 92%',
        onEnter: (els) => gsap.to(els, { scaleX: 1, duration: 1.4, ease: 'expo.out', stagger: 0.1 }),
      })
      ScrollTrigger.batch('.ic-fact', {
        start: 'top 92%',
        onEnter: (els) =>
          gsap.from(els, {
            scale: 0,
            rotate: -30,
            duration: 0.9,
            ease: 'back.out(2)',
            stagger: 0.1,
            clearProps: 'transform',
          }),
      })

      /* ---- Final: a marca, letra por letra ---- */
      const chars = SplitText.create(outroWord, { type: 'chars', mask: 'chars', charsClass: 'ch' })
      $('.outro-link').setAttribute('aria-label', `${outroText}: baixar`)
      gsap.set(outroWord, { autoAlpha: 1 })
      gsap.from(chars.chars, {
        yPercent: 110,
        rotate: 8,
        duration: 1.2,
        ease: 'expo.out',
        stagger: 0.035,
        scrollTrigger: {
          trigger: '.outro',
          start: 'top 80%',
          onEnter: () => $('.outro').classList.add('in'),
        },
      })
      // Passar o mouse na marca faz as letras pularem uma a uma.
      $('.outro-link').addEventListener('mouseenter', () =>
        gsap.fromTo(
          chars.chars,
          { y: 0 },
          { y: -14, duration: 0.25, ease: 'power2.out', stagger: 0.025, yoyo: true, repeat: 1 },
        ),
      )

      return () => {
        lead.revert()
        chars.revert()
      }
    },
  )

  /* ================= Faixa de nomes ================= */
  // Computador: desliza junto com a rolagem. Celular: passa sozinha, sem parar.
  const band = $('#band')
  const bandMM = gsap.matchMedia()
  bandMM.add('(min-width: 768px) and (prefers-reduced-motion: no-preference)', () => {
    gsap.to(band, {
      x: () => -(band.scrollWidth - band.parentElement.clientWidth + 96),
      ease: 'none',
      scrollTrigger: {
        trigger: '.band-wrap',
        start: 'top bottom',
        end: 'bottom top',
        scrub: 0.8,
        invalidateOnRefresh: true,
      },
    })
  })
  bandMM.add('(max-width: 767px) and (prefers-reduced-motion: no-preference)', () => {
    const originals = Array.from(band.children)
    const clones = originals.map((el) => {
      const c = el.cloneNode(true)
      band.append(c)
      return c
    })
    // As cópias não herdam o estado da animação de entrada.
    gsap.set(clones, { clearProps: 'all' })
    // Uma volta = do primeiro nome até a cópia dele: emenda sem salto.
    const lap = () => clones[0].offsetLeft - originals[0].offsetLeft
    const loop = gsap.to(band, {
      x: () => -lap(),
      duration: () => lap() / 70,
      ease: 'none',
      repeat: -1,
      invalidateOnRefresh: true,
    })
    // Só gasta bateria quando a faixa está na tela.
    ScrollTrigger.create({
      trigger: '.band-wrap',
      start: 'top bottom',
      end: 'bottom top',
      onToggle: (self) => (self.isActive ? loop.play() : loop.pause()),
    })
    return () => clones.forEach((c) => c.remove())
  })

  /* ================= Celular: tocar numa ferramenta mostra a tela dela ================= */
  // Sem mouse não há prévia seguindo o cursor; então a tela abre dentro da própria linha.
  const touchQuery = window.matchMedia('(hover: none), (max-width: 767px)')
  const shotRows = $$('.row[data-shot]')
  let openRow = null

  function setRowA11y() {
    for (const row of shotRows) {
      if (touchQuery.matches) {
        row.setAttribute('role', 'button')
        row.setAttribute('tabindex', '0')
        row.setAttribute('aria-expanded', String(row === openRow))
      } else {
        row.removeAttribute('role')
        row.removeAttribute('tabindex')
        row.removeAttribute('aria-expanded')
        if (row === openRow) closeShot(row, true)
      }
    }
  }

  function openShot(row) {
    let fig = $('.row-shot', row)
    if (!fig) {
      fig = document.createElement('span')
      fig.className = 'row-shot'
      const img = document.createElement('img')
      img.src = row.dataset.shot
      img.alt = `Tela: ${$('.nm', row).textContent.trim()}`
      img.width = 1440
      img.height = 900
      img.decoding = 'async'
      fig.append(img)
      row.append(fig)
    }
    openRow = row
    row.classList.add('is-open')
    row.setAttribute('aria-expanded', 'true')
    gsap.fromTo(
      fig,
      { height: 0, autoAlpha: 0 },
      {
        height: 'auto',
        autoAlpha: 1,
        duration: reduced() ? 0.2 : 0.6,
        ease: 'expo.out',
        onComplete: () => ScrollTrigger.refresh(),
      },
    )
  }

  function closeShot(row, now = false) {
    const fig = $('.row-shot', row)
    if (openRow === row) openRow = null
    row.classList.remove('is-open')
    if (row.hasAttribute('aria-expanded')) row.setAttribute('aria-expanded', 'false')
    if (fig) gsap.to(fig, { height: 0, autoAlpha: 0, duration: now ? 0 : 0.35, ease: 'power2.in' })
  }

  function toggleShot(row) {
    const wasOpen = openRow === row
    if (openRow) closeShot(openRow)
    if (!wasOpen) openShot(row)
  }

  for (const row of shotRows) {
    row.addEventListener('click', () => touchQuery.matches && toggleShot(row))
    row.addEventListener('keydown', (e) => {
      if (!touchQuery.matches || (e.key !== 'Enter' && e.key !== ' ')) return
      e.preventDefault()
      toggleShot(row)
    })
  }
  setRowA11y()
  touchQuery.addEventListener?.('change', setRowA11y)

  motionQuery.addEventListener?.('change', play)
  show(0, false)
  play()
  // Fontes carregadas mudam a quebra das linhas: recalcula as posições.
  document.fonts?.ready.then(() => ScrollTrigger.refresh())
})()
