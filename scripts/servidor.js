#!/usr/bin/env node
/* Servidor HTTP local para rodar o site completo + endpoint /api/discursivas (Gemini).
 * Carrega variáveis de .env (raiz do projeto) e, como fallback, ~/.env, sem expor chaves nem arquivos sensíveis.
 * Uso: node scripts/servidor.js */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const RAIZ = path.resolve(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf'
};

/** Lê um arquivo .env simples (KEY=VALUE) sem sobrescrever variáveis já definidas no ambiente. */
function carregarEnvArquivo(caminho) {
  if (!fs.existsSync(caminho)) return;
  const conteudo = fs.readFileSync(caminho, 'utf8');
  conteudo.split(/\r?\n/).forEach((linha) => {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) return;
    const idx = limpa.indexOf('=');
    if (idx <= 0) return;
    const chave = limpa.slice(0, idx).trim();
    let valor = limpa.slice(idx + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    if (chave && !(chave in process.env)) {
      process.env[chave] = valor;
    }
  });
}

function carregarAmbiente() {
  carregarEnvArquivo(path.join(RAIZ, '.env'));
  carregarEnvArquivo(path.join(os.homedir(), '.env'));
}

function ehCaminhoBloqueado(rel) {
  const norm = rel.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm) return false;
  if (norm === '.env' || norm.startsWith('.env.') || norm.includes('/.env')) return true;
  if (norm.startsWith('.git/') || norm === '.git') return true;
  if (norm.startsWith('api/') || norm === 'api') return true;
  if (norm.startsWith('node_modules/') || norm === 'node_modules') return true;
  return false;
}

function criarServidor() {
  const handlerDiscursivas = require('../api/discursivas.js');

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/api/discursivas') {
      res.status = (code) => {
        res.statusCode = code;
        return res;
      };
      res.json = (obj) => {
        if (!res.headersSent) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        res.end(JSON.stringify(obj));
      };
      try {
        await handlerDiscursivas(req, res);
      } catch (err) {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ erro: 'Erro interno no servidor local.', codigo: 'ERRO_SERVIDOR' }));
        }
      }
      return;
    }

    const relativo = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (ehCaminhoBloqueado(relativo)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Acesso negado.');
      return;
    }

    const destino = path.resolve(RAIZ, relativo);
    if (!destino.startsWith(RAIZ + path.sep) && destino !== RAIZ) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Caminho inválido.');
      return;
    }

    fs.stat(destino, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Arquivo não encontrado.');
        return;
      }
      const ext = path.extname(destino).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(destino).pipe(res);
    });
  });
}

if (require.main === module) {
  carregarAmbiente();
  const portaFixa = Boolean(process.env.PORT);
  const portaInicial = Number(process.env.PORT) || 3000;
  const temChave = Boolean((process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim());

  const iniciarEm = (porta) => {
    const srv = criarServidor();
    srv.on('error', (err) => {
      if (err.code === 'EADDRINUSE' && !portaFixa && porta < portaInicial + 10) {
        iniciarEm(porta + 1);
      } else {
        console.error('Erro ao iniciar servidor:', err.message);
        process.exit(1);
      }
    });
    srv.listen(porta, '127.0.0.1', () => {
      console.log(`Servidor rodando em http://127.0.0.1:${porta}`);
      console.log(`Aba Discursivas: http://127.0.0.1:${porta}/#questoes?aba=discursivas`);
      console.log(`GEMINI_API_KEY: ${temChave ? 'configurada' : 'ausente (configure no arquivo .env para usar a aba Discursivas)'}`);
    });
  };
  iniciarEm(portaInicial);
}

module.exports = { criarServidor, carregarAmbiente, carregarEnvArquivo, ehCaminhoBloqueado };
