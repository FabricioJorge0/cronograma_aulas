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
| Me atrasei e quero reorganizar as aulas | Botão **Redistribuir aulas** (veja abaixo) |
| Quero mudar uma aula de dia | Segure e arraste a aula até o outro dia (veja abaixo) |

### 3. Mudar as aulas de dia (redistribuir e arrastar)
O `data/cronograma.json` é o cronograma **original** e o site nunca o altera. As mudanças que você faz ficam só no seu navegador (`localStorage`, chave `cronograma-sema-mt-posicoes-v1`) e são aplicadas por cima do original.

- **🔄 Redistribuir aulas:** pega as aulas que você ainda **não marcou como feitas**, inclusive as de dias que já passaram, e as espalha a partir de hoje até a última aula do plano. Os **dias úteis** ficam com **3 aulas**; quando isso não basta, alguns passam a ter **4**, espalhados ao longo das semanas (cada semana tem pelo menos um dia de 4). Nunca há **duas aulas da mesma matéria** no mesmo dia (campo `subarea`: duas de História de MT, por exemplo, não caem juntas). A ordem de estudo dentro de cada matéria é mantida. Os **sábados só entram se nem 4 por dia bastar**. Aulas já feitas ficam onde estão.
- **↩️ Cronograma original:** desfaz a redistribuição **e** as aulas que você arrastou. O que você marcou como feito não muda.
- **Arrastar:** segure uma aula (com o mouse, ou o dedo por meio segundo) e solte sobre outro dia. Perto da borda da tela a página rola sozinha, e, ao passar sobre uma semana fechada ou outra aba de mês, ela abre. Pode soltar também num domingo. Só o dia da prova não aceita. Em cada aula há ainda o botão **⇄ Mover**, que lista os dias para escolher (útil no celular). Depois de qualquer mudança aparece uma mensagem com **Desfazer**.
- Podem ser movidas as aulas de TI, Gerais, Básicos, Redação e os resumos. Os blocos de questões, simulados e revisão ficam no dia deles.
- Um aviso amarelo no topo diz quantas aulas estão fora do dia original.
- **Exportar** e **Importar** levam também as aulas que mudaram de dia (arquivos antigos, só com o progresso, continuam funcionando).
- Se você estiver muito atrasado e não houver dias suficientes até o fim do plano, a redistribuição **não deixa aula de fora**: ela avisa antes de confirmar que alguns dias vão passar de 4 aulas ou repetir matéria.

Para **refazer o cronograma original** (por exemplo, tirar os dias que já passaram e reorganizar tudo), use o script, que aplica a mesma regra do botão:
```
node scripts/redistribuir-cronograma.js --a-partir-de 2026-11-05          (só mostra)
node scripts/redistribuir-cronograma.js --a-partir-de 2026-11-05 --gravar (grava o JSON e o data/cronograma.js)
node scripts/gerar-mapa-temas.js
```
Os `id` das aulas não mudam, então o progresso marcado continua valendo. As mudanças do navegador são guardadas por `id`: se um `id` deixar de existir, a mudança é ignorada.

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

- **Funciona só no site publicado** (ou num servidor local, como `npm start` ou `npx serve`). Abrindo o `index.html` por duplo clique, o cronograma funciona, mas a aba Questões não consegue ler os arquivos.
- **Endereço direto:** `#questoes` abre a aba; `#questoes?disciplina=TI&texto=docker` já abre filtrada; `#questoes?aba=discursivas` abre o Simulador de Discursivas.
- **Seu histórico** (respostas, favoritas, anotações e discursivas) fica só neste navegador. Use **Exportar** em Estatísticas de vez em quando.

### Aba Discursivas (Simulador com IA Gemini)
Dentro de **📝 Questões > ✍️ Discursivas** há um simulador completo para a 2ª Etapa do edital SEMA-MT (Fundação Cesgranrio — Analista em TI, 20 a 30 linhas, mínimo de 6,0/10,0):
- Geração dinâmica e inédita de questões por eixo do edital (1 a 5) ou aleatório via API do Gemini (`gemini-3.8-flash`), com modo simulado (cronômetro configurável).
- Campo de resposta sem corretor ortográfico (`spellcheck="false"`) e medidor em tempo real de caracteres, palavras e estimativa de linhas (20–30).
- Correção estruturada com nota, status (`Aprovado`/`Eliminado`), análise técnica, análise de Língua Portuguesa (gramática, coesão, coerência e trechos corrigidos), guia de melhoria, **Espelho de Correção (Nota 10)**, modo **Reescrever e Reavaliar** com comparação de notas e histórico/média por eixo no `localStorage`.

