#!/usr/bin/env node
/* Gera data/mapa-temas.json: liga cada item do cronograma (id) a disciplina, assunto e tags de busca.
 * É o que faz o botão "Praticar questões" abrir a aba Questões já filtrada, e o botão "Gerar as 10 questões de hoje" montar o conjunto.
 *
 * Uso:  node scripts/gerar-mapa-temas.js
 * Rode de novo sempre que mudar o cronograma ou o banco de questões: o script também mede quantas questões existem para
 * cada tema ("qtd" e "nivel"), para o botão avisar quando ainda não há questões de um assunto.
 *
 * Para ajustar um item na mão, edite data/mapa-temas.json e acrescente  "manual": true  nele: o script não sobrescreve.
 * Para mudar as regras (que título vira que tema), edite a lista REGRAS abaixo.
 *
 * Campos de cada item:
 *   disciplina, assunto, tags[]  -> filtro de abertura (tags viram a busca por texto, com "ou" entre elas)
 *   rel {disciplina, assunto}    -> "tema próximo": usado só quando não há questões do tema em si
 *   status                       -> "erradas" abre o caderno de erros
 *   acao                         -> "hoje" (botão das 10 questões do dia) ou "simulado" (abre o simulado já preenchido, com qtd) */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const raiz = path.join(__dirname, '..');
const manual = require(path.join(raiz, 'js/questoes/adapters/manual.js'));

// ---------- apelidos para as regras ----------
const SEG = 'Segurança da Informação', SO = 'Sistemas Operacionais', IA = 'IA e Dados (Aprendizado de Máquina)', BD = 'Banco de Dados';
const PT_GERAL = { disciplina: 'Português', assunto: 'Interpretação e linguagens (ENEM)' };   // treino geral de Português (ENEM)
const HUMANAS = { disciplina: 'Humanas (ENEM)', assunto: 'Ciências Humanas (ENEM)' };
const ti = (assunto, tags, rel) => ({ disciplina: 'TI', assunto, tags: tags || [], rel });
const ger = (disciplina, assunto, tags, rel) => ({ disciplina, assunto, tags: tags || [], rel });

