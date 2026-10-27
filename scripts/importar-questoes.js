#!/usr/bin/env node
/* Importa datasets abertos para o banco local data/questoes.json (formato único de questão).
 * Gratuito: não usa API paga nem chave. Só precisa do Node 18+ (sem instalar nada).
 *
 * Uso:
 *   node scripts/importar-questoes.js
 *       baixa o MMMLU PT-BR (MIT) e o ENEM 2022-2024 (Apache-2.0) do Hugging Face.
 *   node scripts/importar-questoes.js --mmmlu mmlu_PT-BR.csv --enem 2022.jsonl,2023.jsonl,2024.jsonl
 *       usa arquivos que você já baixou (modo offline).
 *   node scripts/importar-questoes.js --saida data/questoes.json
 *
 * Para acrescentar outra fonte: crie js/questoes/adapters/minha-fonte.js (copie o enem.js), registre aqui em FONTES
 * e rode de novo. A interface do site não precisa mudar. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const raiz = path.join(__dirname, '..');
const mmmlu = require(path.join(raiz, 'js/questoes/adapters/mmmlu.js'));
const enem = require(path.join(raiz, 'js/questoes/adapters/enem.js'));

const HF = 'https://huggingface.co/datasets/';
const URL_MMMLU = HF + 'openai/MMMLU/resolve/main/test/mmlu_PT-BR.csv';
const URL_ENEM = (ano) => HF + 'maritaca-ai/enem/resolve/main/' + ano + '.jsonl';

// ---------- argumentos ----------
const args = process.argv.slice(2);
const opc = (nome) => { const i = args.indexOf('--' + nome); return i >= 0 ? args[i + 1] : null; };
const arqMmmlu = opc('mmmlu');
const arqEnem = opc('enem');
const saida = path.resolve(raiz, opc('saida') || 'data/questoes.json');

// ---------- utilidades ----------
async function lerTexto(caminhoOuUrl, ehUrl) {
  if (!ehUrl) return fs.readFileSync(caminhoOuUrl, 'utf8');
  console.log('  baixando', caminhoOuUrl);
  const r = await fetch(caminhoOuUrl);
  if (!r.ok) throw new Error('HTTP ' + r.status + ' em ' + caminhoOuUrl);
  return r.text();
}

/** Leitor de CSV simples (aspas, vírgulas e quebras de linha dentro de aspas). Devolve linhas de objetos. */
function lerCsv(texto) {
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  const cab = linhas.shift();
  return linhas.filter((l) => l.length === cab.length).map((l) => Object.fromEntries(cab.map((k, i) => [k, l[i]])));
}

(async () => {
  const questoes = [];
  const contagem = {};
  const fontes = [];
  const conta = (q) => { const k = q.disciplina + ' / ' + q.assunto; contagem[k] = (contagem[k] || 0) + 1; };

  // 1) MMMLU
  console.log('MMMLU PT-BR');
  const csv = lerCsv(await lerTexto(arqMmmlu || URL_MMMLU, !arqMmmlu));
  let n1 = 0;
  csv.forEach((linha, i) => {
    const q = mmmlu.normalizar(Object.assign({ indice: linha[''] !== undefined ? linha[''] : i }, linha));
    if (q) { questoes.push(q); conta(q); n1++; }
  });
  fontes.push({ id: 'mmmlu', nome: 'MMMLU PT-BR (OpenAI)', licenca: 'MIT', url: 'https://huggingface.co/datasets/openai/MMMLU', total: n1 });

  // 2) ENEM
  console.log('ENEM');
  const pedidos = arqEnem ? arqEnem.split(',').map((p) => ({ arq: p.trim(), url: false })) : [2022, 2023, 2024].map((a) => ({ arq: URL_ENEM(a), url: true }));
  let n2 = 0;
  for (const p of pedidos) {
    const texto = await lerTexto(p.arq, p.url);
    for (const l of texto.split('\n').filter(Boolean)) {
      const q = enem.normalizar(JSON.parse(l));
      if (q) { questoes.push(q); conta(q); n2++; }
    }
  }
  fontes.push({ id: 'enem', nome: 'ENEM 2022-2024 (INEP, via maritaca-ai/enem)', licenca: 'Apache-2.0', url: 'https://huggingface.co/datasets/maritaca-ai/enem', total: n2 });

  // 3) grava (a versão é um resumo do conteúdo: só muda quando as questões mudam)
  const versao = crypto.createHash('sha1').update(JSON.stringify(questoes)).digest('hex').slice(0, 10);
  fs.mkdirSync(path.dirname(saida), { recursive: true });
  fs.writeFileSync(saida, JSON.stringify({ versao, geradoEm: new Date().toISOString(), fontes, questoes }));
  console.log('\nGravado:', path.relative(raiz, saida), '|', questoes.length, 'questões | versão', versao,
    '| tamanho', (fs.statSync(saida).size / 1024).toFixed(0), 'KB');
  Object.entries(contagem).sort().forEach(([k, v]) => console.log('  ', String(v).padStart(4), k));

  // cria o arquivo das questões escritas à mão / por IA, se ainda não existir (o importador nunca o sobrescreve)
  const ia = path.join(path.dirname(saida), 'questoes-ia.json');
  if (!fs.existsSync(ia)) fs.writeFileSync(ia, JSON.stringify({ versao: '1', questoes: [] }, null, 1));
})().catch((e) => { console.error('Falhou:', e.message); process.exit(1); });