**Como rodar localmente com a API do Gemini protegida:**
1. Copie `.env.example` para `.env` na raiz do projeto e preencha `GEMINI_API_KEY=...` (nunca envie o `.env` para o Git).
2. Inicie o servidor local (sem precisar de `npm install` ou `node_modules` — usa apenas `fetch` nativo do Node 18+):
   ```
   node scripts/servidor.js
   ```
3. Acesse `http://127.0.0.1:3000/#questoes?aba=discursivas`.
4. Na **Vercel**, cadastre `GEMINI_API_KEY` em *Project Settings > Environment Variables* (a função serverless `api/discursivas.js` usa `fetch` nativo sem dependências externas).

**Persistência:** o rascunho ativo (`cronograma-discursiva-ativa-v1`) e o histórico/evolução de discursivas (`cronograma-discursivas-v1`) são salvos 100% em `localStorage`, com suporte a exportação/importação JSON e limpeza de histórico.

### De onde vêm as questões
| Arquivo | Conteúdo | Licença |
|---|---|---|
| `data/questoes.json` | 595 questões abertas **do edital**, escolhidas entre MMMLU PT-BR (computação, segurança, IA, filosofia) e ENEM 2022-2024 (interpretação de texto e temas de Humanas ligados ao edital) | MIT e Apache-2.0 |
| `data/questoes-ia.json` | 611 questões do edital, escritas por IA (Claude) para este cronograma, com comentário em todas as alternativas. É **gerado** a partir de `data/ia/` | sua |

São 1.206 questões no total, todas ligadas ao conteúdo do edital. As 772 abertas que **não** são do edital (lógica formal, falácias, ética empresarial, Humanas e Filosofia sem relação com o edital, arquitetura e redes gerais) ficam guardadas em `data/reserva/questoes-fora-do-edital.json`, que o site não carrega. Nenhuma é questão de concurso real. As do MMMLU são provas universitárias traduzidas, sem comentário. As escritas por IA ganham o selo "Gerada por IA: confira com o material oficial".

### Importar de novo os datasets abertos
Só é preciso se quiser atualizar o banco. Precisa do Node 18 ou mais novo, sem instalar nada:
```
node scripts/importar-questoes.js
```
Ele baixa os dados do Hugging Face e reescreve `data/questoes.json` com tudo. Para usar arquivos já baixados: `node scripts/importar-questoes.js --mmmlu mmlu_PT-BR.csv --enem 2022.jsonl,2023.jsonl,2024.jsonl`.

**Depois de importar, rode `node scripts/filtrar-edital.js --gravar` e `node scripts/gerar-mapa-temas.js`.** O primeiro separa o que não é do edital (as regras por assunto estão no começo do arquivo; sem `--gravar` ele só mostra o resumo). O segundo atualiza os botões das aulas.

### Adicionar uma fonte nova
1. Copie `js/questoes/adapters/enem.js` para `js/questoes/adapters/minha-fonte.js` e ajuste `normalizar()` para devolver o formato único (`id, enunciado, alternativas, gabarito, comentario, tipo, banca, ano, orgao, cargo, disciplina, assunto, tags, dificuldade, fonte, urlOriginal, geradaPorIA`).
2. Registre a fonte em `scripts/importar-questoes.js` e rode o script. A interface não muda.

### Questões do edital (escritas por IA, com conferência)
Cobrem o conteúdo do edital da SEMA-MT (Analista em TI, banca Cesgranrio):

