/* Refaz o cronograma original (data/cronograma.json): tira os dias antes de uma data e redistribui as aulas dos
 * dias seguintes, com 3 aulas por dia (4 em alguns dias, se não couber) e sem repetir a matéria no mesmo dia (mesma regra do botão
 * "Redistribuir aulas" do site, em js/redistribuir.js).
 *
 * Uso: node scripts/redistribuir-cronograma.js --a-partir-de 2026-11-05          (só mostra o resultado)
 *      node scripts/redistribuir-cronograma.js --a-partir-de 2026-11-05 --gravar (grava o JSON e o data/cronograma.js)
 * Depois rode: node scripts/gerar-mapa-temas.js
 * Os ids das aulas não mudam, então o progresso que você já marcou continua valendo. */
const fs = require('fs');
const path = require('path');
const R = require('../js/redistribuir.js');

const raiz = path.join(__dirname, '..');
const arqJson = path.join(raiz, 'data/cronograma.json');
const arqJs = path.join(raiz, 'data/cronograma.js');
const args = process.argv.slice(2);
const desde = args.includes('--a-partir-de') ? args[args.indexOf('--a-partir-de') + 1] : null;
if (!/^\d{4}-\d{2}-\d{2}$/.test(desde || '')) { console.error('Informe a data: --a-partir-de AAAA-MM-DD'); process.exit(1); }

const c = JSON.parse(fs.readFileSync(arqJson, 'utf8'));
// --considerar-de AAAA-MM-DD: aulas dos dias entre essa data e --a-partir-de também entram na redistribuição
// --manter id1,id2: aulas de dias anteriores que devem ser mantidas mesmo assim
const considerarDe = args.includes('--considerar-de') ? args[args.indexOf('--considerar-de') + 1] : desde;
const manter = args.includes('--manter') ? args[args.indexOf('--manter') + 1].split(',') : [];
const extras = [];
c.semanas.forEach((s) => s.dias.forEach((d) => {
  if (d.data < desde) (d.blocos || []).forEach((b) => b.itens.forEach((i) => {
    if (R.ehAula(i) && (d.data >= considerarDe || manter.includes(i.id))) extras.push(i);
  }));
}));
c.semanas.forEach((s) => { s.dias = s.dias.filter((d) => d.data >= desde); });
c.semanas = c.semanas.filter((s) => s.dias.length);
if (extras.length) c.semanas[0].dias[0].blocos.unshift({ nome: 'Bloco 0', minutos: 0, itens: extras });
// --remover id1,id2: aulas que saem do cronograma (as de menor peso no edital, quando não há dias para todas)
const remover = args.includes('--remover') ? args[args.indexOf('--remover') + 1].split(',') : [];
if (remover.length) {
  const achados = new Set();
  c.semanas.forEach((s) => s.dias.forEach((d) => (d.blocos || []).forEach((b) => {
    b.itens = b.itens.filter((i) => { if (remover.includes(i.id)) { achados.add(i.id); console.log('removida:', i.id, i.titulo); return false; } return true; });
  })));
  remover.filter((id) => !achados.has(id)).forEach((id) => console.log('AVISO: id não encontrado entre os dias mantidos:', id));
}

const antes = R.listarItens(c.semanas).filter((x) => R.ehAula(x.item)).length;
// --ter-qui-4: cada dia com 3 aulas e só terça e quinta com 4 (sábados entram, domingos não). Não cabe mais aula do que isso.
function planejarTerQui() {
  const ult0 = R.listarItens(c.semanas).filter((x) => R.ehAula(x.item)).map((x) => x.data).sort().pop();
  const ate = args.includes('--ate') ? args[args.indexOf('--ate') + 1] : ult0;   // --ate AAAA-MM-DD: último dia com aula
  const ult = ate > ult0 ? ate : ult0;
  const dias = c.semanas.flatMap((s) => s.dias).filter((d) => d.tipo === 'estudo' && d.data >= desde && d.data <= ult && new Date(d.data + 'T12:00:00').getDay() !== 0).map((d) => d.data);
  const cap = (d) => ([2, 4].includes(new Date(d + 'T12:00:00').getDay()) ? 4 : 3);
  const fila = R.listarItens(c.semanas).filter((x) => R.ehAula(x.item));
  const total = dias.reduce((a, d) => a + cap(d), 0);
  console.log('capacidade:', total, 'aulas:', fila.length, 'dias:', dias.length);
  if (fila.length > total) throw new Error('Há ' + fila.length + ' aulas para ' + total + ' vagas: remova ' + (fila.length - total) + ' com --remover');
  const q = new Map();
  fila.forEach((x) => { const m = R.materia(x.item); if (!q.has(m)) q.set(m, []); q.get(m).push(x); });
  const atribuicao = {};
  let faltam = fila.length;
  dias.forEach((d, i) => {
    const vagasRestantes = dias.slice(i).reduce((a, x) => a + cap(x), 0);
    const hoje = Math.min(cap(d), Math.ceil(faltam * cap(d) / vagasRestantes));
    const usadas = new Set();
    for (let n = 0; n < hoje; n++) {
      const cand = [...q.entries()].filter(([m, l]) => l.length && !usadas.has(m)).sort((a, b) => b[1].length - a[1].length || a[1][0].ordem - b[1][0].ordem);
      if (!cand.length) break;
      const [m, l] = cand[0];
      atribuicao[l.shift().item.id] = d; usadas.add(m); faltam--;
    }
  });
  if (faltam) throw new Error('Sobraram ' + faltam + ' aulas sem lugar');
  return { atribuicao, avisos: [], dias: dias.length, aulas: fila.length };
}
const plano = args.includes('--ter-qui-4') ? planejarTerQui() : R.planejar({ semanas: c.semanas, base: c.semanas, feitos: {}, hoje: desde });
console.log('aulas:', plano.aulas, '| dias usados:', plano.dias, '| avisos:', plano.avisos.length ? plano.avisos.join(' ') : 'nenhum');
const novas = R.aplicar(c.semanas, plano.atribuicao);
const depois = R.listarItens(novas).filter((x) => R.ehAula(x.item)).length;
const ids = R.listarItens(novas).map((x) => x.item.id);
if (antes !== depois || new Set(ids).size !== ids.length) throw new Error('Inconsistência: aulas perdidas ou repetidas');
console.log('conflitos de matéria no mesmo dia:', R.conflitos(novas).length);
c.semanas = novas;

c.semanas.forEach((s) => s.dias.forEach((d) => {
  const dia = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(d.data + 'T12:00:00').getDay()];
  const aulas = (d.blocos || []).flatMap((b) => b.itens).filter(R.ehAula);
  if (aulas.length) console.log(d.data, dia, aulas.length + ' aulas:', aulas.map((i) => i.titulo.slice(0, 22)).join(' | '));
}));

if (args.includes('--gravar')) {
  const json = JSON.stringify(c, null, 1);
  fs.writeFileSync(arqJson, json + '\n');
  const primeira = fs.readFileSync(arqJs, 'utf8').split(/\r?\n/)[0];
  fs.writeFileSync(arqJs, primeira + '\nwindow.CRONOGRAMA = ' + json + ';\n');
  console.log('Gravado. Agora rode: node scripts/gerar-mapa-temas.js');
}
