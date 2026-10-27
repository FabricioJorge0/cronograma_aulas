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

## Outros ajustes
- Cores e visual: `css/style.css` (variáveis no topo).
- Comportamento: `js/app.js` (comentado).
