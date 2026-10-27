/* Armazenamento local da aba Questões (IndexedDB), sem servidor e sem custo.
 * Guarda: o cache do banco de questões, o histórico de respostas e o estado de cada questão (favorita, anotação).
 * Se o navegador bloquear o IndexedDB (aba anônima, por exemplo), cai para a memória: funciona, mas não persiste. */
(function () {
  'use strict';
  const Q = (window.Questoes = window.Questoes || {});

  const NOME_BANCO = 'cronograma-questoes';
  const CHAVES = { questoes: 'id', meta: 'chave', respostas: 'n', estado: 'id' };
  const memoria = { questoes: new Map(), meta: new Map(), respostas: new Map(), estado: new Map() };
  let proximoN = 1;
  let emMemoria = false;
  let abertura = null;

  /** Abre o banco uma única vez. Devolve null quando só dá para usar a memória. */
  function abrir() {
    if (abertura) return abertura;
    abertura = new Promise((resolve) => {
      const falhou = () => { emMemoria = true; resolve(null); };
      if (!window.indexedDB) return falhou();
      let req;
      try { req = indexedDB.open(NOME_BANCO, 1); } catch (e) { return falhou(); }
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('questoes', { keyPath: 'id' });
        db.createObjectStore('meta', { keyPath: 'chave' });
        db.createObjectStore('respostas', { keyPath: 'n', autoIncrement: true });
        db.createObjectStore('estado', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = falhou;
      req.onblocked = falhou;
    });
    return abertura;
  }

  /** Executa uma operação numa transação e devolve o resultado do pedido (se houver). */
  function executar(db, loja, modo, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(loja, modo);
      let resultado;
      const pedido = fn(tx.objectStore(loja));
      if (pedido) pedido.onsuccess = () => { resultado = pedido.result; };
      tx.oncomplete = () => resolve(resultado);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }

  async function todos(loja) {
    const db = await abrir();
    if (!db) return Array.from(memoria[loja].values());
    return executar(db, loja, 'readonly', (s) => s.getAll());
  }

  async function obter(loja, chave) {
    const db = await abrir();
    if (!db) return memoria[loja].get(chave);
    return executar(db, loja, 'readonly', (s) => s.get(chave));
  }

  async function gravar(loja, item) {
    const db = await abrir();
    if (!db) { memoria[loja].set(item[CHAVES[loja]], item); return; }
    await executar(db, loja, 'readwrite', (s) => s.put(item));
  }

  async function gravarVarios(loja, itens) {
    const db = await abrir();
    if (!db) { itens.forEach((i) => memoria[loja].set(i[CHAVES[loja]], i)); return; }
    await executar(db, loja, 'readwrite', (s) => { itens.forEach((i) => s.put(i)); });
  }

  async function limpar(loja) {
    const db = await abrir();
    if (!db) { memoria[loja].clear(); return; }
    await executar(db, loja, 'readwrite', (s) => s.clear());
  }

  /** Acrescenta uma resposta ao histórico (o número "n" é gerado automaticamente). */
  async function adicionarResposta(resposta) {
    const db = await abrir();
    if (!db) { resposta.n = proximoN++; memoria.respostas.set(resposta.n, resposta); return resposta; }
    const n = await executar(db, 'respostas', 'readwrite', (s) => s.add(resposta));
    resposta.n = n;
    return resposta;
  }

  Q.armazenamento = { abrir, todos, obter, gravar, gravarVarios, limpar, adicionarResposta, estaEmMemoria: () => emMemoria };
})();
