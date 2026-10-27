/* Troca entre as duas telas do site: Cronograma e Questões. A tela de Questões só é carregada na primeira vez que você abre.
 * Endereço direto: #questoes  (ou #questoes?disciplina=TI&texto=docker para já abrir filtrada). */
(function () {
  'use strict';
  const Q = (window.Questoes = window.Questoes || {});
  const $ = (s) => document.querySelector(s);

  let atual = 'cronograma';
  const rolagem = { cronograma: 0, questoes: 0 };   // lembra onde você estava em cada tela

  function parametrosDoHash() {
    const h = location.hash || '';
    if (!h.startsWith('#questoes')) return null;
    const i = h.indexOf('?');
    return new URLSearchParams(i >= 0 ? h.slice(i + 1) : '');
  }

  function mostrarVista(v, params) {
    if (v !== atual) rolagem[atual] = window.scrollY;
    const ehQuestoes = v === 'questoes';
    $('#vista-cronograma').hidden = ehQuestoes;
    $('#vista-questoes').hidden = !ehQuestoes;
    document.querySelectorAll('#vistas button[data-vista]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.vista === v)));
    if (ehQuestoes) {
      if (!location.hash.startsWith('#questoes')) history.replaceState(null, '', '#questoes');
      Q.interface.iniciar(params);
    } else if (location.hash.startsWith('#questoes')) history.replaceState(null, '', location.pathname + location.search);
    if (v !== atual) window.scrollTo(0, rolagem[v] || 0);
    atual = v;
  }

  document.querySelectorAll('#vistas button[data-vista]').forEach((b) => b.addEventListener('click', () => mostrarVista(b.dataset.vista)));
  window.addEventListener('hashchange', () => {
    const p = parametrosDoHash();
    if (p) mostrarVista('questoes', p);
    else if (atual === 'questoes') mostrarVista('cronograma');
  });
  const inicial = parametrosDoHash();
  if (inicial) mostrarVista('questoes', inicial);
})();
