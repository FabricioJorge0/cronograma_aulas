/* Carrega o banco de questões: arquivos JSON do site -> cache no IndexedDB.
 * Se a rede ou o arquivo falhar, a aba continua funcionando com as questões já salvas neste aparelho.
 * Para somar outra fonte, basta criar mais um arquivo no mesmo formato e listá-lo em ARQUIVOS. */
(function () {
  'use strict';
  const Q = (window.Questoes = window.Questoes || {});

  // Cada arquivo tem { versao, questoes: [...] }. O de IA/manual é opcional (pode não existir).
  const ARQUIVOS = ['data/questoes.json', 'data/questoes-ia.json'];

  async function buscarArquivo(arq) {
    const r = await fetch(arq, { cache: 'no-cache' });   // revalida: só baixa de novo se mudou
    if (r.status === 404) return { ausente: true };
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  /** Devolve { lista, origem: 'rede'|'parcial'|'cache', aviso }. Lança 'sem-banco' se não houver nada nem em cache. */
  async function carregar() {
    const A = Q.armazenamento;
    await A.abrir();
    const meta = (await A.obter('meta', 'versoes')) || { chave: 'versoes', valor: {} };
    const vistas = meta.valor || {};
    const normalizar = Q.adaptadores.manual.normalizar;

    const trazidas = {};   // arquivo -> questões (já normalizadas)
    const novas = {};      // arquivo -> versão
    const falhas = [];
    for (const arq of ARQUIVOS) {
      try {
        const j = await buscarArquivo(arq);
        const lista = j.ausente ? [] : (j.questoes || []).map(normalizar).filter(Boolean);
        lista.forEach((q) => { q._arq = arq; });
        trazidas[arq] = lista;
        novas[arq] = j.ausente ? 'ausente' : String(j.versao || '0');
      } catch (e) { falhas.push(arq); }
    }

    const cacheadas = await A.todos('questoes');
    let lista = [];
    let origem = 'rede';
    let aviso = '';

    if (falhas.length === ARQUIVOS.length) {
      if (!cacheadas.length) throw new Error('sem-banco');
      lista = cacheadas;
      origem = 'cache';
      aviso = 'Sem conexão com o banco de questões: usando as questões já salvas neste aparelho.';
    } else {
      for (const arq of ARQUIVOS) {
        if (arq in trazidas) lista.push(...trazidas[arq]);
        else lista.push(...cacheadas.filter((q) => q._arq === arq));   // arquivo que falhou: usa o que estava no cache
      }
      if (falhas.length) { origem = 'parcial'; aviso = 'Parte do banco não pôde ser atualizada agora; usando o que já estava salvo.'; }
      const mudou = ARQUIVOS.some((a) => a in novas && vistas[a] !== novas[a]);
      if (mudou) {   // só regrava o cache quando o banco mudou
        await A.limpar('questoes');
        await A.gravarVarios('questoes', lista);
        await A.gravar('meta', { chave: 'versoes', valor: Object.assign({}, vistas, novas) });
      }
    }

    const unicas = new Map();                  // se um id aparecer duas vezes, vale o último
    lista.forEach((q) => unicas.set(q.id, q));
    return { lista: Array.from(unicas.values()), origem, aviso };
  }

  Q.banco = { ARQUIVOS, carregar };
})();
