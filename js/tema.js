/* Tema claro/escuro. Sem escolha salva, o site segue o tema do sistema (claro ou escuro);
 * o botão ☀️/🌙 do topo guarda a sua escolha neste navegador e passa a valer sempre.
 * Carregado no <head> para o tema certo aparecer já na primeira pintura, sem piscar. */
(function () {
  var CHAVE = 'cronograma-tema';
  var raiz = document.documentElement;
  var escolha = '';

  try { var v = localStorage.getItem(CHAVE); if (v === 'claro' || v === 'escuro') escolha = v; } catch (e) { /* sem armazenamento: vale só nesta visita */ }

  function sistemaEscuro() { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
  function efetivo() { return escolha || (sistemaEscuro() ? 'escuro' : 'claro'); }

  function rotular() {
    var b = document.getElementById('btn-tema');
    if (!b) return;
    var escuro = efetivo() === 'escuro';
    var txt = escuro ? 'Mudar para o tema claro' : 'Mudar para o tema escuro';
    b.textContent = escuro ? '☀️' : '🌙';
    b.title = txt;
    b.setAttribute('aria-label', txt);
  }

  function aplicar() {
    if (escolha) raiz.setAttribute('data-tema', escolha); else raiz.removeAttribute('data-tema');
    var meta = document.querySelector('meta[name="color-scheme"]');   // faz campos e barras de rolagem acompanharem o tema
    if (meta) meta.setAttribute('content', escolha === 'claro' ? 'light' : escolha === 'escuro' ? 'dark' : 'light dark');
    rotular();
  }

  aplicar();

  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('btn-tema');
    if (b) b.addEventListener('click', function () {
      escolha = efetivo() === 'escuro' ? 'claro' : 'escuro';
      try { localStorage.setItem(CHAVE, escolha); } catch (e) { /* ignora */ }
      aplicar();
    });
    rotular();
  });

  if (window.matchMedia) {   // se o sistema mudar de tema e você nunca escolheu, o ícone acompanha
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var aoMudar = function () { if (!escolha) rotular(); };
    if (mq.addEventListener) mq.addEventListener('change', aoMudar); else if (mq.addListener) mq.addListener(aoMudar);
  }
})();
