# Cronograma SEMA-MT (Analista em TI) — prova em 13/12/2026

## Como abrir
Dê **duplo clique em `index.html`**. Não precisa instalar nada nem rodar nenhum outro arquivo.

Para usar no celular, hospede a pasta (por exemplo no GitHub Pages ou Netlify) ou envie os arquivos para o aparelho.

## Duas coisas separadas (leia isto)

### 1. Seu progresso (os checkboxes)
- É salvo **automaticamente** no `localStorage` do navegador, a cada clique.
- **Você não precisa rodar nada** antes de abrir o site. O progresso continua lá quando você fecha e abre de novo.
- O `atualizar-dados.bat` **não tem relação** com o progresso.
- Ele só se perde se você limpar os dados do navegador, usar janela anônima ou abrir em outro navegador ou aparelho. Cada navegador, aparelho e endereço (arquivo local x site hospedado) tem o seu próprio progresso.
- **Backup:** use **Exportar** de vez em quando. Para recuperar ou levar o progresso a outro aparelho, use **Importar**.

### 2. O conteúdo do cronograma (aulas, links, durações)
- Vem de `data/cronograma.json`.
- Ao abrir por duplo clique, o navegador não deixa o site ler o `.json` direto, então ele usa uma cópia chamada `data/cronograma.js`.
- **Só depois de editar o JSON**, dê duplo clique em `atualizar-dados.bat` para atualizar essa cópia e recarregue a página. Se você não editou nada, nunca precisa rodar.
- Se hospedar o site em um servidor, o `.bat` não é necessário.

| Situação | O que fazer |
|---|---|
| Marcar aula como feita | Nada, salva sozinho |
| Abrir o site no dia a dia | Nada |
| Editei o JSON (links, textos) | Rodar `atualizar-dados.bat` uma vez e recarregar a página |
| Quero backup do progresso | Botão Exportar |

## Como editar o cronograma
Estrutura de `data/cronograma.json`: `semanas > dias > blocos > itens`. Cada item tem:

| campo | descrição |
|---|---|
| `id` | identificador único (não repita nem mude depois; é ele que guarda o "feito") |
| `titulo` | nome da aula |
| `categoria` | `TI`, `Gerais`, `Básicos`, `Redação`, `Questões e Revisão` ou `Resumo` |
| `subarea` | ex.: `Segurança`, `DevOps`, `História de MT` (pode ficar `""`) |
| `duracaoMin` | duração estimada em minutos |
| `url` | link da aula (vazio = texto simples; preenchido = link em nova aba) |
| `youtube` | link de uma aula **relacionada** no YouTube (não é a aula do Gran, que é conteúdo pago). Opcional |
| `obs` | observação opcional |

Cada aula mostra dois ícones: o de capelo abre a aula no Gran Cursos (precisa de acesso ao curso) e o do YouTube abre o vídeo do campo `youtube`. Para trocar o vídeo de uma aula, edite esse campo e rode o `atualizar-dados.bat`.

Para colocar os links do Gran: preencha `"url": "https://..."` no item, rode o `atualizar-dados.bat` e recarregue a página.

## Aba Questões (100% gratuita)
O botão **📝 Questões**, no topo, abre uma tela para praticar: filtros combináveis (disciplina, tema, banca, ano, órgão, tipo, status, origem e busca por texto), resposta com gabarito na hora, favoritas, anotações, caderno de erros, **simulado** com cronômetro e relatório por tema, **estatísticas** por disciplina e por dia, e backup do histórico em JSON.

**Custo zero:** tudo roda no navegador. Não há API paga, chave, servidor nem função serverless. As questões ficam em arquivos JSON do próprio site, e o histórico fica no IndexedDB do seu aparelho. O site só conversa com o próprio endereço.

- **Funciona só no site publicado** (ou num servidor local, como `npx serve`). Abrindo o `index.html` por duplo clique, o cronograma funciona, mas a aba Questões não consegue ler os arquivos.
- **Endereço direto:** `#questoes` abre a aba; `#questoes?disciplina=TI&texto=docker` já abre filtrada.
- **Seu histórico** (respostas, favoritas, anotações) fica só neste navegador. Use **Exportar** em Estatísticas de vez em quando.

### De onde vêm as questões
| Arquivo | Conteúdo | Licença |
|---|---|---|
| `data/questoes.json` | ~1.370 questões abertas: MMMLU PT-BR (computação, lógica, filosofia, ética) e ENEM 2022-2024 (Português e Humanas) | MIT e Apache-2.0 |
| `data/questoes-ia.json` | questões suas ou escritas com IA (começa vazio) | sua |

Nenhuma é questão de concurso. As do MMMLU são provas universitárias traduzidas, sem comentário.

### Importar de novo os datasets abertos
Só é preciso se quiser atualizar o banco. Precisa do Node 18 ou mais novo, sem instalar nada:
```
node scripts/importar-questoes.js
```
Ele baixa os dados do Hugging Face e reescreve `data/questoes.json`. Para usar arquivos já baixados: `node scripts/importar-questoes.js --mmmlu mmlu_PT-BR.csv --enem 2022.jsonl,2023.jsonl,2024.jsonl`.

