/* Interface da aba Questões: praticar, simulado e estatísticas.
 * Tudo roda no navegador. Os dados vêm de banco.js (cache no IndexedDB) e o histórico fica em armazenamento.js. */
(function () {
  'use strict';
  const Q = (window.Questoes = window.Questoes || {});
  const A = () => Q.armazenamento;
  const F = () => Q.filtro;

  const $ = (sel, raiz) => (raiz || document).querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LOTE = 15;                       // quantas questões aparecem por vez (rolagem infinita)
  const raiz = () => $('#vista-questoes');
  const corpo = () => $('#q-corpo');

  // estado da tela
  const S = {
    iniciado: false, aba: 'praticar', filtro: null, semente: 1, filtrosAbertos: false,
    lista: [], porId: new Map(), origem: '', aviso: '',
    ctx: { ultima: new Map(), estado: new Map() }, respostas: [],
    refazendo: new Set(), resultado: [], mostrados: 0,
    sim: null, resultadoSim: null, timer: null, observador: null, debounce: null,
    rotuloTema: '', avisoTema: '',     // faixa "Tema da aula" quando a aba é aberta por um botão do cronograma
    conjunto: null,                    // modo "10 questões do dia": { data, ids, titulo, temas, avisos }
    simPre: null                       // valores que já vêm preenchidos no simulado (botão "Fazer o simulado")
  };

  const CHAVE_HOJE = 'cronograma-hoje-v1';     // conjuntos do dia já montados (assim não mudam ao recarregar)
  const lerHoje = () => { try { return JSON.parse(localStorage.getItem(CHAVE_HOJE)) || {}; } catch (e) { return {}; } };
  const salvarHoje = (m) => { try { localStorage.setItem(CHAVE_HOJE, JSON.stringify(m)); } catch (e) { /* sem armazenamento: vale só nesta sessão */ } };

  // ---------- carregamento ----------
  async function recarregarHistorico() {
    const [resp, est] = await Promise.all([A().todos('respostas'), A().todos('estado')]);
    resp.sort((a, b) => a.ts - b.ts);
    S.respostas = resp;
    S.ctx.ultima = new Map();
    resp.forEach((r) => S.ctx.ultima.set(r.questaoId, r));   // a tentativa mais recente vale como "estado" da questão
    S.ctx.estado = new Map(est.map((e) => [e.id, e]));
  }

  async function iniciar(params) {
    if (!S.iniciado) {
      raiz().innerHTML = '<p class="q-carregando">Carregando questões…</p>';
      try {
        await A().abrir();
        const banco = await Q.banco.carregar();
        S.lista = banco.lista; S.origem = banco.origem; S.aviso = banco.aviso;
        S.porId = new Map(S.lista.map((q) => [q.id, q]));
        F().preparar(S.lista);
        await recarregarHistorico();
        S.filtro = F().vazio();
        S.semente = Math.floor(Math.random() * 1e9);
        S.filtrosAbertos = window.innerWidth > 720;      // no celular o painel de filtros começa fechado
        S.iniciado = true;
        montarCasca();
      } catch (e) {
        raiz().innerHTML = `<div class="q-erro-carga"><p><strong>Não consegui carregar o banco de questões.</strong></p>
          <p>Se você abriu o site por duplo clique (arquivo local), o navegador bloqueia a leitura dos dados: use o endereço publicado ou rode um servidor local (veja o README).</p>
          <button type="button" id="q-tentar">Tentar de novo</button></div>`;
        const b = $('#q-tentar'); if (b) b.addEventListener('click', () => iniciar(params));
        return;
      }
    }
    if (params) aplicarParametros(params);
    mostrarAba(S.aba);
  }

  /** Aceita o que vem do endereço, usado pelos botões do cronograma:
   *  #questoes?disciplina=TI&assunto=DevOps&texto=docker|pod   filtros (tags separadas por "|" = "ou")
   *  &rotulo=Docker 1   nome da aula, mostrado na faixa de tema
   *  &rd=TI&ra=Segurança...   "tema próximo", usado se não houver questões do tema
   *  #questoes?hoje=2026-11-03    conjunto das 10 questões do dia
   *  #questoes?aba=simulado&disciplina=TI&qtd=40   simulado já preenchido */
  function aplicarParametros(params) {
    S.rotuloTema = ''; S.avisoTema = ''; S.conjunto = null; S.simPre = null;
    if (params.get('aba') === 'discursivas') {
      S.aba = 'discursivas';
      if (Q.discursivas && Q.discursivas.preSelecionar) Q.discursivas.preSelecionar(params.get('eixo'));
      return;
    }
    if (params.get('aba') === 'simulado') {
      S.aba = 'simulado';
      S.simPre = { disciplina: params.get('disciplina') || '', qtd: params.get('qtd') || '' };
      return;
    }
    if (params.get('hoje')) { montarConjuntoDoDia(params.get('hoje'), false); S.aba = 'praticar'; return; }

    const base = F().vazio();
    let achou = false;
    Object.keys(base).forEach((k) => { if (params.get(k)) { base[k] = params.get(k); achou = true; } });
    if (!achou && !params.get('rotulo')) return;
    S.aba = 'praticar';
    S.semente = Math.floor(Math.random() * 1e9);
    S.rotuloTema = params.get('rotulo') || '';

    // do mais específico para o mais amplo, parando no primeiro que tiver questões
    const nome = base.assunto || base.disciplina || 'este tema';
    const termo = base.texto ? base.texto.split('|')[0] : '';
    const tentativas = [{ f: base, aviso: '' }];
    if (base.assunto && base.texto) tentativas.push({ f: Object.assign({}, base, { texto: '' }), aviso: `Nenhuma questão cita «${termo}». Mostrando o assunto «${base.assunto}».` });
    if (params.get('rd')) {
      const rd = params.get('rd'), ra = params.get('ra') || '';
      tentativas.push({ f: Object.assign(F().vazio(), { disciplina: rd, assunto: ra, status: base.status }), aviso: `Ainda não há questões de «${nome}». Mostrando «${ra || rd}» como treino de um tema próximo.` });
    }
    for (const t of tentativas) {
      if (F().aplicar(S.lista, t.f, S.ctx).length) { S.filtro = t.f; S.avisoTema = t.aviso; return; }
    }
    S.filtro = base;
    S.avisoTema = base.status === 'erradas' ? 'Seu caderno de erros está vazio. Responda algumas questões: as que você errar aparecem aqui.'
      : `Ainda não há questões de «${nome}» no banco. Elas entram quando o banco do edital crescer.`;
  }

  // ---------- conjunto "10 questões do dia" ----------
  function montarConjuntoDoDia(data, novo) {
    const salvos = lerHoje();
    const temas = (window.Cronograma && window.Cronograma.temasDoDia(data)) || [];
    const assinatura = temas.map((t) => t.rotulo).join('|');          // muda quando as aulas do dia mudam de lugar
    let reg = !novo ? salvos[data] : null;
    if (reg && reg.assinatura !== undefined && reg.assinatura !== assinatura) reg = null;
    if (reg) reg.ids = (reg.ids || []).filter((id) => S.porId.has(id));
    if (!reg || !reg.ids.length) {
      const semente = novo ? Math.floor(Math.random() * 1e9) : Number(data.replace(/-/g, '')) || 1;
      reg = Q.hoje.montar(temas, S.lista, S.ctx, semente, 10);
      reg.assinatura = assinatura;
      salvos[data] = reg;
      salvarHoje(salvos);
    }
    const [, m, d] = data.split('-');
    S.conjunto = { data, ids: reg.ids, avisos: reg.avisos || [], temas: temas.map((t) => t.rotulo), titulo: `Questões do dia ${d}/${m}` };
  }

  function atualizarProgresso() {
    const el = $('#q-prog');
    if (!el || !S.conjunto) return;
    const ids = S.conjunto.ids;
    const feitas = ids.filter((id) => S.ctx.ultima.has(id));
    const acertos = feitas.filter((id) => S.ctx.ultima.get(id).correta).length;
    el.textContent = `${feitas.length} de ${ids.length} respondidas · ${acertos} acertos` + (feitas.length === ids.length ? ' · 🎉 conjunto concluído!' : '');
  }

  function viewConjunto() {
    const c = S.conjunto;
    corpo().innerHTML = `
      <section class="q-conjunto">
        <h3>🎯 ${esc(c.titulo)}</h3>
        <p class="q-sub">Temas das aulas do dia: ${c.temas.length ? c.temas.map(esc).join(' · ') : 'TI em geral'}</p>
        ${c.avisos.map((a) => `<p class="q-aviso">${esc(a)}</p>`).join('')}
        <p class="q-progresso" id="q-prog"></p>
        <div class="q-botoes"><button type="button" data-acao="conjunto-novo">🔄 Gerar outras 10</button>
          <button type="button" data-acao="conjunto-sair">Ver todas as questões</button></div>
      </section>
      <div id="q-lista"></div><div id="q-mais"></div>`;
    atualizarLista();
    atualizarProgresso();
  }

  function atualizarBannerTema() {
    const el = $('#q-tema');
    if (!el) return;
    el.innerHTML = (S.rotuloTema ? `<p class="q-tema-rotulo">📚 Tema da aula: <b>${esc(S.rotuloTema)}</b></p>` : '')
      + (S.avisoTema ? `<p class="q-aviso">${esc(S.avisoTema)}</p>` : '');
  }
  function limparTema() { S.rotuloTema = ''; S.avisoTema = ''; atualizarBannerTema(); }

  // ---------- estrutura geral ----------
  function montarCasca() {
    raiz().innerHTML = `
      <div class="q-abas" role="tablist" aria-label="Seções de questões">
        <button type="button" role="tab" data-acao="aba" data-aba="praticar">📝 Praticar</button>
        <button type="button" role="tab" data-acao="aba" data-aba="simulado">⏱️ Simulado</button>
        <button type="button" role="tab" data-acao="aba" data-aba="discursivas">✍️ Discursivas</button>
        <button type="button" role="tab" data-acao="aba" data-aba="stats">📊 Estatísticas</button>
      </div>
      <div id="q-aviso"></div>
      <div id="q-corpo"></div>`;
    ligarEventos();
    atualizarAviso();
  }

  function atualizarAviso() {
    const msgs = [];
    if (S.aviso) msgs.push(S.aviso);
    if (A().estaEmMemoria()) msgs.push('Seu navegador bloqueou o armazenamento local: o histórico não será guardado depois que você fechar a página.');
    $('#q-aviso').innerHTML = msgs.map((m) => `<p class="q-aviso">${esc(m)}</p>`).join('');
  }

  function mostrarAba(nome) {
    S.aba = nome;
    pararTimer();
    if (S.observador) { S.observador.disconnect(); S.observador = null; }
    raiz().querySelectorAll('.q-abas button').forEach((b) => {
      const sel = b.dataset.aba === nome;
      b.setAttribute('aria-selected', String(sel));
      if (sel && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    if (nome === 'praticar') viewPraticar();
    else if (nome === 'simulado') viewSimulado();
    else if (nome === 'discursivas' && Q.discursivas) Q.discursivas.render(corpo());
    else viewStats();
  }

  // ---------- cartão de questão ----------
  function htmlCartao(q, op) {
    op = op || {};
    const e = S.ctx.estado.get(q.id) || {};
    // resp: a resposta mostrada no cartão (null = ainda não respondida ou "refazendo")
    const resp = op.forcado ? { escolhida: op.escolhida || null }
      : (op.sim ? null : (S.refazendo.has(q.id) ? null : S.ctx.ultima.get(q.id) || null));
    const respondida = !!resp;

    const alts = q.alternativas.map((a) => {
      let cls = 'q-alt';
      if (op.sim) { if (op.escolhida === a.letra) cls += ' marcada'; }
      else if (respondida) {
        if (a.letra === q.gabarito) cls += ' certa';
        else if (a.letra === resp.escolhida) cls += ' errada';
      }
      return `<button type="button" class="${cls}" data-acao="${op.sim ? 'alt-sim' : 'alt'}" data-letra="${esc(a.letra)}"${respondida ? ' disabled' : ''}>
        <span class="q-letra">${esc(a.letra)}</span><span class="q-txt">${esc(a.texto)}</span></button>`;
    }).join('');

    let feedback = '';
    if (respondida && !op.sim) {
      const ok = resp.escolhida === q.gabarito;
      const veredito = !resp.escolhida ? `⚪ Em branco. Gabarito: ${esc(q.gabarito)}.`
        : ok ? '✅ Você acertou!' : `❌ Você marcou ${esc(resp.escolhida)}. Gabarito: ${esc(q.gabarito)}.`;
      feedback = `<div class="q-fb ${ok ? 'ok' : 'erro'}" role="status"><p class="q-veredito">${veredito}</p>
        ${q.comentario ? `<div class="q-coment"><strong>Comentário</strong><p>${esc(q.comentario)}</p></div>`
          : '<p class="q-sem-coment">Esta fonte não traz comentário.</p>'}</div>`;
    }

    const chips = [`<span class="q-chip disc">${esc(q.disciplina)}</span>`, `<span class="q-chip">${esc(q.assunto)}</span>`];
    if (q.banca) chips.push(`<span class="q-chip">${esc(q.banca)}${q.ano ? ' ' + esc(q.ano) : ''}</span>`);
    else if (q.ano) chips.push(`<span class="q-chip">${esc(q.ano)}</span>`);
    if (q.orgao) chips.push(`<span class="q-chip">${esc(q.orgao)}</span>`);
    if (q.cargo) chips.push(`<span class="q-chip">${esc(q.cargo)}</span>`);
    if (q.geradaPorIA) chips.push('<span class="q-chip ia" title="Gerada por IA: confira com o material oficial">🤖 Gerada por IA: confira com o material oficial</span>');

    const topo = op.sim || op.forcado ? '' : `<div class="q-acoes-topo">
        <button type="button" class="q-ico${e.duvidosa ? ' on' : ''}" data-acao="duv" aria-pressed="${!!e.duvidosa}" title="Marcar como duvidosa (gabarito ou texto estranho)">⚑</button>
        <button type="button" class="q-ico${e.favorita ? ' on' : ''}" data-acao="fav" aria-pressed="${!!e.favorita}" title="Favorita">${e.favorita ? '★' : '☆'}</button></div>`;

    const nota = op.sim || op.forcado ? '' : `<details class="q-nota-box"${e.nota ? ' open' : ''}><summary>📝 Minha anotação</summary>
        <textarea class="q-nota" rows="3" placeholder="Escreva um lembrete sobre esta questão…">${esc(e.nota || '')}</textarea></details>`;

    const rodape = `<footer class="q-rodape"><span class="q-fonte">${esc(q.fonte)}${q.urlOriginal ? ` · <a href="${esc(q.urlOriginal)}" target="_blank" rel="noopener">origem</a>` : ''}</span>
        ${respondida && !op.sim && !op.forcado ? '<button type="button" class="q-refazer" data-acao="refazer">↻ Refazer</button>' : ''}</footer>`;

    return `<article class="q-card" data-id="${esc(q.id)}">
      <header class="q-cab"><div class="q-chips">${chips.join('')}</div>${topo}</header>
      <div class="q-enun">${esc(q.enunciado)}</div>
      <div class="q-alts" role="group" aria-label="Alternativas">${alts}</div>
      ${feedback}${nota}${rodape}</article>`;
  }

  function substituirCartao(id) {
    const q = S.porId.get(id);
    const el = raiz().querySelector(`.q-card[data-id="${CSS.escape(id)}"]`);
    if (q && el) el.outerHTML = htmlCartao(q);
  }

  // ---------- aba Praticar ----------
  function seletor(campo, rotulo) {
    return `<label class="q-campo" data-campo="${campo}"><span>${rotulo}</span><select data-filtro="${campo}"></select></label>`;
  }

  function viewPraticar() {
    if (S.conjunto) return viewConjunto();
    corpo().innerHTML = `
      <div id="q-tema"></div>
      <section class="q-filtros">
        <details id="q-det"${S.filtrosAbertos ? ' open' : ''}>
          <summary>🔎 Filtros <span id="q-nfiltros" class="q-badge"></span></summary>
          <div class="q-grade-filtros">
            ${seletor('disciplina', 'Disciplina')}${seletor('assunto', 'Tema / assunto')}${seletor('banca', 'Banca')}
            ${seletor('ano', 'Ano')}${seletor('orgao', 'Órgão')}${seletor('tipo', 'Tipo')}${seletor('dificuldade', 'Dificuldade')}
            <label class="q-campo"><span>Status</span><select data-filtro="status">
              <option value="">Todos</option><option value="nao-respondidas">Não respondidas</option><option value="respondidas">Respondidas</option>
              <option value="erradas">Erradas (caderno de erros)</option><option value="favoritas">Favoritas</option><option value="duvidosas">Marcadas como duvidosas</option></select></label>
            <label class="q-campo"><span>Origem</span><select data-filtro="origem">
              <option value="">Todas</option><option value="aberto">Banco aberto</option><option value="ia">Gerada por IA</option></select></label>
            <label class="q-campo q-largo"><span>Buscar no texto</span>
              <input type="search" data-filtro="texto" placeholder="ex.: criptografia (use | para &quot;ou&quot;)" value="${esc(S.filtro.texto)}"></label>
          </div>
        </details>
        <div class="q-atalhos" id="q-atalhos"></div>
        <div class="q-resumo"><strong id="q-total"></strong>
          <span class="q-botoes"><button type="button" data-acao="embaralhar">🔀 Embaralhar</button>
          <button type="button" data-acao="limpar-filtros">Limpar filtros</button></span></div>
      </section>
      <div id="q-lista"></div><div id="q-mais"></div>`;
    $('select[data-filtro="status"]').value = S.filtro.status;
    $('select[data-filtro="origem"]').value = S.filtro.origem;
    atualizarBannerTema();
    atualizarOpcoes();
    atualizarAtalhos();
    atualizarLista();
  }

  /** Recalcula as opções de cada filtro (com contagem) respeitando os outros filtros. */
  function atualizarOpcoes() {
    const campos = ['disciplina', 'assunto', 'banca', 'ano', 'orgao', 'tipo', 'dificuldade'];
    const rotuloTipo = { multipla_escolha: 'Múltipla escolha', certo_errado: 'Certo ou errado' };
    let opcoes = {};
    for (let volta = 0; volta < 3; volta++) {       // se um filtro some das opções, zera e recalcula os dependentes
      let mudou = false;
      campos.forEach((c) => {
        opcoes[c] = F().opcoes(S.lista, S.filtro, S.ctx, c);
        if (S.filtro[c] && !opcoes[c].some((o) => o.valor === S.filtro[c])) { S.filtro[c] = ''; mudou = true; }
      });
      if (!mudou) break;
    }
    campos.forEach((c) => {
      const sel = $(`select[data-filtro="${c}"]`);
      if (!sel) return;
      sel.closest('.q-campo').hidden = opcoes[c].length === 0 && !S.filtro[c];   // campo sem dados no banco fica oculto
      sel.innerHTML = '<option value="">Todos</option>' + opcoes[c].map((o) =>
        `<option value="${esc(o.valor)}">${esc(c === 'tipo' ? rotuloTipo[o.valor] || o.valor : o.valor)} (${o.n})</option>`).join('');
      sel.value = S.filtro[c];
    });
  }

  function atualizarAtalhos() {
    const c = F().contarStatus(S.lista, S.ctx);
    const el = $('#q-atalhos');
    if (!el) return;
    const btn = (status, rotulo, n) => `<button type="button" class="q-atalho${S.filtro.status === status ? ' on' : ''}" data-acao="atalho" data-status="${status}">${rotulo} <b>${n}</b></button>`;
    el.innerHTML = btn('erradas', '📕 Caderno de erros', c.erradas) + btn('favoritas', '⭐ Favoritas', c.favoritas)
      + (c.duvidosas ? btn('duvidosas', '⚑ Duvidosas', c.duvidosas) : '') + btn('nao-respondidas', '🆕 Não respondidas', S.lista.length - c.respondidas);
  }

  function atualizarLista() {
    S.resultado = S.conjunto ? S.conjunto.ids.map((id) => S.porId.get(id)).filter(Boolean)
      : F().ordenar(F().aplicar(S.lista, S.filtro, S.ctx), S.semente);
    const n = S.resultado.length;
    const total = $('#q-total');
    if (total) total.textContent = n + (n === 1 ? ' questão' : ' questões');
    const nf = F().ativos(S.filtro);
    const badge = $('#q-nfiltros');
    if (badge) badge.textContent = nf ? nf + ' ativo' + (nf > 1 ? 's' : '') : '';
    S.mostrados = 0;
    $('#q-lista').innerHTML = '';
    if (S.observador) S.observador.disconnect();
    if (!n) {
      $('#q-lista').innerHTML = '<p class="q-vazio">Nenhuma questão com esses filtros. Tente limpar alguns deles.</p>';
      $('#q-mais').innerHTML = '';
      return;
    }
    mostrarMais();
    if ('IntersectionObserver' in window) {
      S.observador = new IntersectionObserver((es) => { if (es[0].isIntersecting) mostrarMais(); }, { rootMargin: '500px' });
      S.observador.observe($('#q-mais'));
    }
  }

  /** Rolagem infinita: acrescenta o próximo lote de cartões. */
  function mostrarMais() {
    const lista = $('#q-lista');
    if (!lista || S.mostrados >= S.resultado.length) return;
    const prox = S.resultado.slice(S.mostrados, S.mostrados + LOTE);
    lista.insertAdjacentHTML('beforeend', prox.map((q) => htmlCartao(q)).join(''));
    S.mostrados += prox.length;
    const resta = S.resultado.length - S.mostrados;
    $('#q-mais').innerHTML = resta > 0 ? `<button type="button" class="q-mais" data-acao="mais">Carregar mais (${resta} restantes)</button>` : '<p class="q-fim">Fim da lista.</p>';
    requestAnimationFrame(() => {      // se ainda sobrou espaço na tela, continua carregando
      const m = $('#q-mais');
      if (resta > 0 && m && m.getBoundingClientRect().top < window.innerHeight + 400) mostrarMais();
    });
  }

  async function responder(id, letra) {
    const q = S.porId.get(id);
    if (!q) return;
    const r = { questaoId: id, escolhida: letra, correta: letra === q.gabarito, ts: Date.now(), origem: 'pratica' };
    await A().adicionarResposta(r);
    S.respostas.push(r);
    S.ctx.ultima.set(id, r);
    S.refazendo.delete(id);
    substituirCartao(id);
    atualizarAtalhos();
    atualizarProgresso();
  }

  async function alternarEstado(id, campo) {
    const e = Object.assign({ id, favorita: false, duvidosa: false, nota: '' }, S.ctx.estado.get(id));
    e[campo] = !e[campo];
    await A().gravar('estado', e);
    S.ctx.estado.set(id, e);
    substituirCartao(id);
    atualizarAtalhos();
  }

  async function salvarNota(id, texto) {
    const e = Object.assign({ id, favorita: false, duvidosa: false, nota: '' }, S.ctx.estado.get(id));
    if ((e.nota || '') === texto) return;
    e.nota = texto;
    await A().gravar('estado', e);
    S.ctx.estado.set(id, e);
  }

  // ---------- aba Simulado ----------
  function nomeTema(chave) { return chave.replace(' / ', ' · '); }

  function viewSimulado() {
    if (S.resultadoSim) return viewResultadoSim();
    const salvo = Q.simulado.carregar();
    if (salvo && salvo.ids && salvo.ids.length) {
      const feitas = Object.keys(salvo.respostas || {}).length;
      corpo().innerHTML = `<section class="q-painel"><h3>Simulado em andamento</h3>
        <p>${salvo.ids.length} questões, ${feitas} respondidas. Iniciado em ${new Date(salvo.inicio).toLocaleString('pt-BR')}.</p>
        <div class="q-botoes"><button type="button" class="q-primario" data-acao="sim-continuar">Continuar</button>
        <button type="button" data-acao="sim-descartar">Descartar</button></div></section>`;
      return;
    }
    const discs = F().opcoes(S.lista, F().vazio(), S.ctx, 'disciplina');
    const temIA = S.lista.some((q) => q.geradaPorIA);
    corpo().innerHTML = `<section class="q-painel"><h3>Novo simulado</h3>
      <p class="q-sub">Correção só no final, com cronômetro e relatório por tema.</p>
      <div class="q-grade-filtros">
        <label class="q-campo"><span>Disciplina</span><select id="sim-disc">
          <option value="">Todas (mista)</option><option value="__gerais">Gerais e básicos (tudo, menos TI)</option>
          ${discs.map((o) => `<option value="${esc(o.valor)}">${esc(o.valor)} (${o.n})</option>`).join('')}</select></label>
        <label class="q-campo"><span>Quantidade</span><input id="sim-qtd" type="number" min="5" max="100" value="20" inputmode="numeric"></label>
        <label class="q-campo"><span>Tempo limite (min, 0 = sem limite)</span><input id="sim-lim" type="number" min="0" max="300" value="0" inputmode="numeric"></label>
        <label class="q-campo"><span>Origem</span><select id="sim-orig"><option value="">Todas</option><option value="aberto">Banco aberto</option>${temIA ? '<option value="ia">Gerada por IA</option>' : ''}</select></label>
        <label class="q-campo q-largo q-chk"><input id="sim-novas" type="checkbox"> <span>Só questões que ainda não respondi</span></label>
      </div>
      <p id="sim-msg" class="q-aviso" hidden></p>
      <div class="q-botoes"><button type="button" class="q-primario" data-acao="sim-iniciar">Começar simulado</button></div></section>`;
    if (S.simPre) {       // veio do botão "Fazer o simulado" do cronograma: já preenche disciplina e quantidade
      const sel = $('#sim-disc');
      if (S.simPre.disciplina && Array.from(sel.options).some((o) => o.value === S.simPre.disciplina)) sel.value = S.simPre.disciplina;
      if (S.simPre.qtd) $('#sim-qtd').value = S.simPre.qtd;
      S.simPre = null;
    }
  }

  function iniciarSimulado() {
    const disc = $('#sim-disc').value;
    const qtd = Math.max(5, Math.min(100, parseInt($('#sim-qtd').value, 10) || 20));
    const lim = Math.max(0, parseInt($('#sim-lim').value, 10) || 0);
    const orig = $('#sim-orig').value;
    const soNovas = $('#sim-novas').checked;
    const pool = S.lista.filter((q) => {
      if (disc === '__gerais' ? q.disciplina === 'TI' : (disc && q.disciplina !== disc)) return false;
      if (orig === 'aberto' && q.geradaPorIA) return false;
      if (orig === 'ia' && !q.geradaPorIA) return false;
      if (soNovas && S.ctx.ultima.has(q.id)) return false;
      return true;
    });
    const msg = $('#sim-msg');
    if (!pool.length) { msg.hidden = false; msg.textContent = 'Não há questões com essas escolhas. Tente outra disciplina ou desmarque "só as que ainda não respondi".'; return; }
    if (pool.length < qtd) { msg.hidden = false; msg.textContent = `Só há ${pool.length} questões com essas escolhas; o simulado terá ${pool.length}.`; }
    S.sim = Q.simulado.criar(pool, qtd, lim);
    Q.simulado.salvar(S.sim);
    S.resultadoSim = null;
    renderSim();
  }

  function renderSim() {
    const s = S.sim;
    const id = s.ids[s.pos];
    const q = S.porId.get(id);
    corpo().innerHTML = `
      <div class="q-sim-topo"><span class="q-tempo" id="q-tempo">--:--</span><span>Questão ${s.pos + 1} de ${s.ids.length}</span>
        <button type="button" class="q-btn-fim" data-acao="sim-fim">Finalizar</button></div>
      <div class="q-sim-grade">${s.ids.map((x, i) => `<button type="button" data-acao="sim-ir" data-pos="${i}" class="${i === s.pos ? 'atual' : ''}${s.respostas[x] ? ' feita' : ''}">${i + 1}</button>`).join('')}</div>
      ${htmlCartao(q, { sim: true, escolhida: s.respostas[id] || null })}
      <div class="q-sim-nav"><button type="button" data-acao="sim-ant"${s.pos === 0 ? ' disabled' : ''}>← Anterior</button>
        <button type="button" data-acao="sim-prox"${s.pos === s.ids.length - 1 ? ' disabled' : ''}>Próxima →</button></div>`;
    iniciarTimer();
  }

  const fmt = (ms) => {
    const t = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  };

  function iniciarTimer() {
    pararTimer();
    const tick = () => {
      const s = S.sim; const el = $('#q-tempo');
      if (!s || !el) return pararTimer();
      const gasto = Date.now() - s.inicio;
      if (s.limiteMin > 0) {
        const resta = s.limiteMin * 60000 - gasto;
        if (resta <= 0) { finalizar(true); return; }
        el.textContent = '⏳ ' + fmt(resta);
      } else el.textContent = '⏱️ ' + fmt(gasto);
    };
    tick();
    S.timer = setInterval(tick, 1000);
  }
  function pararTimer() { if (S.timer) { clearInterval(S.timer); S.timer = null; } }

  async function finalizar(auto) {
    const s = S.sim;
    if (!s) return;
    const branco = s.ids.filter((id) => !s.respostas[id]).length;
    if (!auto && branco && !confirm(`Você deixou ${branco} questão(ões) em branco. Finalizar mesmo assim?`)) return;
    pararTimer();
    const res = Q.simulado.corrigir(s, S.porId);
    const agora = Date.now();
    for (const it of res.itens) {     // cada resposta entra no histórico (e nas estatísticas)
      if (!it.escolhida) continue;
      const r = { questaoId: it.q.id, escolhida: it.escolhida, correta: it.correta, ts: agora, origem: 'simulado', simuladoId: s.id };
      await A().adicionarResposta(r);
      S.respostas.push(r);
      S.ctx.ultima.set(it.q.id, r);
    }
    Q.simulado.descartar();
    S.resultadoSim = { res, duracaoMs: agora - s.inicio, limiteMin: s.limiteMin };
    S.sim = null;
    viewResultadoSim();
  }

  function linhaBarra(nome, ac, n) {
    const p = Q.estatisticas.pct(ac, n);
    const nivel = p >= 70 ? 'alto' : p >= 50 ? 'medio' : 'baixo';
    return `<div class="q-linha"><span class="q-nome">${esc(nome)}</span><div class="q-trilho"><div class="q-preench ${nivel}" style="width:${p}%"></div></div><span class="q-valor">${ac}/${n} · ${p}%</span></div>`;
  }

  function viewResultadoSim() {
    const { res, duracaoMs } = S.resultadoSim;
    const p = Q.estatisticas.pct(res.acertos, res.total);
    const temas = Array.from(res.porTema, ([k, v]) => ({ k, ...v })).sort((a, b) => a.ac / a.n - b.ac / b.n);
    const erradas = res.itens.filter((i) => !i.correta);
    const certas = res.itens.filter((i) => i.correta);
    corpo().innerHTML = `<section class="q-painel"><h3>Resultado do simulado</h3>
      <p class="q-nota-final"><b>${res.acertos}</b> de ${res.total} (${p}%) · ${res.branco} em branco · tempo ${fmt(duracaoMs)}</p>
      <h4>Relatório por tema</h4>${temas.map((t) => linhaBarra(nomeTema(t.k), t.ac, t.n)).join('')}
      <div class="q-botoes"><button type="button" class="q-primario" data-acao="sim-novo">Novo simulado</button>
        <button type="button" data-acao="sim-ver-erros">Ver meu caderno de erros</button></div></section>
      <h4 class="q-titulo-sec">Erradas ou em branco (${erradas.length})</h4>
      ${erradas.map((i) => htmlCartao(i.q, { forcado: true, escolhida: i.escolhida })).join('') || '<p class="q-vazio">Nenhuma. Parabéns!</p>'}
      <details class="q-certas"><summary>Ver as ${certas.length} certas</summary>${certas.map((i) => htmlCartao(i.q, { forcado: true, escolhida: i.escolhida })).join('')}</details>`;
  }

  // ---------- aba Estatísticas ----------
  function viewStats() {
    const est = Q.estatisticas.calcular(S.respostas, S.porId);
    const dias = Q.estatisticas.ultimosDias(est.porDia, 14);
    const maxN = Math.max(1, ...dias.map((d) => d.n));
    const disc = Array.from(est.porDisciplina, ([k, v]) => ({ k, ...v })).sort((a, b) => b.n - a.n);
    const temas = Array.from(est.porAssunto, ([k, v]) => ({ k, ...v })).sort((a, b) => a.ac / a.n - b.ac / b.n || b.n - a.n);
    const fracos = temas.filter((t) => t.n >= 3).slice(0, 8);
    const c = F().contarStatus(S.lista, S.ctx);

    corpo().innerHTML = `
      <section class="q-painel"><h3>Seu desempenho</h3>
        <div class="q-cartoes">
          <div><b>${est.unicas.size}</b><span>questões respondidas</span></div>
          <div><b>${est.tentativas}</b><span>tentativas</span></div>
          <div><b>${Q.estatisticas.pct(est.acertos, est.tentativas)}%</b><span>de acerto</span></div>
          <div><b>${c.erradas}</b><span>no caderno de erros</span></div>
        </div></section>
      ${est.tentativas ? `
      <section class="q-painel"><h3>Por disciplina</h3>${disc.map((d) => linhaBarra(d.k, d.ac, d.n)).join('')}</section>
      <section class="q-painel"><h3>Temas para reforçar</h3>
        ${fracos.length ? fracos.map((t) => linhaBarra(nomeTema(t.k), t.ac, t.n)).join('') : '<p class="q-sub">Responda pelo menos 3 questões de um mesmo tema para ele aparecer aqui.</p>'}
        <details><summary>Todos os temas (${temas.length})</summary>${temas.map((t) => linhaBarra(nomeTema(t.k), t.ac, t.n)).join('')}</details></section>
      <section class="q-painel"><h3>Últimos 14 dias</h3>
        <div class="q-dias">${dias.map((d) => {
          const p = Q.estatisticas.pct(d.ac, d.n);
          const nivel = !d.n ? 'zero' : p >= 70 ? 'alto' : p >= 50 ? 'medio' : 'baixo';
          return `<div class="q-dia" title="${d.rotulo}: ${d.ac}/${d.n}"><span class="q-num">${d.n || ''}</span><div class="q-coluna"><div class="q-barra ${nivel}" style="height:${d.n ? Math.max(6, Math.round(100 * d.n / maxN)) : 2}%"></div></div><span class="q-rot">${d.rotulo.slice(0, 2)}</span></div>`;
        }).join('')}</div>
        <p class="q-sub">Altura = quantas questões você respondeu. Cor = % de acerto (verde ≥ 70, amarelo ≥ 50).</p></section>`
      : '<section class="q-painel"><p class="q-sub">Ainda não há respostas. Vá em Praticar e responda algumas questões.</p></section>'}
      <section class="q-painel"><h3>Backup do histórico</h3>
        <p class="q-sub">Seu histórico fica só neste navegador. Exporte de vez em quando para não perder.</p>
        <div class="q-botoes"><button type="button" data-acao="exportar">⬇️ Exportar</button><button type="button" data-acao="importar">⬆️ Importar</button>
          <button type="button" class="q-perigo" data-acao="apagar">Apagar histórico</button></div>
        <input type="file" id="q-arquivo" accept="application/json,.json" hidden></section>
      <section class="q-painel"><h3>Fontes e licenças</h3>
        <p class="q-sub">As questões do banco aberto vêm do <a href="https://huggingface.co/datasets/openai/MMMLU" target="_blank" rel="noopener">MMMLU PT-BR</a>
          (OpenAI, licença MIT, tradução de provas universitárias) e do <a href="https://huggingface.co/datasets/maritaca-ai/enem" target="_blank" rel="noopener">ENEM 2022 a 2024</a>
          (INEP, via maritaca-ai/enem, licença Apache-2.0). Não são questões de concurso: servem para treinar raciocínio e interpretação.
          Questões marcadas como "Gerada por IA" devem ser conferidas com o material oficial.</p></section>`;
  }

  function baixar(nome, texto) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    a.download = nome;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function exportar() {
    const respostas = S.respostas.map((r) => { const c = Object.assign({}, r); delete c.n; return c; });
    const discursivas = Q.discursivas && Q.discursivas.lerHistorico ? Q.discursivas.lerHistorico() : [];
    baixar('questoes-historico.json', JSON.stringify({ versao: 2, exportadoEm: new Date().toISOString(), respostas, estado: Array.from(S.ctx.estado.values()), discursivas }, null, 1));
  }

  async function importar(arquivo) {
    try {
      const obj = JSON.parse(await arquivo.text());
      if (!Array.isArray(obj.respostas) || !Array.isArray(obj.estado)) throw new Error('formato inválido');
      const existentes = new Set(S.respostas.map((r) => r.questaoId + '|' + r.ts));
      let novas = 0;
      for (const r of obj.respostas) {
        if (!r || !r.questaoId || typeof r.ts !== 'number' || typeof r.correta !== 'boolean' || existentes.has(r.questaoId + '|' + r.ts)) continue;
        await A().adicionarResposta({ questaoId: String(r.questaoId), escolhida: r.escolhida || null, correta: r.correta, ts: r.ts, origem: r.origem || 'pratica', simuladoId: r.simuladoId });
        novas++;
      }
      for (const e of obj.estado) {
        if (!e || !e.id) continue;
        const l = S.ctx.estado.get(e.id) || { id: e.id, favorita: false, duvidosa: false, nota: '' };
        await A().gravar('estado', { id: e.id, favorita: !!(l.favorita || e.favorita), duvidosa: !!(l.duvidosa || e.duvidosa), nota: l.nota || e.nota || '' });
      }
      if (Array.isArray(obj.discursivas) && Q.discursivas && Q.discursivas.importarLista) {
        Q.discursivas.importarLista(obj.discursivas);
      }
      await recarregarHistorico();
      alert('Histórico importado: ' + novas + ' respostas novas.');
      mostrarAba(S.aba);
    } catch (err) { alert('Arquivo inválido: ' + err.message); }
  }

  // ---------- eventos (um único ouvinte para a seção inteira) ----------
  function ligarEventos() {
    const sec = raiz();
    const cartaoId = (el) => { const c = el.closest('.q-card'); return c ? c.dataset.id : null; };

    sec.addEventListener('click', async (ev) => {
      const el = ev.target.closest('[data-acao]');
      if (!el) return;
      const acao = el.dataset.acao;
      if (acao === 'aba') return mostrarAba(el.dataset.aba);
      if (acao === 'alt') return responder(cartaoId(el), el.dataset.letra);
      if (acao === 'fav') return alternarEstado(cartaoId(el), 'favorita');
      if (acao === 'duv') return alternarEstado(cartaoId(el), 'duvidosa');
      if (acao === 'refazer') { S.refazendo.add(cartaoId(el)); return substituirCartao(cartaoId(el)); }
      if (acao === 'mais') return mostrarMais();
      if (acao === 'embaralhar') { S.semente = Math.floor(Math.random() * 1e9); return atualizarLista(); }
      if (acao === 'limpar-filtros') { S.filtro = F().vazio(); S.rotuloTema = ''; S.avisoTema = ''; viewPraticar(); return; }
      if (acao === 'atalho') { S.rotuloTema = ''; S.avisoTema = ''; S.filtro.status = S.filtro.status === el.dataset.status ? '' : el.dataset.status; return viewPraticar(); }
      if (acao === 'conjunto-novo') { montarConjuntoDoDia(S.conjunto.data, true); return viewPraticar(); }
      if (acao === 'conjunto-sair') { S.conjunto = null; return viewPraticar(); }
      if (acao === 'sim-iniciar') return iniciarSimulado();
      if (acao === 'sim-continuar') { S.sim = Q.simulado.carregar(); return renderSim(); }
      if (acao === 'sim-descartar') { if (confirm('Descartar o simulado em andamento?')) { Q.simulado.descartar(); viewSimulado(); } return; }
      if (acao === 'alt-sim') { S.sim.respostas[S.sim.ids[S.sim.pos]] = el.dataset.letra; Q.simulado.salvar(S.sim); return renderSim(); }
      if (acao === 'sim-ant') { S.sim.pos = Math.max(0, S.sim.pos - 1); Q.simulado.salvar(S.sim); return renderSim(); }
      if (acao === 'sim-prox') { S.sim.pos = Math.min(S.sim.ids.length - 1, S.sim.pos + 1); Q.simulado.salvar(S.sim); return renderSim(); }
      if (acao === 'sim-ir') { S.sim.pos = Number(el.dataset.pos); Q.simulado.salvar(S.sim); return renderSim(); }
      if (acao === 'sim-fim') return finalizar(false);
      if (acao === 'sim-novo') { S.resultadoSim = null; return viewSimulado(); }
      if (acao === 'sim-ver-erros') { S.filtro = F().vazio(); S.filtro.status = 'erradas'; S.resultadoSim = null; return mostrarAba('praticar'); }
      if (acao === 'exportar') return exportar();
      if (acao === 'importar') return $('#q-arquivo').click();
      if (acao === 'apagar') {
        if (!confirm('Apagar todo o histórico de respostas, favoritas, anotações e discursivas? Isso não pode ser desfeito (exporte antes, se quiser).')) return;
        await A().limpar('respostas'); await A().limpar('estado'); if (Q.discursivas && Q.discursivas.limparHistorico) Q.discursivas.limparHistorico(); Q.simulado.descartar();
        S.refazendo.clear(); S.resultadoSim = null; S.sim = null;
        await recarregarHistorico();
        return mostrarAba(S.aba);
      }
    });

    sec.addEventListener('change', (ev) => {
      const el = ev.target;
      if (el.id === 'q-arquivo' && el.files[0]) { importar(el.files[0]); el.value = ''; return; }
      if (el.matches('select[data-filtro]')) { limparTema(); S.filtro[el.dataset.filtro] = el.value; atualizarOpcoes(); atualizarAtalhos(); atualizarLista(); }
    });

    sec.addEventListener('input', (ev) => {
      const el = ev.target;
      if (el.matches('input[data-filtro="texto"]')) {
        clearTimeout(S.debounce);
        S.debounce = setTimeout(() => { limparTema(); S.filtro.texto = el.value.trim(); atualizarOpcoes(); atualizarLista(); }, 250);
      }
    });

    // "toggle" não borbulha: captura para lembrar se o painel de filtros está aberto ou fechado
    sec.addEventListener('toggle', (ev) => { if (ev.target.id === 'q-det') S.filtrosAbertos = ev.target.open; }, true);

    sec.addEventListener('focusout', (ev) => {       // salva a anotação ao sair do campo
      const el = ev.target;
      if (el.classList && el.classList.contains('q-nota')) salvarNota(cartaoId(el), el.value.trim());
    });
  }

  Q.interface = { iniciar };
})();
