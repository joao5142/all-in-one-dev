// Página que o celular abre pelo QR code do All in One Dev. Conecta direto no computador
// (WebRTC Direct): tudo o que precisa está depois do "#", que o navegador não manda ao site.
'use strict'
;(() => {
  const $ = (id) => document.getElementById(id)
  const CHUNK = 16 * 1024
  const HIGH = 4 * 1024 * 1024
  const files = new Map() // id → { name, size, row }
  let pc = null
  let dc = null
  let ready = false
  let receiving = null
  let outgoing = null
  let attempt = 0

  const bytes = (n) => {
    if (n < 1024) return `${n} B`
    const units = ['KB', 'MB', 'GB', 'TB']
    let v = n / 1024
    let i = 0
    while (v >= 1000 && i < units.length - 1) {
      v /= 1024
      i++
    }
    return `${v.toFixed(v < 10 ? 1 : 0).replace('.', ',')} ${units[i]}`
  }

  function parseLink() {
    const m = /^#1~([\d.+]{7,70})~(\d{1,5})~([0-9a-f]{64})~([0-9a-f]{32})$/.exec(location.hash)
    if (!m) return null
    const addresses = m[1].split('+')
    // Só rede local: um link adulterado não faz este aparelho falar com a internet.
    const lan = /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)\d{1,3}(\.\d{1,3}){1,2}$/
    if (!addresses.every((a) => lan.test(a)) || Number(m[2]) > 65535) return null
    return { addresses, port: m[2], fingerprint: m[3].toUpperCase().match(/../g).join(':'), secret: m[4] }
  }

  async function derive(what, secret) {
    const data = new TextEncoder().encode(`aio-transferir:${what}:${secret}`)
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
    return [...hash].map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  function notice(title, text, retry) {
    ready = false
    $('pronto').hidden = true
    $('aviso').hidden = false
    $('aviso-titulo').textContent = title
    $('aviso-texto').textContent = text
    $('tentar').hidden = !retry
  }

  function device() {
    const ua = navigator.userAgent
    if (/iPhone/.test(ua)) return 'iPhone'
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad'
    if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Celular Android' : 'Tablet Android'
    if (/Windows/.test(ua)) return 'Computador com Windows'
    if (/Macintosh/.test(ua)) return 'Mac'
    return /Linux/.test(ua) ? 'Computador com Linux' : 'Aparelho'
  }

  function drop() {
    const old = pc
    pc = null
    dc = null
    receiving = null
    outgoing = null
    old?.close()
  }

  function ended() {
    attempt++
    drop()
    notice('Conexão encerrada', 'O computador fechou o link, abriu em outro aparelho ou saiu da rede.', true)
  }

  /** O computador chegou a responder algum pedido? Separa "não acha" de "acha, mas não fecha". */
  async function heard(peer) {
    try {
      const stats = await peer.getStats()
      return [...stats.values()].some((s) => s.type === 'candidate-pair' && s.responsesReceived > 0)
    } catch {
      return false
    }
  }

  async function connect() {
    const current = ++attempt
    const stale = () => current !== attempt
    drop()
    const link = parseLink()
    if (!link) return notice('Link inválido', 'Leia de novo o QR code que aparece no computador.', false)
    if (!('RTCPeerConnection' in window))
      return notice('Navegador sem suporte', 'Abra o link no Chrome, no Safari ou no Edge.', false)
    notice('Conectando…', 'Procurando o computador na sua rede.', false)
    const failed = async () => {
      if (stale()) return
      const now = ++attempt
      clearTimeout(timer)
      const answered = await heard(pc)
      if (now !== attempt) return
      drop()
      if (answered)
        notice(
          'A conexão não completou',
          'O computador respondeu, mas a conexão caiu no meio. Encerre o link no computador, abra outro e leia o QR code de novo.',
          true,
        )
      else
        notice(
          'O computador não respondeu',
          `Procurei em ${link.addresses.join(' e ')}. Confira se o link ainda está aberto e se a tela Transferir mostra um aviso do firewall. Os dois aparelhos precisam estar na mesma rede (a de convidados costuma isolar) e sem VPN.`,
          true,
        )
    }
    const timer = setTimeout(failed, 20000)
    try {
      const [ufrag, password, token] = await Promise.all(
        ['ufrag', 'senha', 'token'].map((what) => derive(what, link.secret)),
      )
      const peer = new RTCPeerConnection()
      const channel = peer.createDataChannel('arquivos', { negotiated: true, id: 0 })
      channel.binaryType = 'arraybuffer'
      channel.bufferedAmountLowThreshold = HIGH / 4
      pc = peer
      dc = channel
      peer.onconnectionstatechange = () => {
        if (stale()) return
        if (peer.connectionState === 'failed') failed()
      }
      channel.onclose = () => {
        if (stale()) return
        clearTimeout(timer)
        ended()
      }
      channel.onmessage = (event) => {
        if (stale()) return
        if (typeof event.data === 'string') message(JSON.parse(event.data), () => clearTimeout(timer))
        else chunk(event.data)
      }
      channel.onopen = () => channel.send(JSON.stringify({ t: 'hello', auth: token, device: device() }))
      await peer.setLocalDescription(await peer.createOffer())
      if (stale()) return
      const mid = /^a=mid:(\S+)/m.exec(peer.localDescription.sdp)[1]
      // A resposta que um servidor mandaria: aqui ela sai inteira do QR code.
      await peer.setRemoteDescription({
        type: 'answer',
        sdp: [
          'v=0',
          'o=- 1 1 IN IP4 0.0.0.0',
          's=-',
          't=0 0',
          'a=ice-lite',
          `a=group:BUNDLE ${mid}`,
          'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
          'c=IN IP4 0.0.0.0',
          `a=mid:${mid}`,
          `a=ice-ufrag:${ufrag.slice(0, 16)}`,
          `a=ice-pwd:${password.slice(0, 48)}`,
          `a=fingerprint:sha-256 ${link.fingerprint}`,
          'a=setup:passive',
          'a=sctp-port:5000',
          'a=max-message-size:65536',
          ...link.addresses.map(
            (ip, i) => `a=candidate:${i + 1} 1 udp ${2130706431 - i * 256} ${ip} ${link.port} typ host`,
          ),
          'a=end-of-candidates',
          '',
        ].join('\r\n'),
      })
    } catch {
      void failed()
    }
  }

  const say = (m) => dc && dc.readyState === 'open' && dc.send(JSON.stringify(m))

  // ── Receber do computador ──────────────────────────────────────────────

  function row(list, name, detail) {
    const li = document.createElement('li')
    const box = document.createElement('div')
    const title = document.createElement('b')
    const small = document.createElement('small')
    title.textContent = name
    small.textContent = detail
    box.append(title, small)
    li.append(box)
    list.append(li)
    return { li, small, bar: null, button: null }
  }

  function progress(r, done, total) {
    if (!r.bar) {
      r.bar = document.createElement('progress')
      r.li.append(r.bar)
    }
    r.bar.max = total || 1
    r.bar.value = done
    r.small.textContent = `${Math.floor((done / (total || 1)) * 100)}% de ${bytes(total)}`
  }

  function settle(r, detail, error) {
    r.bar?.remove()
    r.bar = null
    r.small.textContent = detail
    r.small.className = error ? 'erro' : ''
  }

  function showFiles(items, first) {
    if (first) {
      files.clear()
      $('lista').replaceChildren()
    }
    for (const f of items) {
      const r = row($('lista'), f.name, bytes(f.size))
      r.button = document.createElement('button')
      r.button.type = 'button'
      r.button.textContent = 'Baixar'
      r.button.setAttribute('aria-label', `Baixar ${f.name}`)
      r.button.onclick = () => get(f.id)
      r.li.append(r.button)
      files.set(f.id, { ...f, row: r })
    }
    const total = [...files.values()].reduce((n, f) => n + f.size, 0)
    $('titulo').textContent = files.size
      ? `${files.size} ${files.size === 1 ? 'arquivo' : 'arquivos'} do computador`
      : 'Conectado ao computador'
    $('resumo').textContent = files.size
      ? `${bytes(total)} pelo Wi-Fi`
      : 'Ainda não há arquivos para baixar. Quando escolherem no computador, eles aparecem aqui.'
    $('baixar-tudo').hidden = files.size < 2
  }

  function get(id) {
    const f = files.get(id)
    if (!f || f.row.button.disabled) return
    f.row.button.disabled = true
    f.row.small.className = ''
    f.row.small.textContent = 'Na fila…'
    say({ t: 'get', id })
  }

  function chunk(data) {
    if (!receiving) return
    receiving.parts.push(data)
    receiving.pending += data.byteLength
    receiving.done += data.byteLength
    // Junta em blocos: o navegador pode guardar os Blobs fora da memória.
    if (receiving.pending > 8 * 1024 * 1024) {
      receiving.blobs.push(new Blob(receiving.parts))
      receiving.parts = []
      receiving.pending = 0
    }
    if (performance.now() - receiving.drawn > 100) {
      receiving.drawn = performance.now()
      if (receiving.file) progress(receiving.file.row, receiving.done, receiving.size)
    }
  }

  function save(file, blobs) {
    const url = URL.createObjectURL(new Blob(blobs, { type: 'application/octet-stream' }))
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 120000)
  }

  function message(m, connected) {
    const file = files.get(m.id)
    switch (m.t) {
      case 'files':
        if (!ready) {
          ready = true
          connected()
          $('aviso').hidden = true
          $('pronto').hidden = false
          resetSend()
        }
        return showFiles(m.items, m.first)
      case 'bye':
        return ended()
      case 'start':
        receiving = { file, size: m.size, done: 0, drawn: 0, parts: [], blobs: [], pending: 0 }
        return
      case 'end': {
        const r = receiving
        receiving = null
        if (!r || !r.file) return
        r.file.row.button.disabled = false
        if (r.done !== r.size) return settle(r.file.row, 'Chegou incompleto. Tente de novo.', true)
        settle(r.file.row, `Baixado · ${bytes(r.size)}`)
        return save(r.file, [...r.blobs, ...r.parts])
      }
      case 'fail':
        receiving = null
        if (file) {
          file.row.button.disabled = false
          settle(file.row, m.message, true)
        }
        return
      case 'accept':
        return void sendFiles()
      case 'refuse':
        outgoing = null
        resetSend()
        $('enviar-texto').textContent = 'O computador recusou os arquivos.'
        return
      case 'saved':
      case 'notsaved':
        return outgoing?.saved?.(m.t === 'saved')
    }
  }

  // ── Enviar para o computador ───────────────────────────────────────────

  function resetSend() {
    $('escolher').disabled = false
    $('arquivos').value = ''
  }

  function offer(list) {
    if (!list.length || outgoing || !ready) return
    outgoing = { list: list.slice(0, 200) }
    $('enviados').replaceChildren()
    for (const f of outgoing.list) f.row = row($('enviados'), f.file.name, bytes(f.file.size))
    $('escolher').disabled = true
    $('enviar-texto').textContent = 'Esperando alguém clicar em Receber no computador…'
    say({
      t: 'offer',
      files: outgoing.list.map((f) => ({ name: f.file.name.slice(0, 200), size: f.file.size })),
    })
  }

  async function sendFiles() {
    const job = outgoing
    const channel = dc
    if (!job || !channel) return
    $('enviar-texto').textContent = 'Enviando…'
    let ok = 0
    try {
      for (const [i, { file, row: r }] of job.list.entries()) {
        const saved = new Promise((resolve) => (job.saved = resolve))
        say({ t: 'put', i })
        let drawn = 0
        for (let at = 0; at < file.size;) {
          const block = await file.slice(at, at + 64 * CHUNK).arrayBuffer()
          if (!block.byteLength) throw new Error('vazio')
          for (let b = 0; b < block.byteLength; b += CHUNK) {
            if (channel.readyState !== 'open') throw new Error('caiu')
            if (channel.bufferedAmount > HIGH)
              await new Promise((resolve, reject) => {
                channel.addEventListener('bufferedamountlow', resolve, { once: true })
                channel.addEventListener('close', reject, { once: true })
              })
            channel.send(block.slice(b, b + CHUNK))
          }
          at += block.byteLength
          if (performance.now() - drawn > 100) {
            drawn = performance.now()
            progress(r, Math.max(0, at - channel.bufferedAmount), file.size)
          }
        }
        say({ t: 'putend', i })
        if (await saved) {
          ok++
          settle(r, `Enviado · ${bytes(file.size)}`)
        } else settle(r, 'O computador não conseguiu gravar.', true)
      }
      say({ t: 'offerend' })
      $('enviar-texto').textContent =
        ok === job.list.length ? 'Tudo enviado.' : `${ok} de ${job.list.length} enviados.`
    } catch {
      if (outgoing === job) {
        say({ t: 'offerend' })
        $('enviar-texto').textContent = 'O envio parou no meio. Tente de novo.'
      }
    }
    if (outgoing === job) {
      outgoing = null
      resetSend()
    }
  }

  $('tentar').onclick = () => void connect()
  $('baixar-tudo').onclick = () => files.forEach((_, id) => get(id))
  $('escolher').onclick = () => $('arquivos').click()
  $('arquivos').onchange = (e) => offer([...e.target.files].map((file) => ({ file })))
  addEventListener('hashchange', () => void connect())
  void connect()
})()
