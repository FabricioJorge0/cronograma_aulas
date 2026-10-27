/* Adaptador "manual": para questões que você (ou um amigo) escreve direto no formato único, em data/questoes-ia.json.
 * Ele só completa os campos que faltarem e recusa questões sem enunciado, alternativas ou gabarito válidos. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else {
    raiz.Questoes = raiz.Questoes || {};
    raiz.Questoes.adaptadores = raiz.Questoes.adaptadores || {};
    raiz.Questoes.adaptadores.manual = fabrica();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function normalizar(q) {
    if (!q || !q.id || !q.enunciado || !Array.isArray(q.alternativas) || q.alternativas.length < 2) return null;
    const alternativas = q.alternativas.map((a) => ({ letra: String(a.letra).trim().toUpperCase(), texto: String(a.texto || '').trim() }));
    const gabarito = String(q.gabarito || '').trim().toUpperCase();
    if (!alternativas.some((a) => a.letra === gabarito)) return null;
    return {
      id: String(q.id),
      enunciado: String(q.enunciado).trim(),
      alternativas,
      gabarito,
      comentario: q.comentario || '',
      tipo: q.tipo === 'certo_errado' ? 'certo_errado' : 'multipla_escolha',
      banca: q.banca || null, ano: q.ano || null, orgao: q.orgao || null, cargo: q.cargo || null,
      disciplina: q.disciplina || 'Outras',
      assunto: q.assunto || 'Geral',
      tags: Array.isArray(q.tags) ? q.tags : [],
      dificuldade: q.dificuldade || null,
      fonte: q.fonte || 'Banco local',
      urlOriginal: q.urlOriginal || '',
      geradaPorIA: !!q.geradaPorIA
    };
  }

  return { id: 'manual', nome: 'Banco local (manual / IA)', normalizar };
});