| Disciplina | Questões | Temas (arquivos em `data/ia/`) |
|---|---|---|
| TI | 332 | Segurança (`seg-*`), Banco de Dados e SQL (`bd-*`), Sistemas Operacionais (`so-*`), Redes, IA e Aprendizado de Máquina (`ml`), Algoritmos e Estruturas de Dados (`alg`), POO e Python (`poo-python`), DevOps, LGPD, Ágeis, Padrões de Projeto, Arquitetura, ITIL, COBIT, Big Data/BI, Blockchain, IoT, UX (alguns temas têm um segundo arquivo, terminado em `2`) |
| Legislação | 42 | LC 112/2002 (`lc112`), LC 04/1990 (`lc04`), LC 38/1995 (`lc38`) |
| Português | 80 | Concordância, crase, regência, pontuação, colocação pronominal, sintaxe e sujeito, morfologia, coesão e interpretação (`pt-*`) |
| História de MT / Geografia de MT | 66 / 51 | `hist-mt`, `hist-mt2`, `geo-mt`, `geo-mt2` |
| Ética e Filosofia | 26 | Assédio moral e sexual (`etica-assedio`) e epistemologia (`filosofia`) |
| Atualidades | 14 | `atualidades` |

**Como foram conferidas:** cada lote passou por um revisor independente, que respondeu às questões **sem ver o gabarito**, e as respostas foram comparadas com as minhas (todas bateram; nos últimos lotes os revisores responderam de memória, sem consultar a web, e eu conferi na web só os fatos mais arriscados). Também foi corrigido o vício de a alternativa certa ser sempre a mais longa. Isso reduz erros, mas não os elimina: continue conferindo com o material do Gran, e use ⚑ nas que parecerem erradas.

**Cuidados com o conteúdo:**
- **Atualidades envelhece.** Safra de soja, reforma tributária, PL da IA e COP30 podem mudar até a prova; reveja essas 14 perto da data.
- **Legislação:** a LC 112/2002 e a LC 04/1990 foram escritas a partir do texto das leis; prazos de estágio probatório e de estabilidade ficaram de fora, pois a cópia lida podia estar desatualizada. A LC 38/1995 foi lida por resumo de uma página consolidada. Confira o texto atual no site da Assembleia Legislativa de MT.
- **História e Geografia de MT:** os fatos vêm de pesquisa na web e de fontes acadêmicas; datas pouco confirmadas (como a do arraial de Cuiabá) foram deixadas de fora.

Os arquivos de `data/ia/` ficam **um por tema**, num formato enxuto: você escreve só a alternativa certa, as 4 erradas e o porquê de cada uma. O script monta o resto:
```
node scripts/montar-questoes-ia.js
node scripts/gerar-mapa-temas.js      # atualiza os botões do cronograma
```
- **Valida** (5 alternativas diferentes, 4 "porques", sem "todas as anteriores"), **sorteia as letras** de forma sempre igual para a mesma questão e **monta o comentário** de cada alternativa. Também mostra se a certa está ficando sempre a mais longa ou sempre na mesma letra, vício que deixaria o treino enganoso.
- Formato de cada tema: `{ "disciplina": "TI", "assunto": "LGPD", "prefixo": "lgpd", "tags": [...], "questoes": [ { "enunciado", "certa", "erradas": [4], "explicacao", "porques": [4], "dificuldade", "tags" } ] }`. O `assunto` deve ser o mesmo nome usado em `data/mapa-temas.json` para o botão da aula achar as questões, e as `tags` de cada questão ajudam a achar o tema certo (por exemplo, `crase`).
- **Acrescente sempre no fim** do arquivo e não reordene: o id (`ia-lgpd-003`) guarda o seu histórico.
- Para um **tema novo**, crie outro arquivo em `data/ia/` com um `prefixo` que ainda não exista, rode os dois comandos acima e, se quiser que um botão de aula abra esse tema, acrescente uma regra na lista `REGRAS` de `scripts/gerar-mapa-temas.js`.
- Escreva a alternativa certa **sem ser sempre a mais longa**: o script mostra, ao rodar, em quantos % das questões a certa é a mais comprida (o esperado é perto de 20%). Se passar muito disso, o treino fica enganoso.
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
  - Contorno **cheio**: há questões daquele tema. Hoje é o caso de **todas** as aulas do cronograma.
  - Contorno **tracejado**: caso não haja questões do tema, então abre o assunto geral ou um "tema próximo" (por exemplo, as de Humanas do ENEM no lugar de um tema de História). A faixa avisa o que está sendo mostrado. Aparece se você incluir no cronograma uma aula de um tema ainda sem questões.
  - **Sem questões ainda:** o banco não tem nada daquele tema. Quando você acrescentar questões desse assunto, o botão passa a funcionar.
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
- Comportamento: `js/app.js` (cronograma), `js/redistribuir.js` (regras de mover e redistribuir aulas) e `js/questoes/` (aba Questões), todos comentados.
