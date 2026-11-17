/* Regras para mover aulas entre os dias do cronograma. Funciona no navegador (window.Redistribuir) e no Node
 * (require), e é usado pelo site e pelo script que gera o cronograma original.
 *
 * Ideias principais:
 *  - O cronograma original (data/cronograma.json) nunca é alterado pelo site. As mudanças ficam em "posicoes":
 *    { idDoItem: 'AAAA-MM-DD' } e são aplicadas sobre o original por aplicar().
 *  - Um dia só muda de formato se alguma aula entrou ou saiu dele. Nos dias mexidos, cada aula vira um bloco
 *    e os blocos de questões e revisão (que não se movem) ficam no fim.
 *  - planejar() distribui as aulas pendentes pelos dias úteis, na ordem de estudo, sem repetir a mesma matéria
 *    no mesmo dia (3 aulas por dia, ou 4 em alguns dias quando não couber). */
(function (raiz) {
  'use strict';

  const CATS_AULA = ['TI', 'Gerais', 'Básicos', 'Resumo'];       // entram na redistribuição automática
  const CATS_MOVEIS = CATS_AULA.concat(['Redação']);             // podem ser arrastadas
  const ROTULO = { 'TI': 'TI', 'Gerais': 'Gerais', 'Básicos': 'Básicos', 'Resumo': 'Resumo', 'Redação': 'Redação' };
  const MAX_AULAS_DIA = 5;

  const ehAula = (i) => CATS_AULA.includes(i.categoria);
  const ehMovel = (i) => CATS_MOVEIS.includes(i.categoria);
  const diaUtil = (data) => { const w = new Date(data + 'T12:00:00').getDay(); return w >= 1 && w <= 5; };
  // matérias que nunca ficam no mesmo dia (contam como uma só na hora de distribuir)
  const GRUPOS = { 'Português': 'Português/História', 'História de MT': 'Português/História' };
  const materia = (i) => { const m = i.subarea || String(i.titulo || '').split(':')[0]; return GRUPOS[m] || m; };
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const grupo = (i) => (i.categoria === 'TI' || i.categoria === 'Resumo' ? 0 : (i.categoria === 'Redação' ? 2 : 1));

  /** Lista plana: { item, data, ordem } na ordem em que aparecem no cronograma. */
  function listarItens(semanas) {
    const out = [];
    semanas.forEach((s) => s.dias.forEach((d) => (d.blocos || []).forEach((b) => b.itens.forEach((item) => {
      out.push({ item, data: d.data, ordem: out.length });
    }))));
    return out;
  }

  /** Monta de novo os blocos de um dia: uma aula por bloco, e os blocos fixos (questões, revisão) no fim. */
  function reconstruirDia(dia, extras, ordemBase) {
    const moveis = [], fixos = [];
    (dia.blocos || []).forEach((b) => {
      if (b.itens.some(ehMovel)) b.itens.forEach((i) => (ehMovel(i) ? moveis : fixos).push(i));
      else fixos.push(b);
    });
    const itensMoveis = moveis.concat(extras)
      .sort((a, b) => grupo(a) - grupo(b) || (ordemBase.get(a.id) - ordemBase.get(b.id)));
    // 'fixos' mistura itens soltos (de blocos mistos, raro) e blocos inteiros; trata os dois casos
    const blocosFixos = fixos.filter((x) => x.itens);
    const soltos = fixos.filter((x) => !x.itens);
    const blocos = [];
    itensMoveis.forEach((i) => blocos.push({ nome: 'Bloco (' + (ROTULO[i.categoria] || i.categoria) + ')', minutos: i.duracaoMin || 0, itens: [i] }));
    blocosFixos.forEach((b) => blocos.push(b));
    soltos.forEach((i) => blocos.push({ nome: 'Bloco (Outros)', minutos: i.duracaoMin || 0, itens: [i] }));
    blocos.forEach((b, n) => {
      const sufixo = (b.nome.match(/\(.*\)\s*$/) || [''])[0];
      b.nome = 'Bloco ' + (n + 1) + (sufixo ? ' ' + sufixo : '');
    });
    dia.blocos = blocos;
    if (!blocos.length) { if (dia.tipo === 'estudo' && dia._tipoOriginal) dia.tipo = dia._tipoOriginal; }
    else if (dia.tipo === 'descanso') { dia._tipoOriginal = 'descanso'; dia.tipo = 'estudo'; }
    return dia;
  }

  /** Aplica "posicoes" ({ id: data }) sobre o cronograma original e devolve uma cópia nova das semanas. */
  function aplicar(base, posicoes) {
    const semanas = copia(base);
    const pos = posicoes || {};
    const dias = new Map();
    semanas.forEach((s) => s.dias.forEach((d) => dias.set(d.data, d)));
    const ordemBase = new Map(listarItens(semanas).map((x) => [x.item.id, x.ordem]));
    const entram = new Map();       // data -> itens que chegam
    const tocados = new Set();

    listarItens(semanas).forEach(({ item, data }) => {
      const alvo = pos[item.id];
      if (!alvo || alvo === data || !ehMovel(item)) return;
      const destino = dias.get(alvo);
      if (!destino || destino.tipo === 'prova') return;
      const origem = dias.get(data);
      origem.blocos.forEach((b) => { b.itens = b.itens.filter((i) => i.id !== item.id); });
      origem.blocos = origem.blocos.filter((b) => b.itens.length);
      if (!entram.has(alvo)) entram.set(alvo, []);
      entram.get(alvo).push(item);
      tocados.add(data); tocados.add(alvo);
    });
    tocados.forEach((data) => reconstruirDia(dias.get(data), entram.get(data) || [], ordemBase));
    return semanas;
  }

  /** Posições (só as que diferem do original) de um cronograma já modificado. */
  function diferencas(base, atual) {
    const dataBase = new Map(listarItens(base).map((x) => [x.item.id, x.data]));
    const pos = {};
    listarItens(atual).forEach(({ item, data }) => { if (dataBase.has(item.id) && dataBase.get(item.id) !== data) pos[item.id] = data; });
    return pos;
  }

  /** Decide em que dia cada aula pendente deve ficar.
   *  Regras: nunca duas da mesma matéria no mesmo dia, ordem de estudo preservada dentro de cada matéria.
   *  Só os dias úteis, com 3 aulas por dia; se não couber, alguns dias passam a ter 4 (espalhados, sem sábados).
   *  Os sábados só entram se nem 4 por dia bastar. Se ainda assim não couber (muito atraso), TODAS as aulas são
   *  colocadas mesmo assim, e o resultado avisa o que precisou ceder (dias com mais de 4 aulas ou matéria repetida).
   *  opcoes: { semanas (cronograma atual), base (original), feitos ({id:true}), hoje ('AAAA-MM-DD') }
   *  Devolve { atribuicao: {id: data}, avisos: [..], dias, aulas, maximo (aulas no dia mais cheio), repetidos (dias com matéria repetida) }. */
  function planejar(opcoes) {
    const { semanas, base, feitos, hoje } = opcoes;
    const f = feitos || {};
    const todos = listarItens(semanas);
    const ultimaAula = listarItens(base).filter((x) => ehAula(x.item)).map((x) => x.data).sort().pop();
    const vazio = (aviso) => ({ atribuicao: {}, avisos: [aviso], dias: 0, aulas: 0, maximo: 0, repetidos: 0 });
    if (!ultimaAula) return vazio('Não há aulas no cronograma.');

    const naFaixa = semanas.flatMap((s) => s.dias).filter((d) => d.tipo === 'estudo' && d.data >= hoje && d.data <= ultimaAula);
    const uteis = naFaixa.filter((d) => diaUtil(d.data)).map((d) => d.data);
    const sabados = naFaixa.filter((d) => new Date(d.data + 'T12:00:00').getDay() === 6).map((d) => d.data);
    if (!uteis.length) return vazio('Não há mais dias de estudo para distribuir as aulas.');

    // aulas pendentes viram a fila; as já feitas, de hoje em diante, ficam onde estão
    const fila = todos.filter((x) => ehAula(x.item) && !f[x.item.id]);
    const feitasPorDia = new Map();
    todos.forEach((x) => { if (ehAula(x.item) && f[x.item.id] && x.data >= hoje) { if (!feitasPorDia.has(x.data)) feitasPorDia.set(x.data, []); feitasPorDia.get(x.data).push(x.item); } });
    const feitasEm = (d) => feitasPorDia.get(d) || [];

    // capacidade de cada dia (menos as aulas já feitas): 3; se não couber, 4; só então os sábados
    const LIMITE = 3, LIMITE_FOLGA = 4;
    let usar = uteis.slice();
    const capDe = (d, lim) => Math.max(0, lim - feitasEm(d).length);
    const capTotal = (lista, lim) => lista.reduce((a, d) => a + capDe(d, lim), 0);
    let limite = LIMITE;
    if (capTotal(usar, limite) < fila.length) limite = LIMITE_FOLGA;
    if (capTotal(usar, limite) < fila.length && sabados.length) usar = uteis.concat(sabados).sort();
    while (capTotal(usar, limite) < fila.length && limite < MAX_AULAS_DIA) limite++;
    const slots = usar;

    const carga = new Map(slots.map((d) => [d, feitasEm(d).length]));
    const materiasDia = new Map(slots.map((d) => [d, new Set(feitasEm(d).map(materia))]));
    const ultimaDe = new Map();                // matéria -> última data em que foi colocada
    const atribuicao = {};
    const repetidosEm = new Set();

    // uma fila por matéria, para nunca inverter a ordem de estudo dentro da mesma matéria
    const porMateria = new Map();
    fila.forEach((x) => { const m = materia(x.item); if (!porMateria.has(m)) porMateria.set(m, []); porMateria.get(m).push(x); });
    const restante = (m) => (porMateria.get(m) || []).length;
    const cabecas = () => [...porMateria.values()].filter((q) => q.length).map((q) => q[0]).sort((a, b) => a.ordem - b.ordem);

    let faltam = fila.length;
    const total = fila.length, capInicial = Math.max(1, capTotal(slots, limite));
    let capAcumulada = 0;                      // para repartir os dias de 4 aulas de forma uniforme ao longo do período
    slots.forEach((data, idx) => {
      const resto = slots.slice(idx);
      const capHoje = capDe(data, limite);
      if (capHoje <= 0) return;
      const naDia = materiasDia.get(data);
      const diasLivresPara = (m) => resto.filter((d) => !materiasDia.get(d).has(m) && capDe(d, limite) > 0).length;
      // quantas aulas pôr hoje: acompanha a proporção total/capacidade, sem passar da capacidade do dia
      capAcumulada += capHoje;
      const desejado = Math.round(total * capAcumulada / capInicial);
      const alvo = Math.max(0, Math.min(capHoje, desejado - (total - faltam)));
      let qtd = 0;
      const pegar = (x) => {
        const m = materia(x.item);
        porMateria.get(m).shift();
        atribuicao[x.item.id] = data;
        naDia.add(m); carga.set(data, carga.get(data) + 1); ultimaDe.set(m, data); qtd++; faltam--;
      };
      // matérias que precisam entrar hoje para sobrar um dia para cada aula delas
      cabecas().forEach((x) => {
        const m = materia(x.item);
        if (!naDia.has(m) && restante(m) >= diasLivresPara(m) && qtd < Math.min(capHoje, Math.max(alvo, 1))) pegar(x);
      });
      while (qtd < alvo) {
        const x = cabecas().find((c) => !naDia.has(materia(c.item)));
        if (!x) break;
        pegar(x);
      }
    });

    // sobras (matéria com mais aulas do que dias, ou sem lugar nos dias que restam): colocadas mesmo assim,
    // na ordem de estudo, preferindo dia sem a matéria e depois o menos cheio
    [...porMateria.values()].flat().sort((a, b) => a.ordem - b.ordem).forEach((x) => {
      const m = materia(x.item);
      const minimo = ultimaDe.get(m) || slots[0];
      const candidatos = slots.filter((d) => d >= minimo);
      const lista = candidatos.length ? candidatos : slots;
      let melhor = null, chave = null;
      lista.forEach((d) => {
        const cheio = carga.get(d) >= MAX_AULAS_DIA;     // dia já no limite: só conta a carga, para espalhar o excesso
        const k = cheio ? [1, 0, carga.get(d)] : [0, materiasDia.get(d).has(m) ? 1 : 0, carga.get(d)];
        if (!chave || k[0] < chave[0] || (k[0] === chave[0] && (k[1] < chave[1] || (k[1] === chave[1] && k[2] < chave[2])))) { melhor = d; chave = k; }
      });
      if (materiasDia.get(melhor).has(m)) repetidosEm.add(melhor);
      atribuicao[x.item.id] = melhor;
      materiasDia.get(melhor).add(m); carga.set(melhor, carga.get(melhor) + 1);
      if (!ultimaDe.get(m) || melhor > ultimaDe.get(m)) ultimaDe.set(m, melhor);
    });

    const maximo = Math.max(0, ...slots.map((d) => carga.get(d)));
    const avisos = [];
    if (maximo > LIMITE_FOLGA) avisos.push(`Não coube em ${LIMITE_FOLGA} aulas por dia: o dia mais cheio fica com ${maximo}.`);
    if (repetidosEm.size) avisos.push(`Em ${repetidosEm.size} dia(s) ficou mais de uma aula da mesma matéria, porque não sobram dias suficientes até o fim do plano.`);
    return { atribuicao, avisos, dias: slots.length, aulas: fila.length, maximo, repetidos: repetidosEm.size };
  }

  /** Confere se algum dia tem duas aulas da mesma matéria. Devolve [{ data, materia }]. */
  function conflitos(semanas) {
    const out = [];
    semanas.forEach((s) => s.dias.forEach((d) => {
      const vistas = new Set();
      (d.blocos || []).forEach((b) => b.itens.forEach((i) => {
        if (!ehAula(i)) return;
        const m = materia(i);
        if (vistas.has(m)) out.push({ data: d.data, materia: m }); else vistas.add(m);
      }));
    }));
    return out;
  }

  const api = { aplicar, planejar, diferencas, conflitos, ehMovel, ehAula, materia, diaUtil, listarItens };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.Redistribuir = api;
})(typeof window !== 'undefined' ? window : globalThis);
