// Roda antes de desenhar a página: marca que há JavaScript, para os textos que vão
// "surgir" começarem escondidos. Se as animações não carregarem em 3 s, mostra tudo.
document.documentElement.classList.add('js')
setTimeout(() => {
  if (!window.__aioAnimReady) document.documentElement.classList.remove('js')
}, 3000)
