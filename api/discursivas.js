'use strict';

/**
 * Serverless Function (Vercel) e módulo Node para o Simulador de Questões Discursivas (SEMA/MT - Cesgranrio - Analista em TI).
 * Usa fetch nativo contra a REST API v1beta do Gemini (generateContent) com saída JSON estruturada.
 */

const MODELO_PADRAO = 'gemini-3.8-flash';
const MODELO_FALLBACK = 'gemini-3.5-flash-lite';
const TIMEOUT_PRIMARIO_MS = 38000;
const TIMEOUT_FALLBACK_MS = 17000;
const MAX_TOKENS_GERACAO = 1200;
const MAX_TOKENS_CORRECAO = 4096;
const CHARS_POR_LINHA = 75;
const MAX_RESPOSTA_CHARS = 15000;

function resolverModelo() {
  const bruto = String(process.env.GEMINI_MODEL || '').trim().replace(/^models\//i, '');
  if (!bruto || bruto === 'gemini-2.5-flash') return MODELO_PADRAO;
  return bruto;
}

/**
 * Catálogo estrito dos 5 eixos de Conhecimentos Específicos — Perfil 2: Analista em Tecnologia da Informação
 * (Anexo III do Edital nº 1 - SEMA/MT).
 */
const EIXOS = [
  {
    id: '1',
    nome: 'Segurança da Informação e Privacidade',
    subtopicos: [
      '1.1 Segurança Cibernética: LGPD (Lei Geral de Proteção de Dados Pessoais) e GDPR, Zero Trust Architecture, Conceitos de Firewall, IDS/IPS e WAF, Análise de Vulnerabilidades e Testes de Penetração (Pentesting)',
      '1.2 Criptografia: tipos de criptografia (simétrica e assimétrica), funções hash, certificados digitais e PKI (Infraestrutura de Chave Pública)',
      '1.3 Gestão de Riscos e Continuidade de Negócios (BCP/DRP)'
    ]
  },
  {
    id: '2',
    nome: 'Desenvolvimento de Software e Metodologias',
    subtopicos: [
      '2.1 DevOps e DevSecOps: cultura e princípios (CAMS), CI/CD (Integração Contínua e Entrega Contínua), ferramentas Git, Docker e Kubernetes',
      '2.2 Arquitetura de Software: Microsserviços vs. Arquitetura Monolítica, SOA (Service-Oriented Architecture), APIs (REST e SOAP) e Padrões de Projeto de Software',
      '2.3 Metodologias Ágeis: Scrum, Kanban e práticas de eXtreme Programming (XP)'
    ]
  },
  {
    id: '3',
    nome: 'Inteligência Artificial (IA) e Dados',
    subtopicos: [
      '3.1 Inteligência Artificial e Machine Learning: aprendizado supervisionado, não supervisionado e por reforço, Deep Learning (redes neurais), Processamento de Linguagem Natural (NLP) e Visão Computacional',
      '3.2 Big Data e Analytics: os "Vs" do Big Data (Volume, Velocidade, Variedade, etc.), Sistemas NoSQL e Hadoop',
      '3.3 Business Intelligence (BI): ETL (Extract, Transform, Load) e modelagem de dados dimensional (estrela e floco de neve)'
    ]
  },
  {
    id: '4',
    nome: 'Tecnologias Emergentes e Gestão',
    subtopicos: [
      '4.1 Internet das Coisas (IoT): arquitetura (sensores, gateway e nuvem) e Edge Computing',
      '4.2 Blockchain e Criptoativos: conceito de ledger distribuído e mecanismos de consenso',
      '4.3 Gestão de Serviços de TI (ITSM): ITIL e gerenciamento de incidentes, problemas, mudanças e configurações',
      '4.4 Governança de TI: COBIT e alinhamento estratégico de TI com o negócio'
    ]
  },
  {
    id: '5',
    nome: 'Fundamentos Essenciais e Lógica',
    subtopicos: [
      '5.1 Estrutura de Dados e Algoritmos: algoritmos de busca e ordenação (ex.: Bubble Sort, Quick Sort), listas, pilhas, filas, árvores (AVL, B+), tabelas hash e análise de complexidade (notação O(n))',
      '5.2 Sistemas Operacionais: gerenciamento de processos, memória e escalonamento, fundamentos de Linux (comandos básicos), Windows Server (Active Directory, DNS e DHCP) e sistemas de arquivos',
      '5.3 Lógica de Programação e Linguagens: Programação Orientada a Objetos (POO: encapsulamento, herança e polimorfismo), Python e Java (sintaxe e estruturas de controle)',
      '5.4 Banco de Dados: modelagem de dados (MER e normalização), linguagem SQL (DDL, DML e DCL), transações e propriedades ACID',
      '5.5 Experiência do Usuário (UX/UI): Design Centrado no Usuário (UCD), usabilidade, acessibilidade, prototipação e testes'
    ]
  }
];

const SCHEMA_QUESTAO = {
  type: 'OBJECT',
  properties: {
    titulo: {
      type: 'STRING',
      description: 'Título curto e objetivo da questão discursiva.'
    },
    subtopico: {
      type: 'STRING',
      description: 'Identificação exata do subtópico do edital abordado.'
    },
    textoMotivador: {
      type: 'STRING',
      description: 'Estudo de caso curto (1 parágrafo de 3 a 5 frases).'
    },
    comando: {
      type: 'STRING',
      description: 'Enunciado principal orientando a redação dissertativa entre 20 e 30 linhas, valendo 10,0 pontos.'
    },
    itens: {
      type: 'ARRAY',
      description: 'Lista de 2 a 3 comandos específicos (a, b, c) cuja soma de valores seja 10,0 pontos.',
      items: {
        type: 'OBJECT',
        properties: {
          letra: { type: 'STRING', description: 'Letra do item, ex.: a, b, c.' },
          descricao: { type: 'STRING', description: 'O que o candidato deve explicar/propor neste item.' },
          valor: { type: 'STRING', description: 'Pontuação do item, ex.: 3,5 pontos.' }
        },
        required: ['letra', 'descricao', 'valor']
      }
    },
    criteriosCorrecao: {
      type: 'ARRAY',
      description: 'Um critério técnico por item gerado, mapeado explicitamente à letra do item (ex.: "a) ...", "b) ...", "c) ..."), definindo exatamente o que o candidato precisa mencionar para pontuar naquele item.',
      items: { type: 'STRING' }
    }
  },
  required: ['titulo', 'subtopico', 'textoMotivador', 'comando', 'itens', 'criteriosCorrecao']
};

const SCHEMA_CORRECAO = {
  type: 'OBJECT',
  properties: {
    pontosAcertados: {
      type: 'ARRAY',
      description: 'Até 4 tópicos curtos de acertos técnicos.',
      items: { type: 'STRING' }
    },
    errosELacunas: {
      type: 'ARRAY',
      description: 'Até 4 tópicos curtos de erros conceituais, explicações rasas ou lacunas nos subitens.',
      items: { type: 'STRING' }
    },
    analiseGramatical: {
      type: 'STRING',
      description: 'Análise rigorosa e concisa de ortografia, acentuação, pontuação, crase, concordância, regência e adequação vocabular.'
    },
    analiseCoesaoCoerencia: {
      type: 'STRING',
      description: 'Análise concisa de coesão, coerência, clareza, concisão e estrutura dissertativa.'
    },
    trechosCorrigidos: {
      type: 'ARRAY',
      description: 'Até 5 trechos com desvio gramatical, inadequação ou falta de clareza e sua forma corrigida.',
      items: {
        type: 'OBJECT',
        properties: {
          trechoOriginal: { type: 'STRING' },
          formaCorrigida: { type: 'STRING' },
          explicacao: { type: 'STRING' }
        },
        required: ['trechoOriginal', 'formaCorrigida', 'explicacao']
      }
    },
    notaTecnica: {
      type: 'NUMBER',
      description: 'Nota técnica realista de 0.0 a 10.0 (peso 70%), descontando explicações rasas, incompletas ou omissões nos subitens.'
    },
    notaPortugues: {
      type: 'NUMBER',
      description: 'Nota de Língua Portuguesa e coesão de 0.0 a 10.0 (peso 30%), descontando erros de crase, concordância, regência, ortografia, termos inadequados e clareza.'
    },
    nota: {
      type: 'NUMBER',
      description: 'Nota final realista de 0.0 a 10.0 calculada por (0.7 * notaTecnica + 0.3 * notaPortugues), ajustada se fora de 20–30 linhas, sem inflar.'
    },
    veredito: {
      type: 'STRING',
      enum: ['Correta', 'Parcialmente Correta', 'Errada'],
      description: 'Veredito geral da resposta discursiva.'
    },
    resumoAvaliacao: {
      type: 'STRING',
      description: 'Síntese objetiva e realista do desempenho do candidato.'
    },
    guiaMelhoria: {
      type: 'ARRAY',
      description: 'Até 4 recomendações práticas curtas.',
      items: { type: 'STRING' }
    },
    espelhoCorrecao: {
      type: 'STRING',
      description: 'Resposta modelo nota 10 concisa (20 a 25 linhas) em parágrafos contínuos.'
    }
  },
  required: [
    'pontosAcertados',
    'errosELacunas',
    'analiseGramatical',
    'analiseCoesaoCoerencia',
    'trechosCorrigidos',
    'notaTecnica',
    'notaPortugues',
    'nota',
    'veredito',
    'resumoAvaliacao',
    'guiaMelhoria',
    'espelhoCorrecao'
  ]
};

/** Calcula estimativa de linhas (baseada em ~75 chars por linha + quebras), palavras e caracteres. */
function estimarLinhas(texto) {
  const bruto = String(texto || '');
  if (!bruto.length) return { linhas: 0, palavras: 0, caracteres: 0 };
  const paragrafos = bruto.split(/\r?\n/);
  const linhas = paragrafos.reduce((acc, p) => (p.trim().length === 0 ? acc : acc + Math.ceil(p.length / CHARS_POR_LINHA)), 0);
  const limpo = bruto.trim();
  const palavras = limpo ? limpo.split(/\s+/).length : 0;
  return { linhas, palavras, caracteres: bruto.length };
}

/** Remove eventuais cercas de código markdown e faz parse seguro de JSON. */
function parseJsonSeguro(texto) {
  let s = String(texto || '').trim();
  if (!s) throw new ErroApi('JSON_INVALIDO', 'A resposta da IA veio vazia.', 502, 'Resposta vazia recebida do Gemini.');
  if (s.startsWith('```')) {
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  try {
    return JSON.parse(s);
  } catch (e) {
    throw new ErroApi(
      'JSON_INVALIDO',
      'A resposta da IA veio em formato inesperado. Tente novamente (seu texto continua salvo).',
      502,
      e && e.message ? `JSON.parse: ${e.message}` : 'JSON inválido'
    );
  }
}

class ErroApi extends Error {
  constructor(codigo, message, status, detalhe) {
    super(message);
    this.codigo = codigo;
    this.status = status || 500;
    this.detalhe = detalhe || null;
  }
}

function escolherEixoESubtopico(eixoId, recentes) {
  const listaRecentes = Array.isArray(recentes) ? recentes.map((r) => String(r).toLowerCase()) : [];
  let eixo = EIXOS.find((e) => e.id === String(eixoId));
  if (!eixo) {
    eixo = EIXOS[Math.floor(Math.random() * EIXOS.length)];
  }
  const candidatos = eixo.subtopicos.filter((sub) => {
    const prefixo = sub.slice(0, 4).toLowerCase();
    return !listaRecentes.some((r) => r.includes(prefixo));
  });
  const pool = candidatos.length ? candidatos : eixo.subtopicos;
  const subtopicoFoco = pool[Math.floor(Math.random() * pool.length)];
  return { eixo, subtopicoFoco };
}

function validarQuestao(raw, eixo) {
  const obj = typeof raw === 'string' ? parseJsonSeguro(raw) : raw;
  if (!obj || typeof obj !== 'object') {
    throw new ErroApi('JSON_INVALIDO', 'Estrutura de questão inválida retornada pela IA.', 502);
  }
  const titulo = String(obj.titulo || '').trim();
  const subtopico = String(obj.subtopico || '').trim();
  const textoMotivador = String(obj.textoMotivador || '').trim();
  const comando = String(obj.comando || '').trim();
  const itens = Array.isArray(obj.itens)
    ? obj.itens
      .map((it) => ({
        letra: String((it && it.letra) || '').trim().toLowerCase().replace(/[^a-z]/g, '') || 'a',
        descricao: String((it && it.descricao) || '').trim(),
        valor: String((it && it.valor) || '').trim()
      }))
      .filter((it) => it.descricao)
    : [];
  const criteriosCorrecao = Array.isArray(obj.criteriosCorrecao)
    ? obj.criteriosCorrecao.map((c) => String(c || '').trim()).filter(Boolean)
    : [];

  if (!titulo || !textoMotivador || !comando || !itens.length) {
    throw new ErroApi('JSON_INVALIDO', 'A questão gerada veio incompleta. Clique em "Gerar Nova Questão" para tentar novamente.', 502);
  }

  return {
    id: 'disc-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    geradaEm: new Date().toISOString(),
    eixoId: eixo.id,
    eixoNome: eixo.nome,
    subtopico: subtopico || eixo.subtopicos[0],
    titulo,
    textoMotivador,
    comando,
    itens,
    criteriosCorrecao
  };
}

function limitarNota(valor, padrao) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return padrao;
  return Math.max(0, Math.min(10, Math.round(n * 10) / 10));
}

function validarCorrecao(raw) {
  const obj = typeof raw === 'string' ? parseJsonSeguro(raw) : raw;
  if (!obj || typeof obj !== 'object') {
    throw new ErroApi('JSON_INVALIDO', 'Estrutura de correção inválida retornada pela IA.', 502);
  }
  const vereditosValidos = ['Correta', 'Parcialmente Correta', 'Errada'];
  const veredito = vereditosValidos.includes(obj.veredito) ? obj.veredito : 'Parcialmente Correta';
  const notaBruta = limitarNota(obj.nota, 0);
  const temSubnotas = obj.notaTecnica !== undefined && obj.notaPortugues !== undefined && Number.isFinite(Number(obj.notaTecnica)) && Number.isFinite(Number(obj.notaPortugues));
  const notaTecnica = limitarNota(obj.notaTecnica, notaBruta);
  const notaPortugues = limitarNota(obj.notaPortugues, notaBruta);
  const notaPonderada = limitarNota(0.7 * notaTecnica + 0.3 * notaPortugues, notaBruta);
  const nota = temSubnotas ? Math.min(notaBruta, notaPonderada) : notaBruta;
  const status = nota >= 6 ? 'Aprovado' : 'Eliminado';
  const resumoAvaliacao = String(obj.resumoAvaliacao || '').trim() || `Nota final ${nota.toFixed(1)} (${veredito}).`;
  const pontosAcertados = Array.isArray(obj.pontosAcertados) ? obj.pontosAcertados.map((x) => String(x || '').trim()).filter(Boolean) : [];
  const errosELacunas = Array.isArray(obj.errosELacunas) ? obj.errosELacunas.map((x) => String(x || '').trim()).filter(Boolean) : [];
  const analiseGramatical = String(obj.analiseGramatical || '').trim();
  const analiseCoesaoCoerencia = String(obj.analiseCoesaoCoerencia || '').trim();
  const trechosCorrigidos = Array.isArray(obj.trechosCorrigidos)
    ? obj.trechosCorrigidos
      .map((t) => ({
        trechoOriginal: String((t && t.trechoOriginal) || '').trim(),
        formaCorrigida: String((t && t.formaCorrigida) || '').trim(),
        explicacao: String((t && t.explicacao) || '').trim()
      }))
      .filter((t) => t.trechoOriginal || t.formaCorrigida)
    : [];
  const guiaMelhoria = Array.isArray(obj.guiaMelhoria) ? obj.guiaMelhoria.map((x) => String(x || '').trim()).filter(Boolean) : [];
  const espelhoCorrecao = String(obj.espelhoCorrecao || '').trim();

  if (!resumoAvaliacao || !espelhoCorrecao) {
    throw new ErroApi('JSON_INVALIDO', 'A correção retornou incompleta. Tente reenviar (seu texto continua salvo).', 502);
  }

  return {
    veredito,
    nota,
    notaTecnica,
    notaPortugues,
    status,
    resumoAvaliacao,
    pontosAcertados,
    errosELacunas,
    analiseGramatical,
    analiseCoesaoCoerencia,
    trechosCorrigidos,
    guiaMelhoria,
    espelhoCorrecao
  };
}

function construirPromptGeracao(eixo, subtopicoFoco) {
  const systemInstruction = [
    'Você é examinador da Fundação Cesgranrio (SEMA/MT — Analista em Tecnologia da Informação). Escreva em português brasileiro formal.',
    'Crie 1 questão discursiva INÉDITA (nível superior) focada EXCLUSIVAMENTE no subtópico de TI informado (nunca cobre legislação ambiental como foco técnico).',
    'Estruture com 1 parágrafo curto de estudo de caso (máx. 80 palavras) e 2 a 3 itens (a, b, c) somando 10,0 pontos para redação de 20 a 30 linhas.',
    'Retorne APENAS um JSON válido neste formato exato: {"titulo":"...","subtopico":"...","textoMotivador":"1 parágrafo curto (máx. 80 palavras)","comando":"...","itens":[{"letra":"a","descricao":"...","valor":"5,0 pontos"},{"letra":"b","descricao":"...","valor":"5,0 pontos"}],"criteriosCorrecao":["a) ...","b) ..."]}',
    'criteriosCorrecao: gere exatamente um critério técnico por item (mesma quantidade e mesmas letras de "itens"), iniciando cada um com a letra do item (ex.: "a) ...", "b) ...", "c) ..."), definindo exatamente o que o candidato precisa mencionar para pontuar naquele item.'
  ].join('\n');

  const input = [
    `Eixo sorteado: ${eixo.id} — ${eixo.nome}`,
    `Subtópico sorteado: ${subtopicoFoco}`
  ].join('\n');

  return { systemInstruction, input };
}

function construirPromptCorrecao(questao, resposta, metricas) {
  const systemInstruction = [
    'Você é avaliador rigoroso, justo e realista da Fundação Cesgranrio corrigindo a Prova Discursiva da SEMA/MT (Perfil 2: Analista em TI, item 7.1.3 do edital: 0,0 a 10,0; mínimo 6,0). Nunca infle a nota por educação.',
    '1. Avaliação Técnica (70% da nota — notaTecnica): verifique se o candidato respondeu corretamente a todos os subitens (a, b, c) conforme seus valores. Use os CRITÉRIOS mapeados por item (a, b, c) informados na questão como espelho principal de pontuação da notaTecnica: pontue cada item conforme o que o critério correspondente exige. Se a resposta estiver certa na direção geral, mas rasa, genérica ou incompleta em algum ponto, desconte proporcionalmente em vez de dar nota máxima; penalize erros conceituais e subitens omitidos.',
    '2. Língua Portuguesa (30% da nota — notaPortugues): avalie norma-padrão (texto digitado sem corretor). Desconte de forma moderada e justa (~0,4 a 0,8 na notaPortugues por desvio claro, conforme gravidade e recorrência) quando houver erros de crase, concordância, regência, ortografia, acentuação, pontuação, uso inadequado de termos ou falhas de coesão e clareza.',
    '3. Calibração da Nota Final (nota = 0,7 * notaTecnica + 0,3 * notaPortugues, ajustada se fora de 20–30 linhas; nota 0,0 se houver identificação ou texto inarticulado):',
    '- 9,0 a 10,0: resposta completa em todos os subitens, tecnicamente precisa/profunda e praticamente sem erros de português.',
    '- 7,0 a 8,5: boa resposta técnica, mas com explicações um pouco rasas em algum item ou com alguns deslizes de português.',
    '- 6,0 a 6,9: atingiu o mínimo, mas deixou lacunas importantes ou teve vários erros de escrita.',
    '- Abaixo de 6,0: erros conceituais graves, fuga parcial do tema ou não respondeu partes essenciais.',
    'Limites de tamanho: pontosAcertados, errosELacunas e guiaMelhoria com até 3 tópicos curtos cada; trechosCorrigidos com até 4 itens; analiseGramatical e analiseCoesaoCoerencia com 2 a 3 frases objetivas; espelhoCorrecao em 3 parágrafos contínuos totalizando 190 a 240 palavras (~20 a 25 linhas de 75 caracteres).',
    'Retorne APENAS um JSON válido com estas chaves nesta ordem: {"pontosAcertados":["..."],"errosELacunas":["..."],"analiseGramatical":"...","analiseCoesaoCoerencia":"...","trechosCorrigidos":[{"trechoOriginal":"...","formaCorrigida":"...","explicacao":"..."}],"notaTecnica":0.0,"notaPortugues":0.0,"nota":0.0,"veredito":"Correta|Parcialmente Correta|Errada","resumoAvaliacao":"...","guiaMelhoria":["..."],"espelhoCorrecao":"..."}'
  ].join('\n');

  const itensTxt = Array.isArray(questao.itens)
    ? questao.itens.map((it) => `${it.letra}) ${it.descricao} (${it.valor})`).join('\n')
    : '';

  const input = [
    `EIXO: ${questao.eixoId || ''} — ${questao.eixoNome || ''} | SUBTÓPICO: ${questao.subtopico || ''}`,
    `TÍTULO: ${questao.titulo || ''}`,
    `TEXTO MOTIVADOR:\n${questao.textoMotivador || ''}`,
    `COMANDO:\n${questao.comando || ''}`,
    itensTxt ? `ITENS:\n${itensTxt}` : '',
    Array.isArray(questao.criteriosCorrecao) && questao.criteriosCorrecao.length
      ? `CRITÉRIOS POR ITEM (espelho principal da notaTecnica):\n${questao.criteriosCorrecao.join('\n')}`
      : '',
    `MÉTRICAS: ${metricas.linhas} linhas estimadas, ${metricas.palavras} palavras, ${metricas.caracteres} caracteres.`,
    `RESPOSTA DO CANDIDATO:\n"""\n${resposta}\n"""`
  ].filter(Boolean).join('\n\n');

  return { systemInstruction, input };
}

function traduzirErroGemini(err) {
  if (err instanceof ErroApi) return err;
  const msg = String((err && (err.detalhe || err.message)) || err || '').trim();
  const status = err && (err.status || err.statusCode || (err.error && err.error.code));
  const detalhe = (status && !msg.startsWith('HTTP ')) ? `HTTP ${status}${msg ? `: ${msg}` : ''}` : (msg || (status ? `HTTP ${status}` : 'Erro desconhecido'));
  if (/abort|timeout|timed out/i.test(msg)) {
    return new ErroApi('TIMEOUT', 'A API do Gemini demorou demais para responder. Tente novamente em instantes.', 504, detalhe);
  }
  if (status === 429 || /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    return new ErroApi('COTA_EXCEDIDA', 'Limite de cota ou requisições da API do Gemini atingido. Aguarde cerca de 1 minuto e tente novamente.', 429, detalhe);
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|invalid api key|permission denied|unauthenticated/i.test(msg)) {
    return new ErroApi('CHAVE_INVALIDA', 'A chave GEMINI_API_KEY configurada é inválida ou não tem permissão.', 401, detalhe);
  }
  return new ErroApi('ERRO_GEMINI', 'Não foi possível concluir a chamada à API do Gemini agora. Tente novamente.', 502, detalhe);
}

function extrairTextoResposta(data) {
  if (!data || typeof data !== 'object') return '';

  if (Array.isArray(data.candidates) && data.candidates.length) {
    const cand = data.candidates[0];
    const parts = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
    const textos = parts
      .filter((p) => p && !p.thought && typeof p.text === 'string')
      .map((p) => p.text);
    if (textos.length) return textos.join('\n');

    const motivo = (data.promptFeedback && data.promptFeedback.blockReason) || (cand && cand.finishReason) || '';
    if (motivo) {
      throw new ErroApi('RESPOSTA_VAZIA_IA', 'A resposta da IA foi bloqueada ou veio sem conteúdo.', 502, `Motivo Gemini: ${motivo}`);
    }
  }

  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text;
  }
  if (Array.isArray(data.outputs)) {
    const partes = data.outputs
      .filter((o) => o && o.type === 'text' && typeof o.text === 'string')
      .map((o) => o.text);
    if (partes.length) return partes.join('\n');
  }
  if (Array.isArray(data.steps)) {
    for (let i = data.steps.length - 1; i >= 0; i--) {
      const step = data.steps[i];
      if (!step || !Array.isArray(step.content)) continue;
      if (step.type && step.type !== 'model_output') continue;
      const partes = step.content
        .filter((p) => p && p.type === 'text' && typeof p.text === 'string')
        .map((p) => p.text);
      if (partes.length) return partes.join('\n');
    }
  }
  return '';
}

