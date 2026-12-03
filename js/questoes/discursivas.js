/* Simulador de Questões Discursivas com Correção por IA (Gemini) — SEMA/MT (Cesgranrio, Perfil 2: Analista em TI).
 * Comunica-se exclusivamente com /api/discursivas (sem expor API key no navegador) e salva 100% em localStorage. */
(function () {
  'use strict';
  const Q = (window.Questoes = window.Questoes || {});

  const EIXOS = [
    { id: '1', nome: '1. Segurança da Informação e Privacidade' },
    { id: '2', nome: '2. Desenvolvimento de Software e Metodologias' },
    { id: '3', nome: '3. Inteligência Artificial (IA) e Dados' },
    { id: '4', nome: '4. Tecnologias Emergentes e Gestão' },
    { id: '5', nome: '5. Fundamentos Essenciais e Lógica' }
  ];

  const CHAVE_RASCUNHO = 'cronograma-discursiva-ativa-v1';
  const CHAVE_HISTORICO = 'cronograma-discursivas-v1';
  const CHARS_POR_LINHA = 75;
  const TIMEOUT_CLIENT_MS = 59500;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtNota = (n) => Number(n || 0).toFixed(1).replace('.', ',');
  const fmtTempo = (seg) => {
    const t = Math.max(0, Math.floor(seg));
    const m = Math.floor(t / 60), s = t % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  };

  function estimarLinhas(texto) {
    const bruto = String(texto || '');
    if (!bruto.length) return { linhas: 0, palavras: 0, caracteres: 0 };
    const paragrafos = bruto.split(/\r?\n/);
    const linhas = paragrafos.reduce((acc, p) => (p.trim().length === 0 ? acc : acc + Math.ceil(p.length / CHARS_POR_LINHA)), 0);
    const limpo = bruto.trim();
    const palavras = limpo ? limpo.split(/\s+/).length : 0;
    return { linhas, palavras, caracteres: bruto.length };
  }

  const D = {
    cont: null,
    subvista: 'praticar',        // 'praticar' | 'historico'
    eixoId: '',
    questao: null,
    resposta: '',
    registroAtual: null,         // registro salvo no localStorage para a questão em tela
    versaoSelecionada: -1,       // índice na lista tentativas (-1 = última)
    reescrevendo: false,
    notaAnterior: null,
    carregandoGerar: false,
    carregandoCorrigir: false,
    erroGerar: '',
    erroCorrigir: '',
    historico: [],
    sim: { ativo: false, duracaoMin: 60, restanteSeg: 3600, rodando: false, ultimoTick: 0 },
    timer: null,
    confirmCb: null
  };

  // ---------- persistência de rascunho e histórico ----------
  function salvarRascunho() {
    try {
      const payload = {
        eixoId: D.eixoId,
        questao: D.questao,
        resposta: D.resposta,
        registroId: D.registroAtual ? D.registroAtual.id : null,
        reescrevendo: D.reescrevendo,
        notaAnterior: D.notaAnterior,
        sim: D.sim
      };
      localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(payload));
    } catch (e) { /* ignora sem storage */ }
  }

  function carregarRascunho() {
    try {
      const raw = JSON.parse(localStorage.getItem(CHAVE_RASCUNHO));
      if (!raw || typeof raw !== 'object') return;
      D.eixoId = raw.eixoId || '';
      D.questao = raw.questao || null;
      D.resposta = typeof raw.resposta === 'string' ? raw.resposta : '';
      D.reescrevendo = !!raw.reescrevendo;
      D.notaAnterior = typeof raw.notaAnterior === 'number' ? raw.notaAnterior : null;
      if (raw.sim && typeof raw.sim === 'object') {
        D.sim = {
          ativo: !!raw.sim.ativo,
          duracaoMin: Number(raw.sim.duracaoMin) || 60,
          restanteSeg: Number(raw.sim.restanteSeg) >= 0 ? Number(raw.sim.restanteSeg) : 3600,
          rodando: false,
          ultimoTick: 0
        };
      }
      if (raw.registroId && D.historico.length) {
        D.registroAtual = D.historico.find((r) => r.id === raw.registroId) || null;
      }
    } catch (e) { /* ignora */ }
  }

  function lerHistorico() {
    try {
      const raw = JSON.parse(localStorage.getItem(CHAVE_HISTORICO) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((r) => r && r.id && r.questao)
        .sort((a, b) => (b.atualizadoEm || b.criadoEm || 0) - (a.atualizadoEm || a.criadoEm || 0));
    } catch (e) {
      return [];
    }
  }

  function salvarHistorico(lista) {
    try {
      localStorage.setItem(CHAVE_HISTORICO, JSON.stringify(lista));
      return true;
    } catch (e) {
      const quota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
      D.erroCorrigir = quota
        ? 'O armazenamento local (localStorage) atingiu o limite (~5 MB). Exporte e limpe questões antigas no Histórico para liberar espaço.'
        : 'Não foi possível salvar no armazenamento local do navegador.';
      return false;
    }
  }

  function gravarRegistro(reg) {
    const lista = lerHistorico().filter((r) => r.id !== reg.id);
    lista.unshift(reg);
    return salvarHistorico(lista);
  }

  function excluirRegistro(id) {
    const lista = lerHistorico().filter((r) => r.id !== id);
    return salvarHistorico(lista);
  }

  function limparHistorico() {
    try {
      localStorage.removeItem(CHAVE_HISTORICO);
    } catch (e) { /* ignora */ }
    D.historico = [];
    D.registroAtual = null;
  }

  function importarLista(itens) {
    if (!Array.isArray(itens)) return 0;
    const mapa = new Map(lerHistorico().map((r) => [r.id, r]));
    let novas = 0;
    for (const r of itens) {
      if (!r || !r.id || !r.questao) continue;
      mapa.set(r.id, r);
      novas++;
    }
    salvarHistorico(Array.from(mapa.values()));
    return novas;
  }

  function usoStorageKB() {
    try {
      const s = localStorage.getItem(CHAVE_HISTORICO) || '';
      return Math.round((s.length * 2) / 1024);
    } catch (e) {
      return 0;
    }
  }

  function carregarHistorico() {
    const lista = lerHistorico();
    D.historico = lista;
    if (D.registroAtual) {
      D.registroAtual = lista.find((r) => r.id === D.registroAtual.id) || null;
    }
  }

  // ---------- comunicação com /api/discursivas ----------
  async function chamarApi(payload) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_CLIENT_MS);
    try {
      const resp = await fetch('/api/discursivas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl.signal
      });
      const texto = await resp.text();
      let json = null;
      try { json = texto ? JSON.parse(texto) : null; } catch (e) { json = null; }
      if (!resp.ok) {
        if (resp.status === 404 || resp.status === 405) {
          throw new Error('O endpoint /api/discursivas não está ativo neste servidor. Para usar a IA localmente, rode "node scripts/servidor.js" (ou publique na Vercel com GEMINI_API_KEY).');
        }
        const msgErro = (json && json.erro) || `Erro HTTP ${resp.status} ao consultar a API do Gemini.`;
        const detalhe = json && json.detalhe && json.detalhe !== msgErro ? ` [Detalhe: ${json.detalhe}]` : '';
        throw new Error(msgErro + detalhe);
      }
      if (!json) throw new Error('Resposta inválida do servidor.');
      return json;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('Tempo limite esgotado aguardando a resposta da IA. Tente novamente em instantes.');
      }
      if (err && /Failed to fetch|NetworkError|Load failed/i.test(err.message || '')) {
        throw new Error('Sem conexão com o servidor /api/discursivas. Verifique sua internet ou se o servidor local ("node scripts/servidor.js") está rodando.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------- cronômetro do modo simulado ----------
  function pararTimer() {
    if (D.timer) { clearInterval(D.timer); D.timer = null; }
    D.sim.rodando = false;
  }

  function atualizarDisplayTimer() {
    const box = document.getElementById('disc-timer-box');
    const disp = document.getElementById('disc-timer-disp');
    const btn = document.getElementById('disc-timer-toggle');
    if (!box || !disp) return;
    disp.textContent = fmtTempo(D.sim.restanteSeg);
    box.classList.remove('aviso', 'critico', 'esgotado');
    if (D.sim.restanteSeg <= 0) box.classList.add('esgotado');
    else if (D.sim.restanteSeg <= 300) box.classList.add('critico');
    else if (D.sim.restanteSeg <= 600) box.classList.add('aviso');
    if (btn) btn.textContent = D.sim.rodando ? '⏸️ Pausar' : (D.sim.restanteSeg < D.sim.duracaoMin * 60 && D.sim.restanteSeg > 0 ? '▶️ Retomar' : '▶️ Iniciar');
    const avisoTempo = document.getElementById('disc-timer-aviso');
    if (avisoTempo) {
      avisoTempo.hidden = D.sim.restanteSeg > 0;
    }
  }

  function iniciarTimer() {
    if (D.sim.restanteSeg <= 0) return;
    pararTimer();
    D.sim.rodando = true;
    D.sim.ultimoTick = Date.now();
    D.timer = setInterval(() => {
      const agora = Date.now();
      const delta = Math.max(1, Math.floor((agora - D.sim.ultimoTick) / 1000));
      D.sim.ultimoTick = agora;
      D.sim.restanteSeg = Math.max(0, D.sim.restanteSeg - delta);
      if (D.sim.restanteSeg <= 0) {
        pararTimer();
        salvarRascunho();
      }
      atualizarDisplayTimer();
    }, 1000);
    atualizarDisplayTimer();
    salvarRascunho();
  }

  // ---------- confirmação acessível via <dialog> nativo ----------
  function pedirConfirmacao(titulo, mensagem, rotuloOk, cb) {
    const dlg = document.getElementById('disc-dialog');
    if (!dlg || typeof dlg.showModal !== 'function') {
      if (confirm(mensagem)) cb();
      return;
    }
    document.getElementById('disc-dlg-titulo').textContent = titulo;
    document.getElementById('disc-dlg-msg').textContent = mensagem;
    document.getElementById('disc-dlg-ok').textContent = rotuloOk || 'Confirmar';
    D.confirmCb = cb;
    dlg.returnValue = '';
    dlg.showModal();
  }

  // ---------- ações principais ----------
  async function gerarQuestao(forcar) {
    if (D.carregandoGerar || D.carregandoCorrigir) return;
    const temRascunhoNaoCorrigido = D.questao && !D.registroAtual && D.resposta.trim().length > 0;
    if (!forcar && temRascunhoNaoCorrigido) {
      pedirConfirmacao(
        'Gerar nova questão?',
        'Você tem uma resposta digitada que ainda não foi corrigida. Se gerar outra questão, o texto atual será substituído.',
        'Gerar nova questão',
        () => gerarQuestao(true)
      );
      return;
    }

    D.carregandoGerar = true;
    D.erroGerar = '';
    D.erroCorrigir = '';
    pararTimer();
    pintar();

    try {
      const recentes = D.historico.slice(0, 5).map((r) => r.subtopico || '').filter(Boolean);
      const { questao } = await chamarApi({ acao: 'gerar', eixoId: D.eixoId, recentes });
      D.questao = questao;
      D.resposta = '';
      D.registroAtual = null;
      D.versaoSelecionada = -1;
      D.reescrevendo = false;
      D.notaAnterior = null;
      D.sim.restanteSeg = D.sim.duracaoMin * 60;
      if (D.sim.ativo) iniciarTimer();
      salvarRascunho();
    } catch (err) {
      D.erroGerar = err.message || 'Erro ao gerar questão.';
    } finally {
      D.carregandoGerar = false;
      pintar();
    }
  }

  async function corrigirResposta() {
    if (!D.questao || !D.resposta.trim() || D.carregandoCorrigir || D.carregandoGerar) return;
    D.carregandoCorrigir = true;
    D.erroCorrigir = '';
    pararTimer();
    pintar();

    try {
      const notaAnt = D.reescrevendo && D.registroAtual ? D.registroAtual.notaAtual : undefined;
      const { correcao, metricas } = await chamarApi({
        acao: 'corrigir',
        questao: D.questao,
        resposta: D.resposta,
        notaAnterior: notaAnt
      });

      const agora = Date.now();
      const novaTentativa = {
        versao: D.registroAtual ? D.registroAtual.tentativas.length + 1 : 1,
        dataHora: agora,
        resposta: D.resposta,
        metricas: metricas || estimarLinhas(D.resposta),
        nota: correcao.nota,
        status: correcao.status,
        veredito: correcao.veredito,
        correcao
      };

      let reg;
      if (D.reescrevendo && D.registroAtual) {
        reg = Object.assign({}, D.registroAtual, {
          atualizadoEm: agora,
          respostaAtual: D.resposta,
          notaAtual: correcao.nota,
          status: correcao.status,
          veredito: correcao.veredito,
          correcaoAtual: correcao,
          tentativas: D.registroAtual.tentativas.concat([novaTentativa])
        });
      } else {
        reg = {
          id: D.questao.id || ('disc-' + agora),
          criadoEm: agora,
          atualizadoEm: agora,
          eixoId: String(D.questao.eixoId),
          eixoNome: D.questao.eixoNome,
          subtopico: D.questao.subtopico,
          titulo: D.questao.titulo,
          questao: D.questao,
          respostaAtual: D.resposta,
          notaAtual: correcao.nota,
          status: correcao.status,
          veredito: correcao.veredito,
          correcaoAtual: correcao,
          tentativas: [novaTentativa]
        };
      }

      gravarRegistro(reg);
      carregarHistorico();
      D.registroAtual = D.historico.find((r) => r.id === reg.id) || reg;
      D.versaoSelecionada = D.registroAtual.tentativas.length - 1;
      D.reescrevendo = false;
      D.notaAnterior = null;
      salvarRascunho();
    } catch (err) {
      D.erroCorrigir = err.message || 'Erro ao corrigir a resposta.';
    } finally {
      D.carregandoCorrigir = false;
      pintar();
    }
  }

  function ativarReescrita() {
    if (!D.registroAtual) return;
    D.reescrevendo = true;
    D.notaAnterior = D.registroAtual.notaAtual;
    D.resposta = D.registroAtual.respostaAtual || '';
    D.erroCorrigir = '';
    salvarRascunho();
    pintar();
    requestAnimationFrame(() => {
      const ta = document.getElementById('disc-texto');
      if (ta) {
        ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
        ta.focus();
      }
    });
  }

  function cancelarReescrita() {
    if (!D.registroAtual) return;
    D.reescrevendo = false;
    D.notaAnterior = null;
    D.resposta = D.registroAtual.respostaAtual || '';
    salvarRascunho();
    pintar();
  }

  // ---------- renderização da barra de linhas ----------
  function htmlMedidorLinhas(texto) {
    const m = estimarLinhas(texto);
    const pct = Math.min(100, Math.round((m.linhas / 30) * 100));
    let cls = 'neutro';
    let msg = 'Meta da prova: entre 20 e 30 linhas (~75 caracteres por linha). Escreva em parágrafos contínuos, sem pular linhas em branco.';
    if (m.linhas > 0 && m.linhas < 20) {
      cls = 'baixo';
      const faltam = 20 - m.linhas;
      msg = `⚠️ Abaixo do mínimo recomendado: ${m.linhas} de 20–30 linhas estimadas (faltam ~${faltam} linha${faltam > 1 ? 's' : ''}).`;
    } else if (m.linhas >= 20 && m.linhas <= 30) {
      cls = 'ideal';
      msg = `✅ Extensão ideal para a prova: ${m.linhas} de 20–30 linhas estimadas.`;
    } else if (m.linhas > 30) {
      cls = 'excesso';
      msg = `🚨 Ultrapassou o limite de 30 linhas (${m.linhas} linhas estimadas). Na prova oficial, o que passar de 30 linhas é desconsiderado.`;
    }
    return `
      <div class="d-medidor ${cls}" id="disc-medidor">
        <div class="d-medidor-nums">
          <span><b>${m.linhas}</b> linhas estimadas (20–30)</span>
          <span><b>${m.palavras}</b> palavras · <b>${m.caracteres}</b> caracteres</span>
        </div>
        <div class="d-medidor-trilho" aria-hidden="true">
          <div class="d-medidor-faixa" title="Faixa ideal: 20 a 30 linhas"></div>
          <div class="d-medidor-fill" style="width:${pct}%"></div>
        </div>
        <p class="d-medidor-alerta" role="status">${msg}</p>
      </div>`;
  }

  function atualizarMedidorAoVivo() {
    const cont = document.getElementById('disc-medidor-wrap');
    if (cont) cont.innerHTML = htmlMedidorLinhas(D.resposta);
    const btnEnviar = document.getElementById('disc-btn-enviar');
    if (btnEnviar) btnEnviar.disabled = !D.resposta.trim() || D.carregandoCorrigir || D.carregandoGerar;
  }

  // ---------- renderização da correção ----------
  function htmlResultado(reg) {
    if (!reg || !reg.tentativas || !reg.tentativas.length) return '';
    const idx = D.versaoSelecionada >= 0 && D.versaoSelecionada < reg.tentativas.length
      ? D.versaoSelecionada
      : reg.tentativas.length - 1;
    const tent = reg.tentativas[idx];
    const c = tent.correcao;
    const aprovado = c.status === 'Aprovado';
    const tentAnt = idx > 0 ? reg.tentativas[idx - 1] : null;
    const diff = tentAnt ? Math.round((c.nota - tentAnt.nota) * 10) / 10 : 0;
    const diffTxt = tentAnt
      ? `<div class="d-evolucao ${diff > 0 ? 'subiu' : diff < 0 ? 'caiu' : 'igual'}">
          Evolução nesta reescrita: <b>${fmtNota(tentAnt.nota)} → ${fmtNota(c.nota)}</b>
          <span>(${diff > 0 ? '+' : ''}${fmtNota(diff)})</span>
        </div>`
      : '';

    const seletorVersoes = reg.tentativas.length > 1
      ? `<div class="d-versoes" role="group" aria-label="Versões desta resposta">
          ${reg.tentativas.map((t, k) => `<button type="button" class="d-versao-btn${k === idx ? ' on' : ''}" data-dacao="versao" data-idx="${k}">Versão ${t.versao} (${fmtNota(t.nota)})</button>`).join('')}
        </div>`
      : '';

    const clsVeredito = c.veredito === 'Correta' ? 'ok' : c.veredito === 'Errada' ? 'erro' : 'medio';
    const espelhoLinhas = estimarLinhas(c.espelhoCorrecao).linhas;

    return `
      <section class="d-resultado" aria-label="Resultado da correção">
        <div class="q-painel d-placar">
          <div class="d-placar-topo">
            <div class="d-nota-box ${aprovado ? 'aprovado' : 'eliminado'}">
              <span class="d-nota-num">${fmtNota(c.nota)}</span>
              <span class="d-nota-max">/ 10,0</span>
            </div>
            <div class="d-placar-badges">
              <div class="q-chips">
                <span class="d-selo ${aprovado ? 'aprovado' : 'eliminado'}">${aprovado ? '✅ Aprovado (≥ 6,0)' : '❌ Eliminado (< 6,0)'}</span>
                <span class="d-selo ${clsVeredito}">${esc(c.veredito)}</span>
              </div>
              <p class="q-sub">Composição — Técnica (70%): <b>${fmtNota(c.notaTecnica)}</b> · Português/Redação (30%): <b>${fmtNota(c.notaPortugues)}</b></p>
              ${diffTxt}
            </div>
          </div>
          ${seletorVersoes}
          <p class="d-resumo-av">${esc(c.resumoAvaliacao)}</p>
          ${!D.reescrevendo ? `
            <div class="q-botoes">
              <button type="button" class="q-primario" data-dacao="reescrever">✍️ Reescrever e Reavaliar</button>
              <button type="button" data-dacao="gerar">✨ Gerar Nova Questão</button>
            </div>` : ''}
        </div>

        <div class="q-painel d-card-fb">
          <h4>💻 Avaliação Técnica (Conhecimento Específico)</h4>
          <div class="d-colunas">
            <div>
              <h5 class="d-sub-ok">✅ Pontos acertados</h5>
              ${c.pontosAcertados.length ? `<ul class="d-lista">${c.pontosAcertados.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '<p class="q-sub">Nenhum ponto técnico destacado nesta tentativa.</p>'}
            </div>
            <div>
              <h5 class="d-sub-erro">⚠️ Erros conceituais e lacunas</h5>
              ${c.errosELacunas.length ? `<ul class="d-lista">${c.errosELacunas.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '<p class="q-sub">Nenhuma lacuna relevante apontada.</p>'}
            </div>
          </div>
        </div>

        <div class="q-painel d-card-fb">
          <h4>📖 Língua Portuguesa e Redação</h4>
          <p><strong>Gramática e norma-padrão:</strong> ${esc(c.analiseGramatical || 'Sem observações adicionais.')}</p>
          <p class="d-mt"><strong>Coesão, coerência e semântica:</strong> ${esc(c.analiseCoesaoCoerencia || 'Sem observações adicionais.')}</p>
          ${c.trechosCorrigidos.length ? `
            <div class="d-trechos">
              <h5>Trechos com erro e forma corrigida</h5>
              ${c.trechosCorrigidos.map((t) => `
                <div class="d-trecho-item">
                  <div class="d-trecho-orig"><span>Original:</span> ${esc(t.trechoOriginal)}</div>
                  <div class="d-trecho-corr"><span>Corrigido:</span> ${esc(t.formaCorrigida)}</div>
                  ${t.explicacao ? `<p class="d-trecho-exp">${esc(t.explicacao)}</p>` : ''}
                </div>`).join('')}
            </div>` : '<p class="q-sub d-mt">Nenhum desvio gramatical específico listado nos trechos.</p>'}
        </div>

        <div class="q-painel d-card-fb">
          <h4>🧭 Guia de Melhoria</h4>
          ${c.guiaMelhoria.length ? `<ul class="d-lista">${c.guiaMelhoria.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : '<p class="q-sub">Continue mantendo a objetividade e a precisão conceitual.</p>'}
        </div>

        <div class="q-painel d-card-fb d-espelho">
          <details open>
            <summary><strong>🏆 Espelho de Correção (Resposta Nota 10)</strong> <span class="q-sub">· ~${espelhoLinhas} linhas estimadas</span></summary>
            <div class="d-espelho-txt">${esc(c.espelhoCorrecao)}</div>
          </details>
        </div>
      </section>`;
  }

  // ---------- renderização do Histórico e Desempenho ----------
  function htmlHistorico() {
    const lista = D.historico;
    const total = lista.length;
    const reescritas = lista.reduce((acc, r) => acc + Math.max(0, (r.tentativas ? r.tentativas.length : 1) - 1), 0);
    const aprovados = lista.filter((r) => Number(r.notaAtual) >= 6).length;
    const mediaGeral = total ? lista.reduce((acc, r) => acc + Number(r.notaAtual || 0), 0) / total : 0;

    const porEixo = EIXOS.map((e) => {
      const itens = lista.filter((r) => String(r.eixoId) === e.id);
      const media = itens.length ? itens.reduce((s, r) => s + Number(r.notaAtual || 0), 0) / itens.length : null;
      return { eixo: e, n: itens.length, media };
    });

    return `
      <section class="d-historico" aria-label="Histórico e Desempenho em Discursivas">
        <div class="q-painel">
          <div class="d-hist-topo">
            <div>
              <h3>📊 Desempenho nas Discursivas</h3>
              <p class="q-sub">Mínimo do edital SEMA/MT para aprovação: 6,0 pontos (60%).</p>
            </div>
            <button type="button" data-dacao="voltar-pratica">← Voltar ao simulador</button>
          </div>
          <div class="q-cartoes">
            <div><b>${total}</b><span>questões corrigidas</span></div>
            <div><b>${reescritas}</b><span>reescritas</span></div>
            <div><b>${total ? Math.round((100 * aprovados) / total) : 0}%</b><span>aprovação (≥ 6,0)</span></div>
            <div><b>${total ? fmtNota(mediaGeral) : '—'}</b><span>média geral</span></div>
          </div>
        </div>

        <div class="q-painel">
          <h3>Média por Eixo do Edital (Perfil 2 — Analista em TI)</h3>
          <div class="d-eixos-stats">
            ${porEixo.map(({ eixo, n, media }) => {
              const abaixo = media !== null && media < 6;
              const pct = media !== null ? Math.round((media / 10) * 100) : 0;
              const nivel = media === null ? 'zero' : media >= 7 ? 'alto' : media >= 6 ? 'medio' : 'baixo';
              return `
                <div class="d-eixo-stat${abaixo ? ' alerta-abaixo' : ''}">
                  <div class="d-eixo-stat-cab">
                    <span class="d-eixo-nome">${esc(eixo.nome)}</span>
                    <span class="d-eixo-meta">
                      ${media !== null ? `<b>${fmtNota(media)}</b> / 10,0 (${n} ${n === 1 ? 'questão' : 'questões'})` : 'Sem tentativas ainda'}
                    </span>
                  </div>
                  <div class="q-trilho"><div class="q-preench ${nivel}" style="width:${pct}%"></div></div>
                  <div class="d-eixo-stat-rod">
                    ${abaixo ? '<span class="d-alerta-txt">⚠️ Média abaixo de 6,0 — priorizar revisão neste eixo</span>' : '<span></span>'}
                    <button type="button" class="d-btn-mini" data-dacao="treinar-eixo" data-eixo="${esc(eixo.id)}">Treinar este eixo</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>

        <div class="q-painel">
          <div class="d-hist-topo">
            <div>
              <h3>📚 Questões anteriores (${total})</h3>
              <p class="q-sub">Salvo em localStorage · ~${usoStorageKB()} KB utilizados</p>
            </div>
            <div class="q-botoes">
              <button type="button" data-dacao="exportar-disc"${!total ? ' disabled' : ''}>⬇️ Exportar</button>
              <button type="button" data-dacao="importar-disc">⬆️ Importar</button>
              <button type="button" class="q-perigo" data-dacao="limpar-hist"${!total ? ' disabled' : ''}>🗑️ Limpar histórico</button>
              <input type="file" id="disc-arquivo" accept="application/json,.json" hidden>
            </div>
          </div>
          ${total ? `
            <div class="d-hist-lista">
              ${lista.map((r) => {
                const primeira = r.tentativas && r.tentativas.length > 1 ? r.tentativas[0].nota : null;
                const evol = primeira !== null ? ` · ${fmtNota(primeira)} → ${fmtNota(r.notaAtual)}` : '';
                const ap = Number(r.notaAtual) >= 6;
                return `
                  <article class="d-hist-item">
                    <button type="button" class="d-hist-abrir" data-dacao="abrir-hist" data-id="${esc(r.id)}">
                      <div class="d-hist-cab">
                        <span class="q-chip disc">Eixo ${esc(r.eixoId)}</span>
                        <span class="d-selo ${ap ? 'aprovado' : 'eliminado'}">${ap ? 'Aprovado' : 'Eliminado'} · ${fmtNota(r.notaAtual)}${evol}</span>
                      </div>
                      <strong>${esc(r.titulo || 'Questão Discursiva')}</strong>
                      <span class="q-sub">${esc(r.subtopico || r.eixoNome)} · ${new Date(r.atualizadoEm || r.criadoEm).toLocaleString('pt-BR')}</span>
                    </button>
                    <button type="button" class="q-ico q-perigo d-hist-del" data-dacao="excluir-hist" data-id="${esc(r.id)}" title="Excluir do histórico" aria-label="Excluir ${esc(r.titulo || 'questão')} do histórico">🗑️</button>
                  </article>`;
              }).join('')}
            </div>` : '<p class="q-sub">Nenhuma questão discursiva corrigida ainda. Gere uma questão e envie sua primeira resposta!</p>'}
        </div>
      </section>`;
  }

  // ---------- renderização principal ----------
  function htmlPraticar() {
    const q = D.questao;
    const bloqueado = !!(D.registroAtual && !D.reescrevendo);
    const podeEnviar = !!q && D.resposta.trim().length > 0 && !D.carregandoCorrigir && !D.carregandoGerar;

    return `
      <section class="q-painel d-controles" aria-label="Controles do Simulador de Discursivas">
        <div class="d-controles-topo">
          <div>
            <h3>✍️ Simulador de Discursivas — SEMA/MT (Cesgranrio)</h3>
            <p class="q-sub">Cargo: Analista de Desenv. Econômico e Social · Perfil 2: Analista em TI · 20 a 30 linhas (mín. 6,0/10,0).</p>
          </div>
          <button type="button" class="d-btn-hist" data-dacao="ver-historico">📚 Histórico e Desempenho (${D.historico.length})</button>
        </div>

        <div class="q-grade-filtros">
          <label class="q-campo" for="disc-eixo">
            <span>Tópico / Eixo do Edital</span>
            <select id="disc-eixo" name="eixo">
              <option value="">Aleatório (Todos os tópicos)</option>
              ${EIXOS.map((e) => `<option value="${esc(e.id)}"${D.eixoId === e.id ? ' selected' : ''}>${esc(e.nome)}</option>`).join('')}
            </select>
          </label>

          <div class="q-campo">
            <span>Modo Simulado (Cronômetro)</span>
            <div class="d-sim-ctrl">
              <label class="q-chk" for="disc-modo-sim">
                <input type="checkbox" id="disc-modo-sim"${D.sim.ativo ? ' checked' : ''}>
                <span>Ativar cronômetro</span>
              </label>
              <select id="disc-tempo-cfg" aria-label="Duração do cronômetro"${!D.sim.ativo ? ' disabled' : ''}>
                ${[30, 45, 60, 90].map((m) => `<option value="${m}"${D.sim.duracaoMin === m ? ' selected' : ''}>${m} min</option>`).join('')}
              </select>
            </div>
          </div>
        </div>

        ${D.sim.ativo ? `
          <div class="d-timer" id="disc-timer-box">
            <span class="d-timer-disp" id="disc-timer-disp">${fmtTempo(D.sim.restanteSeg)}</span>
            <div class="q-botoes">
              <button type="button" id="disc-timer-toggle" data-dacao="timer-toggle">${D.sim.rodando ? '⏸️ Pausar' : '▶️ Iniciar'}</button>
              <button type="button" data-dacao="timer-reset">↺ Reiniciar</button>
            </div>
            <p id="disc-timer-aviso" class="d-timer-aviso" role="status"${D.sim.restanteSeg > 0 ? ' hidden' : ''}>⏰ Tempo esgotado! Finalize e envie sua resposta para correção.</p>
          </div>` : ''}

        <div class="q-botoes d-mt">
          <button type="button" class="q-primario" data-dacao="gerar"${D.carregandoGerar || D.carregandoCorrigir ? ' disabled' : ''}>
            ${D.carregandoGerar ? '⏳ Gerando questão inédita com IA…' : '✨ Gerar Nova Questão'}
          </button>
        </div>

        ${D.erroGerar ? `<p class="q-aviso d-erro-msg" role="alert">${esc(D.erroGerar)}</p>` : ''}
      </section>

      ${D.carregandoGerar ? `
        <section class="q-painel d-loading" aria-live="polite">
          <p><strong>Elaborando questão inédita no estilo Fundação Cesgranrio…</strong></p>
          <p class="q-sub">A IA está formulando o estudo de caso e os comandos (a, b, c) para o Perfil 2 (Analista em TI).</p>
        </section>` : ''}

      ${q ? `
        <article class="q-painel d-enunciado" aria-label="Enunciado da questão discursiva">
          <header class="q-chips">
            <span class="q-chip disc">Eixo ${esc(q.eixoId)} — ${esc(q.eixoNome)}</span>
            <span class="q-chip">Fundação Cesgranrio</span>
            <span class="q-chip">20–30 linhas · 10,0 pts</span>
          </header>
          <p class="d-subtopico">${esc(q.subtopico)}</p>
          <h3 class="d-titulo">${esc(q.titulo)}</h3>
          <div class="d-motivador">${esc(q.textoMotivador)}</div>
          <p class="d-comando"><strong>Comando:</strong> ${esc(q.comando)}</p>
          <ul class="d-itens">
            ${(q.itens || []).map((it) => `<li><b>${esc(it.letra)})</b> ${esc(it.descricao)} ${it.valor ? `<span class="d-item-val">(${esc(it.valor)})</span>` : ''}</li>`).join('')}
          </ul>
        </article>

        ${D.reescrevendo ? `
          <div class="q-aviso d-faixa-reescrita" role="status">
            <span>✍️ <strong>Modo de reescrita ativo</strong> (nota anterior: <b>${fmtNota(D.notaAnterior)}</b>). Aplique as melhorias sugeridas abaixo e clique em <strong>Reavaliar Resposta</strong>.</span>
            <button type="button" data-dacao="cancelar-reescrita">Cancelar reescrita</button>
          </div>` : ''}

        <section class="q-painel d-folha" aria-label="Folha de resposta">
          <div class="d-folha-cab">
            <label for="disc-texto"><strong>Sua resposta dissertativa</strong> <span class="q-sub">(corretor ortográfico desativado — simulação de prova real)</span></label>
          </div>
          <textarea
            id="disc-texto"
            name="resposta"
            class="d-textarea"
            rows="16"
            spellcheck="false"
            autocorrect="off"
            autocapitalize="off"
            autocomplete="off"
            placeholder="Redija aqui seu texto dissertativo contínuo respondendo objetivamente a todos os itens (a, b, c). Procure manter entre 20 e 30 linhas, em parágrafos contínuos, sem pular linhas em branco..."
            ${bloqueado || D.carregandoCorrigir ? 'readonly' : ''}
          >${esc(D.resposta)}</textarea>

          <div id="disc-medidor-wrap">${htmlMedidorLinhas(D.resposta)}</div>

          ${D.erroCorrigir ? `<p class="q-aviso d-erro-msg" role="alert">${esc(D.erroCorrigir)}</p>` : ''}

          ${!bloqueado ? `
            <div class="q-botoes d-mt">
              <button type="button" id="disc-btn-enviar" class="q-primario" data-dacao="corrigir"${!podeEnviar ? ' disabled' : ''}>
                ${D.carregandoCorrigir ? '⏳ Corrigindo com a banca IA (Cesgranrio)…' : (D.reescrevendo ? '🔄 Reavaliar Resposta' : '✅ Finalizar e Corrigir')}
              </button>
            </div>` : ''}
        </section>

        ${D.carregandoCorrigir ? `
          <section class="q-painel d-loading" aria-live="polite">
            <p><strong>Analisando conteúdo técnico e Língua Portuguesa…</strong></p>
            <p class="q-sub">Verificando precisão conceitual, norma-padrão, coesão, coerência e gerando o espelho Nota 10.</p>
          </section>` : ''}

        ${D.registroAtual ? htmlResultado(D.registroAtual) : ''}
      ` : (!D.carregandoGerar ? `
        <section class="q-painel d-vazio-box">
          <p>Escolha um eixo do edital (ou deixe em <strong>Aleatório</strong>) e clique em <strong>✨ Gerar Nova Questão</strong> para iniciar um simulado discursivo inédito.</p>
        </section>` : '')}
    `;
  }

  function pintar() {
    if (!D.cont) return;
    D.cont.innerHTML = (D.subvista === 'historico' ? htmlHistorico() : htmlPraticar())
      + `<dialog id="disc-dialog" class="d-dialog" aria-labelledby="disc-dlg-titulo">
          <h2 id="disc-dlg-titulo" class="d-dlg-titulo">Confirmar</h2>
          <p id="disc-dlg-msg" class="d-dlg-msg"></p>
          <form method="dialog" class="d-dlg-acoes">
            <button value="cancel" autofocus>Cancelar</button>
            <button value="ok" id="disc-dlg-ok" class="q-primario">Confirmar</button>
          </form>
        </dialog>`;

    const dlg = document.getElementById('disc-dialog');
    if (dlg) {
      dlg.addEventListener('close', () => {
        const val = dlg.returnValue;
        dlg.returnValue = '';
        if (val === 'ok' && typeof D.confirmCb === 'function') {
          const fn = D.confirmCb;
          D.confirmCb = null;
          fn();
        } else {
          D.confirmCb = null;
        }
      });
    }
    if (D.sim.ativo) atualizarDisplayTimer();
  }

  function ligarEventos(cont) {
    if (cont.dataset.discLigado) return;
    cont.dataset.discLigado = '1';

    cont.addEventListener('click', (ev) => {
      const el = ev.target.closest('[data-dacao]');
      if (!el) return;
      const acao = el.dataset.dacao;
      if (acao === 'gerar') return gerarQuestao(false);
      if (acao === 'corrigir') return corrigirResposta();
      if (acao === 'reescrever') return ativarReescrita();
      if (acao === 'cancelar-reescrita') return cancelarReescrita();
      if (acao === 'ver-historico') { D.subvista = 'historico'; return pintar(); }
      if (acao === 'voltar-pratica') { D.subvista = 'praticar'; return pintar(); }
      if (acao === 'timer-toggle') { if (D.sim.rodando) { pararTimer(); salvarRascunho(); atualizarDisplayTimer(); } else iniciarTimer(); return; }
      if (acao === 'timer-reset') { pararTimer(); D.sim.restanteSeg = D.sim.duracaoMin * 60; salvarRascunho(); atualizarDisplayTimer(); return; }
      if (acao === 'versao') { D.versaoSelecionada = Number(el.dataset.idx); return pintar(); }
      if (acao === 'treinar-eixo') {
        D.eixoId = el.dataset.eixo || '';
        D.subvista = 'praticar';
        salvarRascunho();
        return gerarQuestao(true);
      }
      if (acao === 'abrir-hist') {
        const reg = D.historico.find((r) => r.id === el.dataset.id);
        if (!reg) return;
        D.questao = reg.questao;
        D.registroAtual = reg;
        D.resposta = reg.respostaAtual || '';
        D.versaoSelecionada = reg.tentativas ? reg.tentativas.length - 1 : 0;
        D.reescrevendo = false;
        D.notaAnterior = null;
        D.erroGerar = '';
        D.erroCorrigir = '';
        D.subvista = 'praticar';
        salvarRascunho();
        return pintar();
      }
      if (acao === 'excluir-hist') {
        const id = el.dataset.id;
        pedirConfirmacao('Excluir do histórico?', 'Deseja remover esta questão discursiva e suas tentativas do histórico?', 'Excluir', () => {
          excluirRegistro(id);
          if (D.registroAtual && D.registroAtual.id === id) {
            D.registroAtual = null;
          }
          carregarHistorico();
          salvarRascunho();
          pintar();
        });
        return;
      }
      if (acao === 'limpar-hist') {
        pedirConfirmacao('Limpar todo o histórico?', 'Deseja apagar todas as questões discursivas salvas no localStorage? Exporte antes se quiser manter um backup.', 'Limpar tudo', () => {
          limparHistorico();
          salvarRascunho();
          pintar();
        });
        return;
      }
      if (acao === 'exportar-disc') {
        const blob = new Blob([JSON.stringify({ versao: 1, exportadoEm: new Date().toISOString(), discursivas: D.historico }, null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'discursivas-historico.json';
        a.click();
        URL.revokeObjectURL(a.href);
        return;
      }
      if (acao === 'importar-disc') {
        const inp = document.getElementById('disc-arquivo');
        if (inp) inp.click();
      }
    });

    cont.addEventListener('change', async (ev) => {
      const el = ev.target;
      if (el.id === 'disc-eixo') {
        D.eixoId = el.value;
        salvarRascunho();
      } else if (el.id === 'disc-modo-sim') {
        D.sim.ativo = el.checked;
        if (!D.sim.ativo) pararTimer();
        else D.sim.restanteSeg = D.sim.duracaoMin * 60;
        salvarRascunho();
        pintar();
      } else if (el.id === 'disc-tempo-cfg') {
        D.sim.duracaoMin = Number(el.value) || 60;
        pararTimer();
        D.sim.restanteSeg = D.sim.duracaoMin * 60;
        salvarRascunho();
        atualizarDisplayTimer();
      } else if (el.id === 'disc-arquivo' && el.files[0]) {
        try {
          const obj = JSON.parse(await el.files[0].text());
          const lista = Array.isArray(obj.discursivas) ? obj.discursivas : [];
          if (!lista.length) throw new Error('Nenhuma discursiva encontrada no arquivo.');
          const novas = importarLista(lista);
          carregarHistorico();
          alert(`Histórico de discursivas importado: ${novas} registro(s).`);
          pintar();
        } catch (err) {
          alert('Arquivo inválido: ' + err.message);
        }
        el.value = '';
      }
    });

    cont.addEventListener('input', (ev) => {
      if (ev.target && ev.target.id === 'disc-texto') {
        D.resposta = ev.target.value;
        salvarRascunho();
        atualizarMedidorAoVivo();
      }
    });
  }

  let iniciado = false;
  function render(cont) {
    D.cont = cont;
    ligarEventos(cont);
    carregarHistorico();
    if (!iniciado) {
      carregarRascunho();
      iniciado = true;
    }
    pintar();
  }

  function preSelecionar(eixo) {
    if (eixo && EIXOS.some((e) => e.id === String(eixo))) {
      D.eixoId = String(eixo);
    }
    D.subvista = 'praticar';
  }

  Q.discursivas = { render, preSelecionar, estimarLinhas, EIXOS, lerHistorico, importarLista, limparHistorico };
})();