### Adicionar uma fonte nova
1. Copie `js/questoes/adapters/enem.js` para `js/questoes/adapters/minha-fonte.js` e ajuste `normalizar()` para devolver o formato único (`id, enunciado, alternativas, gabarito, comentario, tipo, banca, ano, orgao, cargo, disciplina, assunto, tags, dificuldade, fonte, urlOriginal, geradaPorIA`).
2. Registre a fonte em `scripts/importar-questoes.js` e rode o script. A interface não muda.

### Questões do edital (escritas por IA, com conferência)
Ficam em `data/ia/`, **um arquivo por tema** (`devops.json`, `lgpd.json`…), num formato enxuto: você escreve só a alternativa certa, as 4 erradas e o porquê de cada uma. O script monta o resto:
```
node scripts/montar-questoes-ia.js
node scripts/gerar-mapa-temas.js      # atualiza os botões do cronograma
```
- **Valida** (5 alternativas diferentes, 4 "porques", sem "todas as anteriores"), **sorteia as letras** de forma sempre igual para a mesma questão e **monta o comentário** de cada alternativa. Também mostra se a certa está ficando sempre a mais longa ou sempre na mesma letra, vício que deixaria o treino enganoso.
- Formato de cada tema: `{ "disciplina": "TI", "assunto": "LGPD", "prefixo": "lgpd", "tags": [...], "questoes": [ { "enunciado", "certa", "erradas": [4], "explicacao", "porques": [4], "dificuldade" } ] }`. O `assunto` deve ser o mesmo nome usado em `data/mapa-temas.json` para o botão da aula achar as questões.
- **Acrescente sempre no fim** do arquivo e não reordene: o id (`ia-lgpd-003`) guarda o seu histórico.
- Todas ganham o selo "Gerada por IA: confira com o material oficial". Use ⚑ para marcar as que parecerem erradas.
- `node scripts/montar-questoes-ia.js --cego prova.json` exporta as questões **sem gabarito**, para alguém (ou outra IA) responder às cegas e você comparar.

### Adicionar questões à mão (formato completo)
Se preferir, escreva direto em `data/questoes-ia.json` (troque `versao` a cada edição). O script acima sobrescreve esse arquivo, então use um ou outro caminho:
```json
{ "versao": "2", "questoes": [ {
  "id": "manual-lgpd-001", "enunciado": "Segundo a LGPD, ...",
  "alternativas": [ {"letra":"A","texto":"..."}, {"letra":"B","texto":"..."} ],
  "gabarito": "B", "comentario": "Por que B está certa...",
  "disciplina": "TI", "assunto": "LGPD", "geradaPorIA": false } ] }
```

### Botões nas aulas do cronograma
- **📝 Praticar questões (N):** abre a aba Questões já filtrada pelo tema da aula, com uma faixa "Tema da aula". O número é quantas questões existem.
  - Contorno **cheio**: há questões daquele tema.
  - Contorno **tracejado**: não há do tema, então abre o assunto geral ou um "tema próximo" (por exemplo, História de MT abre as de Humanas do ENEM). A faixa avisa o que está sendo mostrado.
  - **Sem questões ainda:** o banco não tem nada daquele tema (hoje: DevOps, ITIL, COBIT, Legislação, entre outros). Quando você acrescentar questões desse assunto, o botão passa a funcionar.
- **🎯 Gerar as 10 questões de hoje** (no Bloco 4): monta 10 questões de TI revezando entre os temas das aulas do dia. Prefere as que você ainda não respondeu e depois as que errou. O conjunto do dia fica salvo; **🔄 Gerar outras 10** sorteia outro. Se o dia não tiver questões do tema, completa com TI em geral e avisa.
- **📕 Caderno de erros** e **⏱️ Fazer o simulado** (já com a disciplina e a quantidade do item).

O que liga cada item a um tema é `data/mapa-temas.json`. Ele é gerado, e deve ser gerado de novo sempre que você mudar o cronograma ou acrescentar questões:
```
node scripts/gerar-mapa-temas.js
```
As regras (que título vira que disciplina, assunto e tags) ficam na lista `REGRAS` do script. Para ajustar um item na mão, edite o JSON e acrescente `"manual": true` nele; o script não sobrescreve. O botão só aparece no site publicado (a aba Questões precisa dele).

**Busca por texto:** palavras separadas por espaço precisam aparecer todas; `|` separa alternativas ("ou"), como em `sql|normalização`. Palavras de até 4 letras só valem no começo de uma palavra (`ip` não pega "tipo").

## Outros ajustes
- **Tema claro/escuro:** o botão ☀️/🌙, no canto da barra do topo, alterna entre os dois. Sem escolha sua, o site segue o tema do sistema (por isso pode aparecer claro num computador e escuro em outro). Ao clicar, a escolha fica salva neste navegador e vale nas duas telas. Quem cuida disso é `js/tema.js`.
- Cores e visual: `css/style.css` e `css/questoes.css` (variáveis no topo; as cores escuras estão em dois blocos, o do tema automático e o do tema escolhido no botão, e devem ser editadas juntas).
- Comportamento: `js/app.js` (cronograma) e `js/questoes/` (aba Questões), ambos comentados.