// ---------- regras: [regex do título, tema]. A primeira que casar vale. ----------
const REGRAS = [
  // ações especiais
  [/^10 questões de TI do dia/, { acao: 'hoje' }],
  [/^Simulado cronometrado de 40 questões de TI/, { acao: 'simulado', disciplina: 'TI', qtd: 40 }],
  [/^Simulado de 30 questões de Gerais e Básicos/, { acao: 'simulado', disciplina: '__gerais', qtd: 30 }],
  [/^Simulado de 30 questões de TI/, { acao: 'simulado', disciplina: 'TI', qtd: 30 }],
  // revisões e conjuntos de questões
  [/^(Caderno de erros|Revisão dos erros)/, { status: 'erradas' }],
  [/^Refazer questões erradas de/, { status: 'erradas', disciplina: 'TI' }],
  [/^30 questões mistas/, {}],
  [/^Revisão de Segurança/, ti(SEG)],
  [/^Revisão de DevOps e Arquitetura/, ti('DevOps')],
  [/^Revisão de IA e Dados/, ti(IA)],
  [/^Revisão de Emergentes e Gestão/, ti('ITIL')],
  [/^Revisão de BD\/SQL/, ti(BD)],
  [/^Revisão de SO e POO/, ti(SO)],
  [/^Lei seca: LC 112/, ger('Legislação', 'LC 112/02', ['ética funcional'])],
  [/^Lei seca: LC 04\/90/, ger('Legislação', 'LC 04/90', ['estatuto'])],
  [/^25 questões de Segurança/, ti(SEG)],
  [/^(30|35) questões de TI$|^35 questões \(IA|^40 questões \(ITIL/, { disciplina: 'TI' }],

  // Segurança
  [/LGPD/, ti('LGPD', ['lgpd', 'proteção de dados', 'dados pessoais', 'privacidade'], { disciplina: 'TI', assunto: SEG })],
  [/Segurança da Informação: Conceitos/, ti(SEG, ['confidencialidade', 'integridade', 'disponibilidade', 'autenticação'])],
  [/Ataques e Malwares/, ti(SEG, ['malware', 'vírus', 'ataque', 'phishing', 'ransomware'])],
  [/Pentest|Vulnerabilidades/, ti(SEG, ['penetração', 'pentest', 'vulnerabilidade', 'exploit', 'fuzz'])],
  [/Criptografia/, ti(SEG, ['criptografia', 'hash', 'certificado', 'chave pública', 'assinatura digital'])],
  [/Zero Trust|Firewall/, ti(SEG, ['firewall', 'zero trust', 'intrusão', 'ids'])],
  [/Riscos|BCP|NBR 22313/, ti(SEG, ['continuidade', 'risco', 'desastre'])],
  // Sistemas operacionais e redes
  [/DNS\/DHCP/, ti('Redes', ['dns', 'dhcp'])],
  [/SO: Fundamentos/, ti(SO, ['sistema operacional', 'kernel'])],
  [/SO: Tipos/, ti(SO, ['tipos de sistema', 'multiprogramação', 'tempo real'])],
  [/Gerência do Processador/, ti(SO, ['escalonamento', 'processador', 'round robin'])],
  [/SO: Processo/, ti(SO, ['processo', 'thread'])],
  [/Gerência de Memória/, ti(SO, ['memória', 'paginação', 'segmentação'])],
  [/Sistema de Arquivos/, ti(SO, ['arquivo', 'diretório'])],
  [/Linux/, ti(SO, ['linux', 'shell', 'unix'])],
  [/Windows Server/, ti(SO, ['active directory', 'windows', 'domínio'])],
  // DevOps
  [/DevOps/, ti('DevOps', ['devops', 'integração contínua', 'entrega contínua'])],
  [/CI\/CD/, ti('DevOps', ['ci/cd', 'integração contínua', 'pipeline'])],
  [/Docker/, ti('DevOps', ['docker', 'container', 'imagem'])],
  [/Kubernetes/, ti('DevOps', ['kubernetes', 'pod', 'cluster', 'orquestração'])],
  [/^Git /, ti('DevOps', ['git', 'versionamento'])],
  // Arquitetura e ágil
  [/Scrum/, ti('Metodologias Ágeis', ['scrum', 'sprint', 'product owner'])],
  [/^XP /, ti('Metodologias Ágeis', ['extreme programming', 'xp', 'refatoração'])],
  [/Kanban/, ti('Metodologias Ágeis', ['kanban', 'wip'])],
  [/Padrões de Projeto/, ti('Padrões de Projeto', ['padrão de projeto', 'singleton', 'adapter', 'design pattern'], { disciplina: 'TI', assunto: 'Programação' })],
  [/Microsserviços|SOA|SOAP|API REST/, ti('Arquitetura de Software', ['microsserviços', 'soa', 'soap', 'rest', 'web service'])],
  // IA e dados
  [/^IA \d|PLN|Visão Computacional/, ti(IA, ['inteligência artificial', 'aprendizado', 'rede neural', 'linguagem natural', 'visão computacional'])],
  [/Big Data|Hadoop|NoSQL|ETL|Modelo Dimensional/, ti('Big Data e BI', ['big data', 'hadoop', 'nosql', 'etl', 'data warehouse', 'dimensional'], { disciplina: 'TI', assunto: BD })],
  // Banco de dados
  [/Banco de Dados:|^SQL/, ti(BD, ['sql', 'normalização', 'relacional', 'entidade', 'transação', 'acid'])],
  // Gestão e emergentes
  [/IoT|Edge/, ti('IoT e Edge', ['iot', 'internet das coisas', 'edge', 'sensor'])],
  [/Blockchain/, ti('Blockchain', ['blockchain', 'bitcoin', 'consenso'])],
  [/ITIL/, ti('ITIL', ['itil', 'incidente', 'problema', 'serviço'])],
  [/COBIT|Alinhamento estratégico/, ti('COBIT e governança de TI', ['cobit', 'governança'])],
  // Programação, UX
  [/Estruturas de dados/, ti('Algoritmos e Estruturas de Dados', ['pilha', 'fila', 'árvore', 'ordenação', 'busca', 'hash'])],
  [/Complexidade/, ti('Algoritmos e Estruturas de Dados', ['complexidade', 'notação', 'algoritmo'])],
  [/Python POO/, ti('Programação', ['orientação a objetos', 'classe', 'herança', 'polimorfismo', 'encapsulamento'])],
  [/UX|WCAG/, ti('UX e Acessibilidade', ['usabilidade', 'acessibilidade', 'wcag', 'emag'])],

  // Gerais
  [/História de MT 9/, ger('História de MT', 'História de MT', ['guerra do paraguai', 'tríplice aliança'], HUMANAS)],
  [/História de MT 1[01]/, ger('História de MT', 'História de MT', ['economia', 'erva-mate', 'pós-guerra'], HUMANAS)],
  [/História de MT 12/, ger('História de MT', 'História de MT', ['guarani', 'cultura'], HUMANAS)],
  [/História de MT 13/, ger('História de MT', 'História de MT', ['coronelismo'], HUMANAS)],
  [/História de MT 14/, ger('História de MT', 'História de MT', ['primeira república'], HUMANAS)],
  [/História de MT 15/, ger('História de MT', 'História de MT', ['era vargas', 'estado novo'], HUMANAS)],
  [/História de MT 16/, ger('História de MT', 'História de MT', ['política fundiária', 'conflito'], HUMANAS)],
  [/História de MT 17/, ger('História de MT', 'História de MT', ['divisão do estado', 'mato grosso do sul'], HUMANAS)],
  [/Geografia de MT: Aspectos Naturais/, ger('Geografia de MT', 'Geografia de MT', ['clima', 'relevo', 'hidrografia', 'vegetação'], HUMANAS)],
  [/Geografia de MT: Econ/, ger('Geografia de MT', 'Geografia de MT', ['economia', 'agropecuária', 'indústria'], HUMANAS)],
  [/Geografia de MT: Popula/, ger('Geografia de MT', 'Geografia de MT', ['população', 'migração', 'urbanização'], HUMANAS)],
  [/LC 112\/02/, ger('Legislação', 'LC 112/02', ['ética funcional', 'servidor'])],
  [/LC 04\/90/, ger('Legislação', 'LC 04/90', ['estatuto', 'servidor'])],
  [/LC 38\/95/, ger('Legislação', 'LC 38/95', ['meio ambiente', 'licenciamento'])],
  [/Assédio/, ger('Ética e Filosofia', 'Ética', ['assédio'])],
  [/Epistemologias|Racionalismo/, ger('Ética e Filosofia', 'Filosofia', ['racionalismo', 'empirismo', 'conhecimento'])],
  // Português
  [/Compreensão e Interpretação|Coesão/, ger('Português', 'Interpretação e linguagens (ENEM)', [])],
  [/^Português: Concordância/, ger('Português', 'Gramática', ['concordância'], PT_GERAL)],
  [/^Português: Crase/, ger('Português', 'Gramática', ['crase'], PT_GERAL)],
  [/^Português: Regência/, ger('Português', 'Gramática', ['regência'], PT_GERAL)],
  [/^Português: Pontuação/, ger('Português', 'Gramática', ['pontuação'], PT_GERAL)],
  [/^Português: Colocação Pronominal/, ger('Português', 'Gramática', ['colocação pronominal'], PT_GERAL)],
  [/^Português: (Sintaxe|Sujeito)/, ger('Português', 'Gramática', ['sintaxe', 'sujeito'], PT_GERAL)],
  [/^Português: Morfologia/, ger('Português', 'Gramática', ['morfologia'], PT_GERAL)],
  [/^Português:/, ger('Português', 'Gramática', [], PT_GERAL)]
];

// ---------- busca (mesma lógica de js/questoes/filtro.js) ----------
const semAcento = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const contem = (alvo, p) => (p.length <= 4 ? new RegExp('(^|[^a-z0-9])' + p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).test(alvo) : alvo.includes(p));
const casaTexto = (alvo, texto) => texto.split('|').map((g) => semAcento(g).split(/\s+/).filter(Boolean)).filter((g) => g.length).some((g) => g.every((p) => contem(alvo, p)));
const indiceDe = (q) => semAcento([q.enunciado, q.assunto, q.disciplina, q.banca, q.orgao, q.cargo, (q.tags || []).join(' '), q.alternativas.map((a) => a.texto).join(' ')].join(' '));

function lerBanco() {
  const lista = [];
  for (const arq of ['data/questoes.json', 'data/questoes-ia.json']) {
    const p = path.join(raiz, arq);
    if (!fs.existsSync(p)) continue;
    (JSON.parse(fs.readFileSync(p, 'utf8')).questoes || []).map(manual.normalizar).filter(Boolean).forEach((q) => lista.push(Object.assign(q, { _i: indiceDe(q) })));
  }
  return lista;
}

function contar(lista, disciplina, assunto, texto) {
  return lista.filter((q) => (!disciplina || q.disciplina === disciplina) && (!assunto || q.assunto === assunto) && (!texto || casaTexto(q._i, texto))).length;
}

/** Em que nível há questões: exato (assunto + tags), assunto, tema próximo (rel) ou nenhum. Mesma ordem usada pela aba Questões. */
function medir(m, lista) {
  if (m.acao || m.status || !m.disciplina) return null;
  const texto = (m.tags || []).join('|');
  let n = contar(lista, m.disciplina, m.assunto, texto);
  if (n) return { nivel: 'exato', qtd: n };
  if (m.assunto && texto) { n = contar(lista, m.disciplina, m.assunto, ''); if (n) return { nivel: 'assunto', qtd: n }; }
  if (m.rel) { n = contar(lista, m.rel.disciplina, m.rel.assunto, ''); if (n) return { nivel: 'proximo', qtd: n }; }
  return { nivel: 'nenhum', qtd: 0 };
}

// ---------- geração ----------
const cron = JSON.parse(fs.readFileSync(path.join(raiz, 'data/cronograma.json'), 'utf8'));
const saida = path.join(raiz, 'data/mapa-temas.json');
const antigos = fs.existsSync(saida) ? (JSON.parse(fs.readFileSync(saida, 'utf8')).itens || {}) : {};
const lista = lerBanco();
const itens = {};
const semRegra = [];
const nivelConta = {};
let total = 0;

cron.semanas.forEach((s) => s.dias.forEach((d) => d.blocos.forEach((b) => b.itens.forEach((i) => {
  total++;
  if (antigos[i.id] && antigos[i.id].manual) { itens[i.id] = antigos[i.id]; return; }
  if (i.categoria === 'Redação') return;                       // sem questões para redação
  const regra = REGRAS.find(([rx]) => rx.test(i.titulo));
  if (!regra) { if (['TI', 'Gerais', 'Básicos', 'Resumo'].includes(i.categoria)) semRegra.push(i.titulo); return; }
  const m = Object.assign({ rotulo: i.titulo }, JSON.parse(JSON.stringify(regra[1])));
  if (m.tags && !m.tags.length) delete m.tags;
  if (!m.rel) delete m.rel;
  if (!m.assunto) delete m.assunto;
  const med = medir(m, lista);
  if (med) { m.nivel = med.nivel; m.qtd = med.qtd; nivelConta[med.nivel] = (nivelConta[med.nivel] || 0) + 1; }
  itens[i.id] = m;
}))));

const versao = crypto.createHash('sha1').update(JSON.stringify(itens)).digest('hex').slice(0, 10);
fs.writeFileSync(saida, JSON.stringify({ versao, geradoEm: new Date().toISOString(), itens }, null, 1));
console.log('Mapa gravado:', path.relative(raiz, saida), '|', Object.keys(itens).length, 'de', total, 'itens | versão', versao);
console.log('Cobertura de questões por tema:', nivelConta);
if (semRegra.length) console.log('ATENÇÃO, aulas sem regra (sem botão):', [...new Set(semRegra)]);
