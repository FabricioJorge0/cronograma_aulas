/* Cronograma SEMA-MT — JavaScript puro, sem dependências.
 * Os dados vêm de data/cronograma.json (ou de data/cronograma.js ao abrir por duplo clique).
 * O progresso (checkboxes) fica no localStorage do navegador, e também as mudanças de dia das aulas (js/redistribuir.js). */
(function () {
  'use strict';

  const CHAVE = 'cronograma-sema-mt-v1';
  const CHAVE_POS = 'cronograma-sema-mt-posicoes-v1';   // aulas que mudaram de dia: { idDoItem: 'AAAA-MM-DD' }

  // Categorias: classe CSS do selo, ícone e rótulo exibido.
  const CATS = {
    'TI':                 { css: 'ti',       icone: '💻', rotulo: 'TI' },
    'Gerais':             { css: 'gerais',   icone: '🏛️', rotulo: 'Gerais' },
    'Básicos':            { css: 'basicos',  icone: '📖', rotulo: 'Básicos' },
    'Redação':            { css: 'redacao',  icone: '✍️', rotulo: 'Redação' },
    'Questões e Revisão': { css: 'questoes', icone: '📝', rotulo: 'Questões' },
    'Resumo':             { css: 'resumo',   icone: '✱',  rotulo: 'Resumo ✱' }
  };
  const MESES = { '10': 'Outubro', '11': 'Novembro', '12': 'Dezembro' };
  const DIAS_SEMANA = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

  let base = null;                       // cronograma original, como veio do JSON (nunca é alterado)
  let posicoes = {};                     // mudanças feitas por você sobre o original
  let dados = null;                      // o que aparece na tela: original + mudanças
  let feitos = {};                       // { idDoItem: true }
  let mesAtivo = '';                     // "2026-10"
  const abertas = new Set();             // semanas abertas
  const filtro = { cats: new Set(), sub: '', pend: false };
  let destaqueData = '';                 // dia destacado ao abrir
  let mapa = {};                         // data/mapa-temas.json: id do item -> tema (botões "Praticar questões")

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- datas e formatação ----------
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmtCurta = (s) => { const [, m, d] = s.split('-'); return Number(d) + '/' + Number(m); };
  const hojeStr = () => {
    const t = new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  };
  const horas = (min) => {
    const h = Math.floor(min / 60), m = min % 60;
    if (!h) return m + ' min';
    return m ? h + 'h' + String(m).padStart(2, '0') : h + 'h';
  };

  // ---------- acesso aos dados ----------
  const itensDoDia = (dia) => dia.blocos.flatMap((b) => b.itens);
  const todosDias = () => dados.semanas.flatMap((s) => s.dias);
  const minutos = (itens) => itens.reduce((a, i) => a + (i.duracaoMin || 0), 0);
  const contaFeitos = (itens) => itens.filter((i) => feitos[i.id]).length;

  // ---------- armazenamento ----------
  function carregarProgresso() {
    try { feitos = JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (e) { feitos = {}; }
  }
  function salvarProgresso() {
    try { localStorage.setItem(CHAVE, JSON.stringify(feitos)); } catch (e) { /* sem storage: segue só em memória */ }
  }

  const redistribuir = () => window.Redistribuir;
  function carregarPosicoes() {
    try { const p = JSON.parse(localStorage.getItem(CHAVE_POS)); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; } catch (e) { return {}; }
  }
  function salvarPosicoes() {
    try {
      if (Object.keys(posicoes).length) localStorage.setItem(CHAVE_POS, JSON.stringify(posicoes)); else localStorage.removeItem(CHAVE_POS);
    } catch (e) { /* sem storage: as mudanças valem só até fechar a página */ }
  }
  /** Descarta mudanças salvas que não fazem mais sentido (aula ou dia que não existem no original atual). */
  function limparPosicoes(p) {
    const R = redistribuir(); if (!R) return {};
    const itens = new Map(R.listarItens(base.semanas).map((x) => [x.item.id, x]));
    const dias = new Map(base.semanas.flatMap((s) => s.dias).map((d) => [d.data, d]));
    const out = {};
    Object.keys(p).forEach((id) => {
      const x = itens.get(id), d = dias.get(p[id]);
      if (x && d && d.tipo !== 'prova' && R.ehMovel(x.item) && p[id] !== x.data) out[id] = p[id];
    });
    return out;
  }
  function recalcular() {
    const R = redistribuir();
    dados = { meta: base.meta, semanas: R ? R.aplicar(base.semanas, posicoes) : base.semanas };
  }
  const dataOriginal = () => new Map(redistribuir().listarItens(base.semanas).map((x) => [x.item.id, x.data]));

  // ---------- filtros ----------
  const filtrando = () => filtro.cats.size > 0 || filtro.sub !== '' || filtro.pend;
  const passa = (i) =>
    (!filtro.cats.size || filtro.cats.has(i.categoria)) &&
    (!filtro.sub || i.subarea === filtro.sub) &&
    (!filtro.pend || !feitos[i.id]);

  // ---------- HTML ----------
  // Dois ícones por aula: Gran Cursos (campo "url") e YouTube (campo "youtube").
  // O YouTube é uma aula relacionada ao tema, não a mesma aula do Gran (que é conteúdo pago).
  const ICONE_GRAN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3 1 9l11 6 9-4.9V17h2V9L12 3zM5 13.2v3.6c0 1.7 3.1 3.2 7 3.2s7-1.5 7-3.2v-3.6l-7 3.8-7-3.8z"/></svg>';
  const ICONE_YT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2C.5 9.1.5 12 .5 12s0 2.9.5 4.8a3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-4.8.5-4.8s0-2.9-.5-4.8zM9.8 15.2V8.8l5.6 3.2-5.6 3.2z"/></svg>';
  function htmlLinks(i) {
    const gran = /^https?:\/\//i.test(i.url || '');
    const yt = /^https?:\/\//i.test(i.youtube || '');
    if (!gran && !yt) return '';
    const ehBusca = yt && i.youtube.includes('/results');
    return `<div class="links">
      ${gran ? `<a class="lk lk-gran" href="${esc(i.url)}" target="_blank" rel="noopener" title="Abrir a aula no Gran Cursos (precisa de acesso ao curso)" aria-label="Abrir a aula no Gran Cursos">${ICONE_GRAN}</a>` : ''}
      ${yt ? `<a class="lk lk-yt" href="${esc(i.youtube)}" target="_blank" rel="noopener" title="${ehBusca ? 'Buscar esta aula no YouTube' : 'Ver aula relacionada no YouTube'}" aria-label="${ehBusca ? 'Buscar esta aula no YouTube' : 'Ver aula relacionada no YouTube'}">${ICONE_YT}</a>` : ''}
    </div>`;
  }

  // Botões que levam à aba Questões. O tema de cada item vem de data/mapa-temas.json (gerado por scripts/gerar-mapa-temas.js).
  function linkQuestoes(t) {
    const p = new URLSearchParams();
    if (t.rotulo) p.set('rotulo', t.rotulo);
    ['disciplina', 'assunto', 'status'].forEach((k) => { if (t[k]) p.set(k, t[k]); });
    if (t.tags && t.tags.length) p.set('texto', t.tags.join('|'));
    if (t.rel) { p.set('rd', t.rel.disciplina); if (t.rel.assunto) p.set('ra', t.rel.assunto); }
    return '#questoes?' + p.toString();
  }

  function htmlPraticar(i, data) {
    if (i.categoria === 'Redação') {
      return '<a class="praticar" href="#questoes?aba=discursivas" title="Praticar questão discursiva inédita com correção por IA">✍️ Simulador discursivo</a>';
    }
    const t = mapa[i.id];
    if (!t) return '';
    if (t.acao === 'hoje') {
      return `<a class="praticar hoje" href="#questoes?hoje=${esc(data)}">🎯 Gerar as 10 questões de hoje</a>`
        + '<a class="praticar" href="#questoes?status=erradas&rotulo=Caderno%20de%20erros">📕 Caderno de erros</a>';
    }
    if (t.acao === 'simulado') return `<a class="praticar" href="#questoes?aba=simulado&disciplina=${encodeURIComponent(t.disciplina)}&qtd=${t.qtd}">⏱️ Fazer o simulado</a>`;
    if (t.nivel === 'nenhum') return '<span class="praticar vazio" title="O banco ainda não tem questões deste tema">📝 Sem questões ainda</span>';
    if (t.status) return `<a class="praticar" href="${esc(linkQuestoes(t))}">📕 Abrir o caderno de erros</a>`;
    const aprox = t.nivel === 'assunto' || t.nivel === 'proximo';
    const dica = t.nivel === 'assunto' ? 'Não há questões que citem este tema; abre o assunto geral'
      : t.nivel === 'proximo' ? 'Não há questões deste assunto; abre um tema próximo como treino' : 'Questões deste tema';
    return `<a class="praticar${aprox ? ' aprox' : ''}" href="${esc(linkQuestoes(t))}" title="${esc(dica)}">📝 Praticar questões${t.qtd ? ' (' + t.qtd + ')' : ''}</a>`;
  }

  /** Itens de TI de um dia que têm tema no mapa: usado pelo botão "10 questões do dia" na aba Questões. */
  function temasDoDia(data) {
    const dia = todosDias().find((d) => d.data === data);
    if (!dia) return [];
    return itensDoDia(dia).map((i) => (mapa[i.id] ? Object.assign({}, mapa[i.id], { rotulo: i.titulo }) : null))
      .filter((t) => t && !t.acao && !t.status && t.disciplina === 'TI');
  }

  function htmlItem(i, data) {
    const c = CATS[i.categoria] || { css: '', icone: '', rotulo: i.categoria };
    const ok = /^https?:\/\//i.test(i.url || '');
    const titulo = ok
      ? `<a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.titulo)}</a>`
      : `<label for="cb-${esc(i.id)}">${esc(i.titulo)}</label>`;
    const movel = redistribuir() && redistribuir().ehMovel(i);
    return `<li class="item ${c.css}${feitos[i.id] ? ' feito' : ''}${movel ? ' movel' : ''}" data-id="${esc(i.id)}">
      <input type="checkbox" id="cb-${esc(i.id)}" data-id="${esc(i.id)}"${feitos[i.id] ? ' checked' : ''}>
      <div class="item-info">
        <div class="titulo">${titulo}</div>
        <div class="meta">
          <span class="selo ${c.css}">${c.icone} ${esc(c.rotulo)}</span>
          ${i.subarea ? `<span>${esc(i.subarea)}</span>` : ''}
          ${i.duracaoMin ? `<span>~${i.duracaoMin} min</span>` : ''}
          ${htmlPraticar(i, data)}
          ${movel ? `<button type="button" class="mover" data-mover="${esc(i.id)}" title="Mover esta aula para outro dia (ou segure e arraste)" aria-label="Mover ${esc(i.titulo)} para outro dia">⇄ Mover</button>` : ''}
        </div>
        ${i.obs ? `<div class="obs">${esc(i.obs)}</div>` : ''}
      </div>
      ${htmlLinks(i)}</li>`;
  }

  function htmlDia(dia) {
    const d = parse(dia.data);
    const ehDestaque = dia.data === destaqueData;
    const rotuloDestaque = dia.data === hojeStr() ? 'Hoje' : 'Início';
    const tag = ehDestaque ? `<span class="tag-hoje">${rotuloDestaque}</span>` : '';
    const cab = `<span class="dia-data">${fmtCurta(dia.data)}<span class="dia-sem">${DIAS_SEMANA[d.getDay()]}</span>${tag}</span>`;

    if (dia.tipo === 'descanso' || dia.tipo === 'prova') {
      if (filtrando()) return '';
      if (dia.tipo === 'descanso') {
        return `<article class="dia descanso${ehDestaque ? ' hoje' : ''}" id="dia-${dia.data}"><div class="dia-topo">${cab}</div><p class="descanso-txt">😴 Descanso</p></article>`;
      }
      return `<article class="dia prova${ehDestaque ? ' hoje' : ''}" id="dia-${dia.data}"><div class="dia-topo" style="justify-content:center">${cab}</div>
        <p class="prova-grande">🎯 DIA DA PROVA</p><p class="obs-dia">${esc(dia.obs || '')}</p></article>`;
    }

    const todos = itensDoDia(dia);
    const blocos = dia.blocos
      .map((b) => ({ b, its: b.itens.filter(passa) }))
      .filter((x) => x.its.length);
    if (filtrando() && !blocos.length) return '';

    const corpo = blocos.map(({ b, its }) =>
      `<section class="bloco"><h4>${esc(b.nome)}${b.minutos ? ' · ' + b.minutos + ' min' : ''}</h4><ul>${its.map((x) => htmlItem(x, dia.data)).join('')}</ul></section>`
    ).join('') || '<p class="descanso-txt sem-aulas">Sem aulas neste dia. Arraste uma aula para cá.</p>';
    return `<article class="dia${ehDestaque ? ' hoje' : ''}" id="dia-${dia.data}">
      <div class="dia-topo">${cab}
        <span class="dia-meta">${horas(minutos(todos))} · <span data-dp="${dia.data}">${contaFeitos(todos)}/${todos.length}</span></span></div>
      ${dia.obs ? `<p class="obs-dia">${esc(dia.obs)}</p>` : ''}
      ${corpo}</article>`;
  }

  function htmlSemana(s, mes) {
    const diasMes = s.dias.filter((d) => d.data.startsWith(mes));
    if (!diasMes.length) return '';
    const corpo = diasMes.map(htmlDia).join('');
    if (filtrando() && !corpo) return '';
    const todos = s.dias.flatMap(itensDoDia);
    const aberta = filtrando() || abertas.has(s.id);
    return `<details class="semana" data-sem="${s.id}"${aberta ? ' open' : ''}>
      <summary>
        <div class="sem-titulo"><h2>${esc(s.nome)}</h2><span class="dia-meta" data-sp="${s.id}"></span></div>
        <div class="sem-info">${fmtCurta(s.dias[0].data)} a ${fmtCurta(s.dias[s.dias.length - 1].data)} · ${esc(s.fase)} · ${horas(minutos(todos))} planejadas</div>
        <div class="barra"><div class="barra-fill" data-sb="${s.id}"></div></div>
      </summary>
      <div class="sem-corpo">${corpo}</div></details>`;
  }

  // ---------- render ----------
  function render() {
    const meses = [...new Set(todosDias().map((d) => d.data.slice(0, 7)))];
    $('abas').innerHTML = meses.map((m) =>
      `<button type="button" data-mes="${m}" role="tab" aria-selected="${m === mesAtivo}">${MESES[m.slice(5)] || m}</button>`).join('');
    $('conteudo').innerHTML = meses.map((m) => {
      const html = dados.semanas.map((s) => htmlSemana(s, m)).join('');
      return `<section class="mes${m === mesAtivo ? ' ativo' : ''}" data-mes="${m}"><h3 hidden>${MESES[m.slice(5)]}</h3>${html || '<p class="vazio">Nada para mostrar com esses filtros.</p>'}</section>`;
    }).join('');
    atualizarStats();
    atualizarAviso();
  }

  /** Mostra o aviso de "cronograma personalizado" e liga o botão de voltar ao original. */
  function atualizarAviso() {
    const n = Object.keys(posicoes).length;
    const el = $('aviso-pers');
    el.hidden = !n;
    if (n) el.textContent = `Cronograma personalizado: ${n} aula${n > 1 ? 's' : ''} fora do dia original. Use "Cronograma original" para desfazer.`;
    $('btn-original').disabled = !n;
  }

  // Atualiza barras e contadores sem refazer a página.
  function atualizarStats() {
    const todos = todosDias().flatMap(itensDoDia);
    const f = contaFeitos(todos), pct = todos.length ? Math.round(100 * f / todos.length) : 0;
    $('geral-fill').style.width = pct + '%';
    $('geral-txt').textContent = `${pct}% concluído · ${f} de ${todos.length} itens · ${horas(minutos(todos))} planejadas no total`;
    dados.semanas.forEach((s) => {
      const its = s.dias.flatMap(itensDoDia), ff = contaFeitos(its), p = its.length ? Math.round(100 * ff / its.length) : 0;
      document.querySelectorAll(`[data-sb="${s.id}"]`).forEach((e) => { e.style.width = p + '%'; });
      document.querySelectorAll(`[data-sp="${s.id}"]`).forEach((e) => { e.textContent = its.length ? `${ff}/${its.length} · ${p}%` : ''; });
    });
    todosDias().forEach((d) => {
      const its = itensDoDia(d);
      document.querySelectorAll(`[data-dp="${d.data}"]`).forEach((e) => { e.textContent = `${contaFeitos(its)}/${its.length}`; });
    });
  }

  function atualizarContagem() {
    const dias = Math.round((parse(dados.meta.prova) - parse(hojeStr())) / 864e5);
    const txt = dias > 1 ? `${dias} dias para a prova (13/12/2026)`
      : dias === 1 ? '1 dia para a prova (13/12/2026)'
      : dias === 0 ? 'É hoje! Boa prova! 🍀' : 'Prova realizada';
    $('contagem').textContent = txt;
  }

  function montarFiltros() {
    $('chips').innerHTML = Object.keys(CATS).map((k) =>
      `<button type="button" class="chip" data-cat="${esc(k)}" aria-pressed="false">${CATS[k].icone} ${esc(CATS[k].rotulo)}</button>`).join('');
    const subs = [...new Set(todosDias().flatMap(itensDoDia).map((i) => i.subarea).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
    $('sel-sub').innerHTML = '<option value="">Todas as subáreas</option>' + subs.map((s) => `<option>${esc(s)}</option>`).join('');
  }

  // Rola até o dia de hoje (ou o primeiro dia, se hoje estiver fora do período).
  function irParaHoje() {
    const dias = todosDias();
    const alvo = dias.find((d) => d.data === hojeStr()) || dias[0];
    destaqueData = alvo.data;
    mesAtivo = alvo.data.slice(0, 7);
    const sem = dados.semanas.find((s) => s.dias.includes(alvo));
    abertas.add(sem.id);
  }
  function rolarAoDestaque() {
    const el = document.getElementById('dia-' + destaqueData);
    if (el) el.scrollIntoView({ block: 'start' });
  }

  // ---------- eventos ----------
  function ligarEventos() {
    $('abas').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-mes]'); if (!b) return;
      mesAtivo = b.dataset.mes;
      document.querySelectorAll('.abas button').forEach((x) => x.setAttribute('aria-selected', x === b));
      document.querySelectorAll('.mes').forEach((x) => x.classList.toggle('ativo', x.dataset.mes === mesAtivo));
    });

    $('conteudo').addEventListener('change', (e) => {
      const cb = e.target.closest('input[type="checkbox"][data-id]'); if (!cb) return;
      if (cb.checked) feitos[cb.dataset.id] = true; else delete feitos[cb.dataset.id];
      salvarProgresso();
      if (filtro.pend) { const y = window.scrollY; render(); window.scrollTo(0, y); return; }
      cb.closest('.item').classList.toggle('feito', cb.checked);
      atualizarStats();
    });

    // "toggle" não borbulha: usamos captura para lembrar quais semanas estão abertas.
    $('conteudo').addEventListener('toggle', (e) => {
      const s = e.target.dataset && e.target.dataset.sem; if (!s || filtrando()) return;
      if (e.target.open) abertas.add(s); else abertas.delete(s);
    }, true);

    $('chips').addEventListener('click', (e) => {
      const b = e.target.closest('.chip'); if (!b) return;
      const k = b.dataset.cat;
      if (filtro.cats.has(k)) filtro.cats.delete(k); else filtro.cats.add(k);
      b.setAttribute('aria-pressed', filtro.cats.has(k));
      render();
    });
    $('sel-sub').addEventListener('change', (e) => { filtro.sub = e.target.value; render(); });
    $('chk-pend').addEventListener('change', (e) => { filtro.pend = e.target.checked; render(); });

    $('btn-imprimir').addEventListener('click', () => window.print());
    window.addEventListener('beforeprint', () => document.querySelectorAll('details.semana').forEach((d) => { d.open = true; }));

    $('btn-exportar').addEventListener('click', () => {
      const obj = { versao: 2, exportadoEm: new Date().toISOString(), feitos: Object.keys(feitos), posicoes };
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }));
      a.download = 'progresso-cronograma.json';
      a.click();
      URL.revokeObjectURL(a.href);
    });
    $('btn-importar').addEventListener('click', () => $('arquivo').click());
    $('arquivo').addEventListener('change', (e) => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const obj = JSON.parse(r.result);
          if (!Array.isArray(obj.feitos)) throw new Error('formato inválido');
          const validos = new Set(todosDias().flatMap(itensDoDia).map((i) => i.id));
          feitos = {};
          obj.feitos.forEach((id) => { if (validos.has(id)) feitos[id] = true; });
          salvarProgresso();
          let extra = '';
          if (obj.posicoes && typeof obj.posicoes === 'object' && !Array.isArray(obj.posicoes)) {   // arquivos antigos (versão 1) não têm isto
            posicoes = limparPosicoes(obj.posicoes); salvarPosicoes(); recalcular();
            if (Object.keys(posicoes).length) extra = ' e ' + Object.keys(posicoes).length + ' aula(s) em outro dia';
          }
          render();
          alert('Progresso importado: ' + Object.keys(feitos).length + ' itens marcados' + extra + '.');
        } catch (err) { alert('Arquivo inválido: ' + err.message); }
      };
      r.readAsText(f);
      e.target.value = '';
    });
    $('btn-redistribuir').addEventListener('click', redistribuirAulas);
    $('btn-original').addEventListener('click', voltarAoOriginal);
    $('conteudo').addEventListener('click', (e) => {
      const b = e.target.closest('button.mover'); if (b) abrirSeletorMover(b);
    });
    ligarArrastar();
    $('btn-reset').addEventListener('click', () => {
      if (!confirm('Apagar todo o progresso marcado? Isso não pode ser desfeito (exporte antes, se quiser).')) return;
      feitos = {}; salvarProgresso(); render();
    });
  }

  // ---------- mudar aulas de dia ----------
  const renderPreservando = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };

  let tempoAviso = 0;
  /** Mensagem rápida no rodapé; se vier "antes", mostra o botão Desfazer (volta às posições de antes). */
  function avisar(msg, antes) {
    const t = $('toast');
    t.innerHTML = esc(msg) + (antes ? ' <button type="button" id="toast-desfazer">Desfazer</button>' : '');
    t.hidden = false;
    clearTimeout(tempoAviso);
    tempoAviso = setTimeout(() => { t.hidden = true; }, 7000);
    if (antes) {
      $('toast-desfazer').addEventListener('click', () => {
        posicoes = antes; salvarPosicoes(); recalcular(); renderPreservando(); t.hidden = true;
      });
    }
  }

  /** Move uma aula para outra data. Voltar à data original apaga a mudança. */
  function moverAula(id, data, devolverFoco) {
    const R = redistribuir(); if (!R) return;
    const dia = todosDias().find((d) => d.data === data);
    if (!dia || dia.tipo === 'prova') return;
    const atual = R.listarItens(dados.semanas).find((x) => x.item.id === id);
    if (!atual || atual.data === data) return;
    const antes = Object.assign({}, posicoes);
    if (dataOriginal().get(id) === data) delete posicoes[id]; else posicoes[id] = data;
    salvarPosicoes(); recalcular(); renderPreservando();
    const diaNovo = todosDias().find((d) => d.data === data);
    const nAulas = itensDoDia(diaNovo).filter(R.ehAula).length;
    const repetida = R.conflitos(dados.semanas).filter((c) => c.data === data).map((c) => c.materia);
    let msg = `Aula movida para ${fmtCurta(data)}.`;
    if (repetida.length) msg += ` Atenção: mais de uma aula de ${[...new Set(repetida)].join(', ')} nesse dia.`;
    else if (nAulas > 3) msg += ` Atenção: o dia ficou com ${nAulas} aulas.`;
    avisar(msg, antes);
    if (devolverFoco) { const b = document.querySelector(`li.item[data-id="${id}"] button.mover`); if (b) b.focus(); }
  }

  function redistribuirAulas() {
    const R = redistribuir(); if (!R) return;
    const datas = todosDias().map((d) => d.data);
    const hoje = hojeStr() < datas[0] ? datas[0] : hojeStr();
    const plano = R.planejar({ semanas: dados.semanas, base: base.semanas, feitos, hoje });
    if (!plano.aulas) { alert(plano.avisos[0] || 'Não há aulas pendentes para redistribuir.'); return; }
    const regra = plano.avisos.length
      ? '\n\nATENÇÃO: ' + plano.avisos.join(' ') + '\nSe preferir, cancele e marque como feitas as aulas que você já assistiu.'
      : '\n\nOs dias úteis ficam com 3 aulas (alguns com 4, quando for preciso) e nunca com duas da mesma matéria.';
    if (!confirm(`Redistribuir as ${plano.aulas} aulas que você ainda não marcou como feitas, a partir de ${fmtCurta(hoje)}?` + regra +
      '\n\nAulas que você arrastou antes também podem mudar de dia, e dá para voltar ao cronograma original quando quiser.')) return;
    const antes = Object.assign({}, posicoes);
    posicoes = R.diferencas(base.semanas, R.aplicar(dados.semanas, plano.atribuicao));
    salvarPosicoes(); recalcular(); renderPreservando();
    avisar(`Aulas redistribuídas: ${plano.aulas} aulas em ${plano.dias} dias.` + (plano.avisos.length ? ' Atenção: ' + plano.avisos[0] : ''), antes);
  }

  function voltarAoOriginal() {
    if (!Object.keys(posicoes).length) return;
    if (!confirm('Voltar ao cronograma original? A redistribuição e as aulas que você arrastou serão desfeitas. O que você já marcou como feito continua marcado.')) return;
    const antes = Object.assign({}, posicoes);
    posicoes = {}; salvarPosicoes(); recalcular(); renderPreservando();
    avisar('Cronograma original restaurado.', antes);
  }

  /** Alternativa ao arrastar (celular, teclado): lista de dias para escolher. */
  function abrirSeletorMover(btn) {
    const R = redistribuir();
    const li = btn.closest('li.item'); if (!li) return;
    const antigo = li.querySelector('.mover-sel');
    if (antigo) { antigo.remove(); return; }
    const atual = li.closest('.dia').id.slice(4);
    const sel = document.createElement('select');
    sel.className = 'mover-sel';
    sel.setAttribute('aria-label', 'Escolher o novo dia da aula');
    sel.innerHTML = '<option value="">Mover para…</option>' + todosDias().filter((d) => d.tipo !== 'prova' && d.data !== atual).map((d) => {
      const n = itensDoDia(d).filter(R.ehAula).length;
      return `<option value="${d.data}">${DIAS_SEMANA[parse(d.data).getDay()].slice(0, 3)} ${fmtCurta(d.data)}${n ? ' · ' + n + (n > 1 ? ' aulas' : ' aula') : ''}</option>`;
    }).join('');
    let teclado = false;            // setas mudam o valor do <select> fechado: nesse caso só o Enter confirma
    sel.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && sel.value) { e.preventDefault(); moverAula(li.dataset.id, sel.value, true); }
      else if (e.key === 'Escape') { sel.remove(); btn.focus(); }
      else teclado = true;
    });
    sel.addEventListener('mousedown', () => { teclado = false; });
    sel.addEventListener('change', () => { if (sel.value && !teclado) moverAula(li.dataset.id, sel.value); });
    sel.addEventListener('blur', () => setTimeout(() => sel.remove(), 150));
    li.querySelector('.item-info').appendChild(sel);
    sel.focus();
  }

  /** Segurar e arrastar uma aula até outro dia (mouse e toque). */
  function ligarArrastar() {
    if (!redistribuir()) return;
    const cont = $('conteudo');
    let a = null;                       // arraste em andamento
    let bloquearCliqueAte = 0;
    // links e rótulos podem ser agarrados: um clique rápido continua abrindo, e depois de arrastar o clique é descartado
    const ignora = (el) => el.closest('input, button, select, textarea');

    function limpar() {
      if (!a) return;
      clearTimeout(a.timer); clearTimeout(a.tSemana); clearTimeout(a.tAba);
      cancelAnimationFrame(a.quadro);
      if (a.fantasma) a.fantasma.remove();
      a.li.classList.remove('arrastando');
      document.querySelectorAll('.alvo-drop').forEach((e) => e.classList.remove('alvo-drop'));
      document.body.classList.remove('arrastando-ativo');
      a = null;
    }

    function ativar() {
      if (!a || a.ativo) return;
      a.ativo = true;
      const r = a.li.getBoundingClientRect();
      a.dx = a.x - r.left; a.dy = a.y - r.top;
      const f = a.li.cloneNode(true);
      f.classList.add('fantasma');
      f.removeAttribute('data-id');
      f.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
      f.querySelectorAll('.mover-sel').forEach((e) => e.remove());
      f.style.width = r.width + 'px';
      document.body.appendChild(f);
      a.fantasma = f;
      a.li.classList.add('arrastando');
      document.body.classList.add('arrastando-ativo');
      if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) { /* sem vibração */ } }
      a.origem = a.li.closest('.dia').id.slice(4);
      posicionar();
      a.quadro = requestAnimationFrame(rolar);
    }

    function posicionar() {
      a.fantasma.style.left = (a.x - a.dx) + 'px';
      a.fantasma.style.top = (a.y - a.dy) + 'px';
      const el = document.elementFromPoint(a.x, a.y);
      const dia = el && el.closest('.dia');
      const valido = dia && !dia.classList.contains('prova');
      document.querySelectorAll('.alvo-drop').forEach((e) => { if (e !== dia) e.classList.remove('alvo-drop'); });
      a.alvo = valido ? dia.id.slice(4) : null;
      if (valido && a.alvo !== a.origem) dia.classList.add('alvo-drop');
      // passar um tempo sobre uma semana fechada ou sobre outra aba de mês abre/troca para ela
      const resumo = el && el.closest('details.semana > summary');
      if (resumo && !resumo.parentElement.open) {
        if (a.resumo !== resumo) { clearTimeout(a.tSemana); a.resumo = resumo; a.tSemana = setTimeout(() => { resumo.parentElement.open = true; }, 500); }
      } else { clearTimeout(a.tSemana); a.resumo = null; }
      const aba = el && el.closest('.abas button[data-mes]');
      if (aba && aba.getAttribute('aria-selected') !== 'true') {
        if (a.aba !== aba) { clearTimeout(a.tAba); a.aba = aba; a.tAba = setTimeout(() => aba.click(), 600); }
      } else { clearTimeout(a.tAba); a.aba = null; }
    }

    function rolar() {
      if (!a || !a.ativo) return;
      const topo = 150, fundo = 90;
      if (a.y < topo) window.scrollBy(0, -Math.ceil((topo - a.y) / 6));
      else if (a.y > window.innerHeight - fundo) window.scrollBy(0, Math.ceil((a.y - (window.innerHeight - fundo)) / 6));
      posicionar();
      a.quadro = requestAnimationFrame(rolar);
    }

    function soltar() {
      if (!a) return;
      const id = a.li.dataset.id, alvo = a.alvo, origem = a.origem, ativo = a.ativo;
      limpar();
      if (!ativo) return;
      bloquearCliqueAte = Date.now() + 400;
      if (alvo && alvo !== origem) moverAula(id, alvo);
    }

    function comecar(e, x, y, toque) {
      const li = e.target.closest('li.item.movel');
      if (!li || ignora(e.target) || a) return;
      // mouse: só começa depois de mexer (assim um clique demorado em link ou caixa ainda funciona); toque: segurar
      a = { li, x, y, x0: x, y0: y, toque, ativo: false, alvo: null, timer: toque ? setTimeout(ativar, 380) : null };
    }

    cont.addEventListener('mousedown', (e) => { if (e.button === 0) comecar(e, e.clientX, e.clientY, false); });
    document.addEventListener('mousemove', (e) => {
      if (!a || a.toque) return;
      if (!(e.buttons & 1)) { limpar(); return; }          // soltou o botão fora da janela
      a.x = e.clientX; a.y = e.clientY;
      if (!a.ativo && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) > 6) ativar();
      if (a.ativo) { e.preventDefault(); posicionar(); }
    });
    document.addEventListener('mouseup', () => { if (a && !a.toque) soltar(); });

    cont.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      comecar(e, t.clientX, t.clientY, true);
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (!a || !a.toque) return;
      const t = e.touches[0];
      if (!a.ativo) { if (Math.hypot(t.clientX - a.x, t.clientY - a.y) > 10) limpar(); return; }   // moveu antes do tempo: é rolagem
      e.preventDefault();
      a.x = t.clientX; a.y = t.clientY;
      posicionar();
    }, { passive: false });
    document.addEventListener('touchend', (e) => { if (a && a.toque && e.touches.length === 0) soltar(); });
    document.addEventListener('touchcancel', () => { if (a && a.toque) limpar(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && a) { if (a.ativo) bloquearCliqueAte = Date.now() + 400; limpar(); } });
    window.addEventListener('blur', limpar);
    cont.addEventListener('dragstart', (e) => { if (e.target.closest && e.target.closest('.item.movel')) e.preventDefault(); });
    cont.addEventListener('contextmenu', (e) => { if (a && a.toque) e.preventDefault(); });
    document.addEventListener('click', (e) => { if (Date.now() < bloquearCliqueAte) { e.preventDefault(); e.stopPropagation(); } }, true);
  }

  // ---------- início ----------
  // Tenta ler o JSON; ao abrir por duplo clique (file://) o navegador bloqueia, e usamos data/cronograma.js.
  async function carregarDados() {
    try {
      const r = await fetch('data/cronograma.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } catch (e) {
      if (window.CRONOGRAMA) return window.CRONOGRAMA;
      throw e;
    }
  }

  // O mapa de temas é opcional: se não carregar (ou ao abrir por duplo clique), o cronograma funciona igual, só sem os botões de questões.
  async function carregarMapa() {
    try {
      const r = await fetch('data/mapa-temas.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      return (await r.json()).itens || {};
    } catch (e) { return {}; }
  }

  async function iniciar() {
    try { [base, mapa] = await Promise.all([carregarDados(), carregarMapa()]); } catch (e) {
      $('conteudo').innerHTML = '<p class="vazio">Não foi possível carregar o cronograma. Rode atualizar-dados.bat (veja o README).</p>';
      return;
    }
    window.Cronograma = { temasDoDia };      // a aba Questões usa isto para montar as "10 questões do dia"
    carregarProgresso();
    posicoes = limparPosicoes(carregarPosicoes());
    recalcular();
    atualizarContagem();
    montarFiltros();
    ligarEventos();
    irParaHoje();
    render();
    rolarAoDestaque();
  }
  iniciar();
})();
