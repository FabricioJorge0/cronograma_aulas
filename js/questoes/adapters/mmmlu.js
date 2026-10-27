/* Adaptador MMMLU (OpenAI, licença MIT): converte uma linha do CSV "mmlu_PT-BR.csv" para o formato único de questão.
 * Serve tanto no navegador (window.Questoes.adaptadores.mmmlu) quanto no Node (require), usado por scripts/importar-questoes.js.
 * Só entram os assuntos que fazem sentido para o edital (computação, lógica, filosofia e ética). */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else {
    raiz.Questoes = raiz.Questoes || {};
    raiz.Questoes.adaptadores = raiz.Questoes.adaptadores || {};
    raiz.Questoes.adaptadores.mmmlu = fabrica();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // assunto do MMLU -> disciplina e assunto do nosso site
  const MAPA = {
    computer_security:            { disciplina: 'TI', assunto: 'Segurança da Informação' },
    machine_learning:             { disciplina: 'TI', assunto: 'IA e Dados (Aprendizado de Máquina)' },
    formal_logic:                 { disciplina: 'TI', assunto: 'Lógica' },
    college_computer_science:     { disciplina: 'TI', assunto: null },   // assunto definido pelas palavras-chave abaixo
    high_school_computer_science: { disciplina: 'TI', assunto: null },
    philosophy:                   { disciplina: 'Ética e Filosofia', assunto: 'Filosofia' },
    business_ethics:              { disciplina: 'Ética e Filosofia', assunto: 'Ética' },
    logical_fallacies:            { disciplina: 'Ética e Filosofia', assunto: 'Falácias lógicas' }
  };

  // Para as questões gerais de computação, tenta descobrir o assunto pelas palavras do enunciado.
  const REGRAS = [
    ['Sistemas Operacionais', /sistema operacional|processo|thread|escalonamento|mem[óo]ria virtual|pagina[çc][ãa]o|deadlock|sem[áa]foro|mutex|kernel/i],
    ['Redes', /\brede|protocolo|tcp|\bip\b|roteador|pacote|ethernet|\bdns\b|http|lan\b|wifi/i],
    ['Banco de Dados', /banco de dados|\bsql\b|relacional|transa[çc][ãa]o|[íi]ndice|consulta/i],
    ['Algoritmos e Estruturas de Dados', /algoritmo|complexidade|\bo\(|[áa]rvore|grafo|\blista|\bpilha|\bfila|hash|ordena[çc][ãa]o|busca|recurs/i],
    ['Arquitetura de Computadores', /\bcpu\b|processador|\bcache\b|registrador|pipeline|instru[çc][ãa]o|assembly|bits?\b|endere[çc]/i],
    ['Programação', /programa|fun[çc][ãa]o|vari[áa]vel|classe|objeto|c[óo]digo|\bloop|compilador|m[ée]todo/i]
  ];

  function assuntoComputacao(texto) {
    for (const [nome, rx] of REGRAS) if (rx.test(texto)) return nome;
    return 'Ciência da Computação (geral)';
  }

  /** bruto: { Question, A, B, C, D, Answer, Subject } mais o número da linha em "indice". */
  function normalizar(bruto) {
    const m = MAPA[bruto.Subject];
    if (!m) return null;
    const letras = ['A', 'B', 'C', 'D'];
    const alternativas = letras.map((l) => ({ letra: l, texto: String(bruto[l] == null ? '' : bruto[l]).trim() }));
    if (!bruto.Question || alternativas.some((a) => !a.texto) || !letras.includes(bruto.Answer)) return null;
    const enunciado = String(bruto.Question).trim();
    return {
      id: 'mmmlu-' + bruto.Subject + '-' + bruto.indice,
      enunciado,
      alternativas,
      gabarito: bruto.Answer,
      comentario: '',
      tipo: 'multipla_escolha',
      banca: null, ano: null, orgao: null, cargo: null,
      disciplina: m.disciplina,
      assunto: m.assunto || assuntoComputacao(enunciado + ' ' + alternativas.map((a) => a.texto).join(' ')),
      tags: ['mmmlu', bruto.Subject],
      dificuldade: null,
      fonte: 'MMMLU PT-BR (OpenAI, licença MIT): tradução de prova universitária',
      urlOriginal: 'https://huggingface.co/datasets/openai/MMMLU',
      geradaPorIA: false
    };
  }

  return { id: 'mmmlu', nome: 'MMMLU PT-BR', assuntosAceitos: Object.keys(MAPA), normalizar };
});
