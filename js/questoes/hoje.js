/* Monta o conjunto "10 questões do dia": pega os temas das aulas de TI do dia (data/mapa-temas.json) e sorteia questões
 * revezando entre os temas. Prefere as que você ainda não respondeu e depois as que errou. Sem servidor, sem IA. */
(function () {
  'use strict';
  const Q = (window.Questoes = window.Questoes || {});
  const F = () => Q.filtro;

  /** temas: lista de itens do mapa (assunto, tags, rel, rotulo) das aulas de TI do dia.
   *  Devolve { ids, avisos }. "semente" faz o sorteio ser sempre o mesmo para o mesmo dia. */
  function montar(temas, lista, ctx, semente, n) {
    n = n || 10;
    const avisos = [];
    const ehTI = (q) => q.disciplina === 'TI';
    const prioridade = (q) => { const r = ctx.ultima.get(q.id); return !r ? 0 : (!r.correta ? 1 : 2); };
    // embaralha de forma estável e põe antes as não respondidas, depois as erradas, depois as já acertadas
    const ordena = (arr) => F().ordenar(arr, semente).sort((a, b) => prioridade(a) - prioridade(b));

    // um tema por (assunto + tags): aulas parecidas do mesmo dia não pesam em dobro
    const vistos = new Set();
    const unicos = temas.filter((t) => { const k = (t.assunto || '') + '#' + (t.tags || []).join('|'); if (vistos.has(k)) return false; vistos.add(k); return true; });

    const semQuestao = [];
    const filas = unicos.map((t) => {
      const texto = (t.tags || []).join('|');
      const exato = (t.assunto || texto) ? lista.filter((q) => ehTI(q) && (!t.assunto || q.assunto === t.assunto) && (!texto || F().combinaTexto(q, texto))) : [];
      const doAssunto = t.assunto ? lista.filter((q) => ehTI(q) && q.assunto === t.assunto) : [];
      const proximo = t.rel && t.rel.disciplina === 'TI' ? lista.filter((q) => ehTI(q) && (!t.rel.assunto || q.assunto === t.rel.assunto)) : [];
      if (!exato.length && !doAssunto.length && !proximo.length) semQuestao.push(t.rotulo);
      return { niveis: [ordena(exato), ordena(doAssunto), ordena(proximo)], pos: [0, 0, 0] };
    });

    const ids = [];
    const usados = new Set();
    const proxima = (f) => {
      for (let k = 0; k < f.niveis.length; k++) {
        while (f.pos[k] < f.niveis[k].length) { const q = f.niveis[k][f.pos[k]++]; if (!usados.has(q.id)) return q; }
      }
      return null;
    };
    let andou = true;
    while (ids.length < n && andou) {      // revezamento: uma questão de cada tema por rodada
      andou = false;
      for (const f of filas) {
        if (ids.length >= n) break;
        const q = proxima(f);
        if (q) { usados.add(q.id); ids.push(q.id); andou = true; }
      }
    }

    if (!unicos.length) avisos.push('Não encontrei aulas de TI neste dia; montei o conjunto com TI em geral.');
    else if (semQuestao.length) avisos.push('Ainda não há questões de: ' + semQuestao.join(', ') + '.');
    if (ids.length < n) {                   // completa com TI em geral para sempre ter o conjunto cheio
      const falta = n - ids.length;
      ordena(lista.filter((q) => ehTI(q) && !usados.has(q.id))).slice(0, falta).forEach((q) => { usados.add(q.id); ids.push(q.id); });
      if (unicos.length) avisos.push('Completei com questões de TI em geral.');
    }
    return { ids, avisos };
  }

  Q.hoje = { montar };
})();
