/* Cronograma SEMA-MT — JavaScript puro, sem dependências.
 * Os dados vêm de data/cronograma.json (ou de data/cronograma.js ao abrir por duplo clique).
 * O progresso (checkboxes) fica no localStorage do navegador. */
(function () {
  'use strict';

  const CHAVE = 'cronograma-sema-mt-v1';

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

  let dados = null;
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
    return `<li class="item ${c.css}${feitos[i.id] ? ' feito' : ''}" data-id="${esc(i.id)}">
      <input type="checkbox" id="cb-${esc(i.id)}" data-id="${esc(i.id)}"${feitos[i.id] ? ' checked' : ''}>
      <div class="item-info">
        <div class="titulo">${titulo}</div>
        <div class="meta">
          <span class="selo ${c.css}">${c.icone} ${esc(c.rotulo)}</span>
          ${i.subarea ? `<span>${esc(i.subarea)}</span>` : ''}
          ${i.duracaoMin ? `<span>~${i.duracaoMin} min</span>` : ''}
          ${htmlPraticar(i, data)}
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
    ).join('');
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
      const obj = { versao: 1, exportadoEm: new Date().toISOString(), feitos: Object.keys(feitos) };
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
          salvarProgresso(); render();
          alert('Progresso importado: ' + Object.keys(feitos).length + ' itens marcados.');
        } catch (err) { alert('Arquivo inválido: ' + err.message); }
      };
      r.readAsText(f);
      e.target.value = '';
    });
    $('btn-reset').addEventListener('click', () => {
      if (!confirm('Apagar todo o progresso marcado? Isso não pode ser desfeito (exporte antes, se quiser).')) return;
      feitos = {}; salvarProgresso(); render();
    });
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
    try { [dados, mapa] = await Promise.all([carregarDados(), carregarMapa()]); } catch (e) {
      $('conteudo').innerHTML = '<p class="vazio">Não foi possível carregar o cronograma. Rode atualizar-dados.bat (veja o README).</p>';
      return;
    }
    window.Cronograma = { temasDoDia };      // a aba Questões usa isto para montar as "10 questões do dia"
    carregarProgresso();
    atualizarContagem();
    montarFiltros();
    ligarEventos();
    irParaHoje();
    render();
    rolarAoDestaque();
  }
  iniciar();
})();