function construirThinkingConfig(model, thinkingBudget) {
  if (/^gemini-2\.5/i.test(model)) {
    return { thinkingBudget: typeof thinkingBudget === 'number' ? thinkingBudget : 0 };
  }
  if (/flash-lite/i.test(model)) {
    return { thinkingLevel: 'minimal' };
  }
  return { thinkingLevel: 'low' };
}

async function executarRequisicaoGemini({ model, apiKey, systemInstruction, input, maxOutputTokens, thinkingBudget, responseSchema, timeoutMs }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim()
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }]
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: input }]
          }
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          ...(responseSchema ? { responseSchema } : {}),
          maxOutputTokens,
          thinkingConfig: construirThinkingConfig(model, thinkingBudget)
        }
      }),
      signal: controller.signal
    });

    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      let msg = txt;
      try {
        const j = JSON.parse(txt);
        msg = (j && j.error && j.error.message) || (j && j.message) || txt;
      } catch (e) { /* texto puro */ }
      const errHttp = new Error(`HTTP ${resp.status}${msg ? `: ${msg}` : ''}`);
      errHttp.status = resp.status;
      errHttp.detalhe = errHttp.message;
      throw errHttp;
    }

    const data = await resp.json();
    return extrairTextoResposta(data);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new ErroApi(
        'TIMEOUT',
        'A API do Gemini demorou demais para responder. Tente novamente em instantes.',
        504,
        `AbortError: timeout após ${timeoutMs}ms (${model})`
      );
    }
    throw traduzirErroGemini(err);
  } finally {
    clearTimeout(timer);
  }
}

