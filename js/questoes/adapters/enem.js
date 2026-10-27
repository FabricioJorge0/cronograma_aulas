/* Adaptador ENEM (dataset maritaca-ai/enem, licença Apache-2.0; provas do INEP).
 * Converte um registro do .jsonl para o formato único de questão.
 * Só entram Linguagens (questões 6 a 45, que são de Português/interpretação) e Ciências Humanas (46 a 90).
 * As questões 1 a 5 são de língua estrangeira; de 91 em diante são Natureza e Matemática, fora do edital. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else {
    raiz.Questoes = raiz.Questoes || {};
    raiz.Questoes.adaptadores = raiz.Questoes.adaptadores || {};
    raiz.Questoes.adaptadores.enem = fabrica();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MARCA = '[[placeholder]]';

  /** Troca cada marcador de imagem pela descrição em texto, na ordem. Devolve null se faltar descrição. */
  function comDescricoes(texto, descricoes) {
    let i = 0;
    let faltou = false;
    const saida = texto.split(MARCA).reduce((acc, parte, k) => {
      if (k === 0) return parte;
      const d = descricoes[i++];
      if (!d) faltou = true;
      return acc + '\n[' + String(d || '').trim() + ']\n' + parte;
    }, '');
    return faltou ? null : saida;
  }

  /** bruto: { id: "questao_07", exam: "2023", question, alternatives[], label, description[] } */
  function normalizar(bruto) {
    const n = parseInt(String(bruto.id).replace(/\D/g, ''), 10);
    if (!(n >= 6 && n <= 90)) return null;
    if (!/^[A-E]$/.test(bruto.label)) return null;              // descarta "Anulado"
    const desc = Array.isArray(bruto.description) ? bruto.description : [];
    const enun = comDescricoes(String(bruto.question || ''), desc);
    if (enun == null) return null;
    const letras = ['A', 'B', 'C', 'D', 'E'];
    const alternativas = (bruto.alternatives || []).slice(0, 5).map((t, k) => ({ letra: letras[k], texto: String(t).trim() }));
    // alternativa vazia ou que ainda seria uma imagem sem descrição: a questão não dá para responder em texto
    if (alternativas.length !== 5 || alternativas.some((a) => !a.texto || a.texto.includes(MARCA))) return null;
    const portugues = n <= 45;
    return {
      id: 'enem-' + bruto.exam + '-q' + String(n).padStart(3, '0'),
      enunciado: enun.replace(/^#{1,6}\s*/gm, '').trim(),
      alternativas,
      gabarito: bruto.label,
      comentario: '',
      tipo: 'multipla_escolha',
      banca: 'INEP', ano: Number(bruto.exam), orgao: 'ENEM', cargo: null,
      disciplina: portugues ? 'Português' : 'Humanas (ENEM)',
      assunto: portugues ? 'Interpretação e linguagens (ENEM)' : 'Ciências Humanas (ENEM)',
      tags: ['enem', 'enem-' + bruto.exam],
      dificuldade: null,
      fonte: 'ENEM ' + bruto.exam + ' (INEP) via maritaca-ai/enem, licença Apache-2.0',
      urlOriginal: 'https://huggingface.co/datasets/maritaca-ai/enem',
      geradaPorIA: false
    };
  }

  return { id: 'enem', nome: 'ENEM (maritaca-ai)', normalizar };
});
