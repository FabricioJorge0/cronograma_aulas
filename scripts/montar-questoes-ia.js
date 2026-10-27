#!/usr/bin/env node
/* Monta data/questoes-ia.json a partir dos arquivos de data/ia/*.json (questões escritas por IA/à mão, em formato enxuto).
 * Gratuito: não chama nenhuma API. Só valida, embaralha as alternativas de forma estável e monta o comentário.
 *
 * Uso:
 *   node scripts/montar-questoes-ia.js                       monta data/questoes-ia.json
 *   node scripts/montar-questoes-ia.js --cego prova.json     também grava as questões SEM gabarito (para conferir à parte)
 *
 * Formato de cada arquivo em data/ia/ (um por tema):
 * { "disciplina": "TI", "assunto": "DevOps", "prefixo": "devops", "tags": ["devops"],
 *   "questoes": [ {
 *     "enunciado": "…",
 *     "certa": "texto da alternativa correta",
 *     "erradas": ["errada 1", "errada 2", "errada 3", "errada 4"],      // sempre 4 (a prova tem 5 alternativas)
 *     "explicacao": "por que a certa está certa",
 *     "porques": ["por que a errada 1 está errada", "…2", "…3", "…4"],   // na mesma ordem de "erradas"
 *     "dificuldade": "facil|media|dificil",  "tags": ["extra"]            // opcionais
 *   } ] }
 * Os ids saem como ia-<prefixo>-001, 002… pela ordem do arquivo: ACRESCENTE questões no fim e não reordene as antigas
 * (o id guarda o seu histórico). A posição da letra certa é sorteada por id, sempre igual. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const raiz = path.join(__dirname, '..');
const dirIA = path.join(raiz, 'data/ia');
const saida = path.join(raiz, 'data/questoes-ia.json');
const args = process.argv.slice(2);
const cego = args.includes('--cego') ? path.resolve(args[args.indexOf('--cego') + 1]) : null;
const LETRAS = ['A', 'B', 'C', 'D', 'E'];

// sorteio repetível: a mesma questão sempre fica com as alternativas na mesma ordem
function hash32(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function sorteio(semente) { let a = semente; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const erros = [];
const erro = (id, msg) => erros.push(id + ': ' + msg);
const questoes = [];
const ids = new Set();

const arquivos = fs.existsSync(dirIA) ? fs.readdirSync(dirIA).filter((f) => f.endsWith('.json')).sort() : [];
for (const arq of arquivos) {
  let f;
  try { f = JSON.parse(fs.readFileSync(path.join(dirIA, arq), 'utf8')); } catch (e) { erro(arq, 'JSON inválido: ' + e.message); continue; }
  if (!f.disciplina || !f.assunto || !f.prefixo || !Array.isArray(f.questoes)) { erro(arq, 'faltam disciplina, assunto, prefixo ou questoes'); continue; }
  f.questoes.forEach((q, i) => {
    const id = 'ia-' + f.prefixo + '-' + String(i + 1).padStart(3, '0');
    if (ids.has(id)) erro(id, 'id repetido (prefixo repetido em outro arquivo?)');
    ids.add(id);
    if (typeof q.enunciado !== 'string' || q.enunciado.trim().length < 20) return erro(id, 'enunciado ausente ou curto demais');
    if (typeof q.certa !== 'string' || !q.certa.trim()) return erro(id, 'falta a alternativa certa');
    if (!Array.isArray(q.erradas) || q.erradas.length !== 4 || q.erradas.some((x) => typeof x !== 'string' || !x.trim())) return erro(id, 'precisa de exatamente 4 alternativas erradas');
    if (typeof q.explicacao !== 'string' || !q.explicacao.trim()) return erro(id, 'falta a explicação da certa');
    if (!Array.isArray(q.porques) || q.porques.length !== 4 || q.porques.some((x) => typeof x !== 'string' || !x.trim())) return erro(id, 'precisa de 4 "porques" (um para cada errada)');
    const todas = [q.certa, ...q.erradas].map((x) => x.trim().toLowerCase());
    if (new Set(todas).size !== 5) return erro(id, 'há alternativas repetidas');
    if (todas.some((x) => /todas as (anteriores|alternativas)|nenhuma das (anteriores|alternativas)/.test(x))) return erro(id, 'evite "todas/nenhuma das anteriores"');
    if (todas.some((x) => /^[a-e]\)|\b(alternativa|item) [a-e]\b/.test(x))) return erro(id, 'alternativa não pode citar outra por letra (a ordem é sorteada)');

    // alternativas na ordem sorteada
    const alts = [{ t: q.certa.trim(), ok: true, why: q.explicacao.trim() }, ...q.erradas.map((t, k) => ({ t: t.trim(), ok: false, why: q.porques[k].trim() }))];
    const rnd = sorteio(hash32(id));
    for (let k = alts.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [alts[k], alts[j]] = [alts[j], alts[k]]; }
    const gab = LETRAS[alts.findIndex((a) => a.ok)];
    const comentario = 'Gabarito: ' + gab + '. ' + alts.find((a) => a.ok).why
      + '\n\nPor que as outras estão erradas:\n' + alts.map((a, k) => (a.ok ? null : LETRAS[k] + ') ' + a.why)).filter(Boolean).join('\n');

    questoes.push({
      id, enunciado: q.enunciado.trim(),
      alternativas: alts.map((a, k) => ({ letra: LETRAS[k], texto: a.t })),
      gabarito: gab, comentario, tipo: 'multipla_escolha',
      banca: null, ano: null, orgao: null, cargo: null,
      disciplina: f.disciplina, assunto: f.assunto,
      tags: Array.from(new Set([...(f.tags || []), ...(q.tags || [])])),
      dificuldade: q.dificuldade || 'media',
      fonte: 'Escrita por IA (Claude) para este cronograma: confira com o material oficial',
      urlOriginal: '', geradaPorIA: true
    });
  });
}

if (erros.length) { console.error('ERROS de validação (' + erros.length + '):\n  ' + erros.join('\n  ')); process.exit(1); }

// ---------- conferências de viés ----------
const porAssunto = {};
const letras = { A: 0, B: 0, C: 0, D: 0, E: 0 };
let maiorCerta = 0, somaCerta = 0, somaErrada = 0;
questoes.forEach((q) => {
  porAssunto[q.disciplina + ' / ' + q.assunto] = (porAssunto[q.disciplina + ' / ' + q.assunto] || 0) + 1;
  letras[q.gabarito]++;
  const tam = q.alternativas.map((a) => a.texto.length);
  const certa = q.alternativas.find((a) => a.letra === q.gabarito).texto.length;
  if (certa === Math.max(...tam)) maiorCerta++;
  somaCerta += certa; somaErrada += (tam.reduce((s, x) => s + x, 0) - certa) / 4;
});

const versao = crypto.createHash('sha1').update(JSON.stringify(questoes)).digest('hex').slice(0, 10);
fs.writeFileSync(saida, JSON.stringify({ versao, geradoEm: new Date().toISOString(), fontes: [{ id: 'ia', nome: 'Questões escritas por IA (Claude)', licenca: 'própria', total: questoes.length }], questoes }));
console.log('Gravado:', path.relative(raiz, saida), '|', questoes.length, 'questões | versão', versao);
Object.entries(porAssunto).forEach(([k, v]) => console.log('  ', String(v).padStart(3), k));
console.log('Letra do gabarito:', JSON.stringify(letras));
console.log('Certa é a mais longa em ' + Math.round((100 * maiorCerta) / questoes.length) + '% das questões (esperado ~20%); tamanho médio certa/erradas = ' + (somaCerta / somaErrada).toFixed(2) + ' (ideal perto de 1,00)');

if (cego) {
  fs.writeFileSync(cego, JSON.stringify(questoes.map((q) => ({ id: q.id, enunciado: q.enunciado, alternativas: q.alternativas })), null, 1));
  console.log('Prova sem gabarito gravada em', cego);
}