async function chamarGemini({ systemInstruction, input, maxOutputTokens, thinkingBudget, responseSchema }) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  if (!apiKey.trim()) {
    throw new ErroApi(
      'SEM_CHAVE',
      'Chave da API do Gemini não configurada no servidor. Defina GEMINI_API_KEY no arquivo .env (local) ou nas variáveis de ambiente da Vercel.',
      503,
      'Variável GEMINI_API_KEY ausente.'
    );
  }

  const model = resolverModelo();
  try {
    return await executarRequisicaoGemini({
      model,
      apiKey,
      systemInstruction,
      input,
      maxOutputTokens,
      thinkingBudget,
      responseSchema,
      timeoutMs: TIMEOUT_PRIMARIO_MS
    });
  } catch (err) {
    const podeFallback = model !== MODELO_FALLBACK && (
      err.codigo === 'TIMEOUT' ||
      err.status === 502 ||
      err.status === 503 ||
      err.status === 504
    );
    if (!podeFallback) throw err;

    console.warn('Fallback Gemini acionado:', model, '->', MODELO_FALLBACK, err.detalhe || err.message);
    return executarRequisicaoGemini({
      model: MODELO_FALLBACK,
      apiKey,
      systemInstruction,
      input,
      maxOutputTokens,
      thinkingBudget: 0,
      responseSchema,
      timeoutMs: TIMEOUT_FALLBACK_MS
    });
  }
}

