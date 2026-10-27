/* Estatísticas do histórico de respostas: por disciplina, por tema e por dia. Só cálculo, sem interface. */
(function () {
  'use strict';
  const Q = (window.Questoes = window.Questoes || {});

  const chaveDia = (ts) => {
    const d = new Date(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };

  /** respostas: lista do histórico; porId: Map id -> questão (respostas de questões que saíram do banco são ignoradas). */
  function calcular(respostas, porId) {
    const r = { tentativas: 0, acertos: 0, unicas: new Set(), porDisciplina: new Map(), porAssunto: new Map(), porDia: new Map() };
    const soma = (mapa, chave, ok) => {
      const x = mapa.get(chave) || { n: 0, ac: 0 };
      x.n++; if (ok) x.ac++;
      mapa.set(chave, x);
    };
    respostas.forEach((a) => {
      const q = porId.get(a.questaoId);
      if (!q) return;
      r.tentativas++;
      if (a.correta) r.acertos++;
      r.unicas.add(a.questaoId);
      soma(r.porDisciplina, q.disciplina, a.correta);
      soma(r.porAssunto, q.disciplina + ' / ' + q.assunto, a.correta);
      soma(r.porDia, chaveDia(a.ts), a.correta);
    });
    return r;
  }

  /** Os últimos "n" dias (inclusive hoje), mesmo os sem resposta, do mais antigo para o mais recente. */
  function ultimosDias(porDia, n) {
    const saida = [];
    const hoje = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - i);
      const k = chaveDia(d.getTime());
      const x = porDia.get(k) || { n: 0, ac: 0 };
      saida.push({ dia: k, rotulo: String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'), n: x.n, ac: x.ac });
    }
    return saida;
  }

  const pct = (ac, n) => (n ? Math.round((100 * ac) / n) : 0);

  Q.estatisticas = { calcular, ultimosDias, pct, chaveDia };
})();
