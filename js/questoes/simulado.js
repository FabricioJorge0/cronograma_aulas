/* Lógica do modo simulado: sorteio, progresso salvo (localStorage) e correção. A tela fica em interface.js. */
(function () {
  'use strict';
  const Q = (window.Questoes = window.Questoes || {});

  const CHAVE = 'cronograma-simulado-v1';

  function carregar() {
    try { return JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { return null; }
  }
  function salvar(s) {
    try { localStorage.setItem(CHAVE, JSON.stringify(s)); } catch (e) { /* sem armazenamento: o simulado segue só em memória */ }
  }
  function descartar() {
    try { localStorage.removeItem(CHAVE); } catch (e) { /* nada */ }
  }

  /** Cria um simulado novo: sorteia "qtd" questões do conjunto "pool". limiteMin = 0 significa sem limite de tempo. */
  function criar(pool, qtd, limiteMin) {
    const semente = Math.floor(Math.random() * 1e9);
    const ids = Q.filtro.ordenar(pool, semente).slice(0, qtd).map((q) => q.id);
    return { id: Date.now(), ids, respostas: {}, inicio: Date.now(), limiteMin: limiteMin || 0, pos: 0 };
  }

  /** Corrige o simulado. Questão em branco conta como não acertada. */
  function corrigir(s, porId) {
    const itens = [];
    const porTema = new Map();
    let acertos = 0, branco = 0;
    s.ids.forEach((id) => {
      const q = porId.get(id);
      if (!q) return;
      const escolhida = s.respostas[id] || null;
      const correta = escolhida === q.gabarito;
      if (!escolhida) branco++;
      if (correta) acertos++;
      itens.push({ q, escolhida, correta });
      const chave = q.disciplina + ' / ' + q.assunto;
      const x = porTema.get(chave) || { n: 0, ac: 0 };
      x.n++; if (correta) x.ac++;
      porTema.set(chave, x);
    });
    return { itens, porTema, acertos, branco, total: itens.length };
  }

  Q.simulado = { carregar, salvar, descartar, criar, corrigir };
})();