async function lerBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return parseJsonSeguro(req.body);
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (chunk) => {
      dados += chunk;
      if (dados.length > 200000) {
        reject(new ErroApi('PAYLOAD_GRANDE', 'Requisição excede o tamanho máximo permitido.', 413));
      }
    });
    req.on('end', () => {
      if (!dados.trim()) return resolve({});
      try { resolve(JSON.parse(dados)); } catch (e) {
        reject(new ErroApi('BODY_INVALIDO', 'Corpo da requisição não é um JSON válido.', 400));
      }
    });
    req.on('error', () => reject(new ErroApi('ERRO_REDE', 'Falha ao ler os dados da requisição.', 400)));
  });
}

function enviarJson(res, status, payload) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(payload);
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    return enviarJson(res, 405, { erro: 'Método não permitido. Use POST.', codigo: 'METODO_INVALIDO' });
  }

  try {
    const body = await lerBody(req);
    const acao = body && body.acao;

    if (acao === 'gerar') {
      const { eixo, subtopicoFoco } = escolherEixoESubtopico(body.eixoId, body.recentes);
      const { systemInstruction, input } = construirPromptGeracao(eixo, subtopicoFoco);
      const bruto = await chamarGemini({
        systemInstruction,
        input,
        maxOutputTokens: MAX_TOKENS_GERACAO,
        thinkingBudget: 0,
        responseSchema: SCHEMA_QUESTAO
      });
      const questao = validarQuestao(bruto, eixo);
      return enviarJson(res, 200, { questao });
    }

    if (acao === 'corrigir') {
      const questao = body.questao;
      const resposta = typeof body.resposta === 'string' ? body.resposta : '';
      if (!questao || typeof questao !== 'object' || !questao.comando) {
        throw new ErroApi('QUESTAO_INVALIDA', 'Dados da questão discursiva ausentes ou inválidos.', 400);
      }
      if (!resposta.trim()) {
        throw new ErroApi('RESPOSTA_VAZIA', 'Escreva sua resposta antes de enviar para correção.', 400);
      }
      if (resposta.length > MAX_RESPOSTA_CHARS) {
        throw new ErroApi('RESPOSTA_LONGA', `A resposta excedeu o limite de ${MAX_RESPOSTA_CHARS} caracteres.`, 400);
      }
      const metricas = estimarLinhas(resposta);
      const { systemInstruction, input } = construirPromptCorrecao(questao, resposta, metricas);
      const bruto = await chamarGemini({
        systemInstruction,
        input,
        maxOutputTokens: MAX_TOKENS_CORRECAO,
        thinkingBudget: 512,
        responseSchema: SCHEMA_CORRECAO
      });
      const correcao = validarCorrecao(bruto);
      return enviarJson(res, 200, { correcao, metricas });
    }

    throw new ErroApi('ACAO_INVALIDA', 'Ação inválida. Use "gerar" ou "corrigir".', 400);
  } catch (error) {
    console.error("Erro detalhado Gemini:", error);
    const tratado = error instanceof ErroApi ? error : traduzirErroGemini(error);
    const detalhe = tratado.detalhe || (error && error.message) || (error && error.status ? `HTTP ${error.status}` : 'Erro desconhecido');
    return enviarJson(res, tratado.status || 500, {
      erro: tratado.message,
      codigo: tratado.codigo || 'ERRO_INTERNO',
      detalhe
    });
  }
}

handler.EIXOS = EIXOS;
handler.estimarLinhas = estimarLinhas;
handler.construirThinkingConfig = construirThinkingConfig;
handler.extrairTextoResposta = extrairTextoResposta;
handler.extrairTextoInteraction = extrairTextoResposta;
handler.validarQuestao = validarQuestao;
handler.validarCorrecao = validarCorrecao;
handler.parseJsonSeguro = parseJsonSeguro;
handler.ErroApi = ErroApi;
handler.config = { maxDuration: 60 };
handler.maxDuration = 60;

module.exports = handler;
