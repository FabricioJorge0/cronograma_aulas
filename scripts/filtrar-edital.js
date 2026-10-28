/* Separa as questões do banco aberto (data/questoes.json) que NÃO são do edital da SEMA-MT (Analista em TI, Perfil 2).
 * As que sobram ficam no banco; as demais vão para data/reserva/questoes-fora-do-edital.json (não é carregado pelo site).
 * Uso: node scripts/filtrar-edital.js          (mostra o resumo, não grava)
 *      node scripts/filtrar-edital.js --gravar (grava os dois arquivos)
 * Depois rode: node scripts/gerar-mapa-temas.js
 * As questões escritas para o edital (data/questoes-ia.json) não passam por este filtro. */
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');
const gravar = process.argv.includes('--gravar');
const arqBanco = path.join(raiz, 'data/questoes.json');
const arqReserva = path.join(raiz, 'data/reserva/questoes-fora-do-edital.json');

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const texto = (q) => norm([q.enunciado].concat((q.alternativas || []).map((a) => a.texto)).join(' '));
const tem = (q, re) => re.test(texto(q));

// Tópicos do edital (Anexo III) por assunto do banco aberto. true = o assunto inteiro é do edital; regex = só as que citam o tema.
const REGRAS = {
  'TI|IA e Dados (Aprendizado de Máquina)': true,                 // 3.1 IA e Machine Learning
  'TI|Segurança da Informação': true,                             // 1 Segurança, criptografia, riscos
  'TI|Algoritmos e Estruturas de Dados': true,                    // 5.1
  'TI|Programação': true,                                         // 5.3
  'TI|Banco de Dados': true,                                      // 5.4
  'TI|Sistemas Operacionais': true,                               // 5.2
  'TI|Ciência da Computação (geral)': /algoritm|complexidade|big-?o|o\(n|arvore|pilha|fila|lista ligada|hash|ordena|busca|recurs|processo|escalonament|memoria|sql|banco de dados|python|java\b|objeto|heranca|polimorf|encapsul|criptograf|rede neural|aprendizado/,
  'TI|Redes': /dns|dhcp|firewall|criptograf|ssl|tls|certificado|vpn|ids|ips\b|waf/,
  'TI|Arquitetura de Computadores': /escalonament|memoria virtual|paginacao|processo|cache|sistema de arquivos/,
  'TI|Lógica': false,                                             // lógica formal/simbólica não está no edital
  'Ética e Filosofia|Falácias lógicas': false,
  'Ética e Filosofia|Ética': /assedio|discrimina|respeito|virtude|valores|integridade|conduta/,
  'Ética e Filosofia|Filosofia': /conhecimento|empiri|racionalis|epistem|verdade|ceticismo|descartes|hume|kant|locke|aristoteles|virtude|inteligencia artificial|pos-verdade|criticismo/,
  'Humanas (ENEM)|Ciências Humanas (ENEM)': /mato grosso|cuiaba|pantanal|cerrado|amazoni|bandeir|paraguai|marcha para o oeste|rusga|mineracao|ditadura|indigen|agrari|agropecuari|urbaniza|migrac|desmatament|biodiversidade|hidrografi|assedio|filosof|empiri|racionalis/,
  'Português|Interpretação e linguagens (ENEM)': (q) => !/\b(the|of|and|el|los|las|que es|para el)\b/.test(texto(q)),   // tira as de língua estrangeira
};

const q0 = JSON.parse(fs.readFileSync(arqBanco, 'utf8'));
const lista = q0.questoes || [];
const reserva = fs.existsSync(arqReserva) ? (JSON.parse(fs.readFileSync(arqReserva, 'utf8')).questoes || []) : [];
const todas = lista.concat(reserva);          // reavalia também o que já estava na reserva, para o filtro ser repetível

const fica = [], sai = [];
const resumo = {};
for (const q of todas) {
  const chave = q.disciplina + '|' + q.assunto;
  const r = REGRAS[chave];
  const ok = (r === undefined || r === false) ? false : (r === true ? true : (typeof r === 'function' ? r(q) : tem(q, r)));
  (ok ? fica : sai).push(q);
  const x = resumo[chave] || (resumo[chave] = { fica: 0, sai: 0 });
  x[ok ? 'fica' : 'sai']++;
}
console.table(resumo);
console.log('Banco aberto: ' + todas.length + ' -> fica ' + fica.length + ', vai para a reserva ' + sai.length);

if (process.argv.includes('--amostra')) {       // mostra 1 de cada 6 questões que ficaram, para conferir a olho
  fica.filter((q) => q.assunto === 'Filosofia' || q.disciplina === 'Humanas (ENEM)').filter((_, i) => i % 6 === 0)
    .forEach((q) => console.log('-', q.disciplina, '::', q.enunciado.slice(0, 130).replace(/\s+/g, ' ')));
}

if (gravar) {
  const versao = (s) => require('crypto').createHash('sha1').update(JSON.stringify(s.map((q) => q.id))).digest('hex').slice(0, 10);
  fs.mkdirSync(path.dirname(arqReserva), { recursive: true });
  fs.writeFileSync(arqBanco, JSON.stringify(Object.assign({}, q0, { versao: versao(fica), questoes: fica })) + '\n');
  fs.writeFileSync(arqReserva, JSON.stringify({ versao: versao(sai), nota: 'Fora do edital da SEMA-MT; não é carregado pelo site.', questoes: sai }) + '\n');
  console.log('Gravado.');
}
