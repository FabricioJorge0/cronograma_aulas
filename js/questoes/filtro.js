/* Filtros combináveis da aba Questões. Tudo em memória, sem servidor.
 * "ctx" traz o que o usuário já fez: { ultima: Map(idQuestão -> última resposta), estado: Map(idQuestão -> {favorita, nota, duvidosa}) } */
(function () {
  'use strict';
  const Q = (window.Questoes = window.Questoes || {});

  const ORDEM_DISCIPLINAS = ['TI', 'Português', 'Legislação', 'História de MT', 'Geografia de MT', 'Atualidades', 'Ética e Filosofia'];
  const semAcento = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  // texto de busca de cada questão, calculado uma vez
  const indice = new Map();
  function preparar(lista) {
    indice.clear();
    lista.forEach((q) => indice.set(q.id, semAcento([
      q.enunciado, q.assunto, q.disciplina, q.banca, q.orgao, q.cargo, (q.tags || []).join(' '),
      q.alternativas.map((a) => a.texto).join(' ')
    ].join(' '))));
  }

  // Palavras curtas (até 4 letras, como "sql") só valem no começo de uma palavra: assim "ip" não casa com "tipo".
  const regexCurta = new Map();
  function contem(alvo, p) {
    if (p.length > 4) return alvo.includes(p);
    if (!regexCurta.has(p)) regexCurta.set(p, new RegExp('(^|[^a-z0-9])' + p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')));
    return regexCurta.get(p).test(alvo);
  }
  /** Busca por texto: as palavras separadas por espaço precisam aparecer todas; "|" separa alternativas (um "ou"). */
  function casaTexto(alvo, texto) {
    const grupos = semAcento(texto).split('|').map((g) => g.split(/\s+/).filter(Boolean)).filter((g) => g.length);
    return !grupos.length || grupos.some((g) => g.every((p) => contem(alvo, p)));
  }
  const combinaTexto = (q, texto) => casaTexto(indice.get(q.id) || '', texto);

  const vazio = () => ({ disciplina: '', assunto: '', banca: '', ano: '', orgao: '', tipo: '', dificuldade: '', texto: '', status: '', origem: '' });
  const CAMPOS_LISTA = ['disciplina', 'assunto', 'banca', 'ano', 'orgao', 'tipo', 'dificuldade'];

  /** A questão passa no filtro? "ignorar" deixa de aplicar um campo (usado para montar as opções dele). */
  function passa(q, f, ctx, ignorar) {
    for (const c of CAMPOS_LISTA) {
      if (c !== ignorar && f[c] && String(q[c] == null ? '' : q[c]) !== f[c]) return false;
    }
    if (ignorar !== 'origem') {
      if (f.origem === 'aberto' && q.geradaPorIA) return false;
      if (f.origem === 'ia' && !q.geradaPorIA) return false;
    }
    if (ignorar !== 'status' && f.status) {
      const r = ctx.ultima.get(q.id);
      const e = ctx.estado.get(q.id) || {};
      if (f.status === 'nao-respondidas' && r) return false;
      if (f.status === 'respondidas' && !r) return false;
      if (f.status === 'erradas' && !(r && !r.correta)) return false;
      if (f.status === 'favoritas' && !e.favorita) return false;
      if (f.status === 'duvidosas' && !e.duvidosa) return false;
    }
    if (f.texto && !combinaTexto(q, f.texto)) return false;
    return true;
  }

  const aplicar = (lista, f, ctx) => lista.filter((q) => passa(q, f, ctx, null));

  /** Opções de um campo, respeitando os demais filtros (por isso a lista de assuntos acompanha a disciplina). */
  function opcoes(lista, f, ctx, campo) {
    const cont = new Map();
    lista.forEach((q) => {
      if (!passa(q, f, ctx, campo)) return;
      const v = q[campo];
      if (v == null || v === '') return;
      cont.set(String(v), (cont.get(String(v)) || 0) + 1);
    });
    const itens = Array.from(cont, ([valor, n]) => ({ valor, n }));
    if (campo === 'disciplina') {
      const pos = (v) => { const i = ORDEM_DISCIPLINAS.indexOf(v); return i < 0 ? 99 : i; };
      itens.sort((a, b) => pos(a.valor) - pos(b.valor) || a.valor.localeCompare(b.valor, 'pt'));
    } else if (campo === 'ano') itens.sort((a, b) => Number(b.valor) - Number(a.valor));
    else itens.sort((a, b) => a.valor.localeCompare(b.valor, 'pt'));
    return itens;
  }

  /** Quantos filtros estão ligados (para o contador do botão "Filtros"). */
  const ativos = (f) => Object.keys(f).filter((k) => f[k]).length;

  /** Contagens fixas para os atalhos (caderno de erros, favoritas...). */
  function contarStatus(lista, ctx) {
    const c = { erradas: 0, favoritas: 0, respondidas: 0, duvidosas: 0 };
    lista.forEach((q) => {
      const r = ctx.ultima.get(q.id);
      const e = ctx.estado.get(q.id) || {};
      if (r) { c.respondidas++; if (!r.correta) c.erradas++; }
      if (e.favorita) c.favoritas++;
      if (e.duvidosa) c.duvidosas++;
    });
    return c;
  }

  /** Embaralha sempre do mesmo jeito para uma mesma "semente" (a ordem não muda ao rolar a página). */
  function ordenar(lista, semente) {
    const h = (s) => { let x = (semente | 0) ^ 0x9e3779b9; for (let i = 0; i < s.length; i++) { x = Math.imul(x ^ s.charCodeAt(i), 0x85ebca6b); x ^= x >>> 13; } return x >>> 0; };
    return lista.map((q) => [h(q.id), q]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  }

  Q.filtro = { vazio, preparar, passa, aplicar, opcoes, ativos, contarStatus, ordenar, semAcento, combinaTexto, ORDEM_DISCIPLINAS };
})();
