const http = require('http');
const fs = require('fs');
const path = require('path');

const HOST = process.env.HOST || '0.0.0.0';
const PORT = process.env.PORT || 8787;
const BINANCE_URL = 'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const HISTORY_FILE = path.join(__dirname, 'history.json');
const SETTINGS_FILE = path.join(__dirname, 'settings.json');

let settings = {
  autoScanEnabled: false,
  intervalMinutes: 5,
  topAnuncios: 5,
  telToken: '',
  telChat: '',
  telMinSpread: 0.05
};

let scanTimer = null;
let lastAlertTime = 0;
let lastAlertSpread = -999;

// Ensure History Exists
if (!fs.existsSync(HISTORY_FILE)) {
  fs.writeFileSync(HISTORY_FILE, '[]');
}

// Load settings
try {
  if (fs.existsSync(SETTINGS_FILE)) {
    settings = { ...settings, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) };
  }
} catch (e) {
  console.error('Error loading settings', e);
}

function send(res, status, headers, body) {
  res.writeHead(status, headers);
  res.end(body);
}

function handleStatic(req, res) {
  const urlWithoutQuery = req.url.split('?')[0];
  const reqPath = urlWithoutQuery === '/' ? '/calculadora-p2p.html' : urlWithoutQuery;
  const safePath = path.normalize(reqPath).replace(/^([.][.][/\\])+/, '');
  const filePath = path.join(__dirname, safePath);

  if (!filePath.startsWith(__dirname)) {
    return send(res, 403, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      return send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found');
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    return send(res, 200, { 'Content-Type': contentType }, data);
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Body demasiado grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON invalido'));
      }
    });
    req.on('error', reject);
  });
}

// Backend Scan Logic
function toPercentRate(rawRate) {
  const rate = parseFloat(rawRate);
  if (!Number.isFinite(rate)) return null;
  return rate <= 1 ? rate * 100 : rate;
}

function fmt(n, dec = 2) {
  return n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

async function fetchBestPrice(tradeType, rows) {
  const payload = {
    page: 1,
    rows: rows,
    payTypes: [],
    asset: 'USDT',
    tradeType,
    fiat: 'BOB',
    merchantCheck: false,
    publisherType: null
  };

  const res = await fetch(BINANCE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const ads = (json.data || [])
    .map(item => ({
      price: parseFloat(item?.adv?.price),
      makerFeePct: toPercentRate(item?.adv?.commissionRate),
      takerFeePct: toPercentRate(item?.adv?.takerCommissionRate)
    }))
    .filter(v => Number.isFinite(v.price));

  if (!ads.length) throw new Error('Binance no devolvio precios validos');

  if (tradeType === 'SELL') {
    return ads.reduce((acc, cur) => (cur.price < acc.price ? cur : acc));
  }
  return ads.reduce((acc, cur) => (cur.price > acc.price ? cur : acc));
}

let lastScanAttempt = null;

async function doScan() {
  // [FEATURE] Web Scraper Silencioso: Llama a la API privada de Binance y mapea posturas de mercado ("Spread").
  try {
    lastScanAttempt = new Date().toISOString();
    const [bestBuy, bestSell] = await Promise.all([
      fetchBestPrice('SELL', settings.topAnuncios || 5),
      fetchBestPrice('BUY', settings.topAnuncios || 5)
    ]);

    const item = {
      timestamp: new Date().toISOString(),
      bestBuy: bestBuy.price,
      bestSell: bestSell.price,
      spread: bestSell.price - bestBuy.price,
      makerFeeBuyPct: bestBuy.makerFeePct,
      makerFeeSellPct: bestSell.makerFeePct,
      takerFeeBuyPct: bestBuy.takerFeePct,
      takerFeeSellPct: bestSell.takerFeePct
    };

    // Appending to History
    let history = [];
    try {
      history = JSON.parse(await fs.promises.readFile(HISTORY_FILE, 'utf8'));
    } catch { }

    const lastItem = history.length > 0 ? history[0] : null;
    const isIdentical = lastItem &&
      lastItem.bestBuy === item.bestBuy &&
      lastItem.bestSell === item.bestSell &&
      lastItem.makerFeeBuyPct === item.makerFeeBuyPct &&
      lastItem.makerFeeSellPct === item.makerFeeSellPct &&
      lastItem.takerFeeBuyPct === item.takerFeeBuyPct &&
      lastItem.takerFeeSellPct === item.takerFeeSellPct;

    if (!isIdentical) {
      history.unshift(item);
      if (history.length > 5000) history = history.slice(0, 5000);
      // [FEATURE] Histórico Persistente: Guarda los datos temporalmente en un JSON local para no requerir base de datos externa.
      await fs.promises.writeFile(HISTORY_FILE, JSON.stringify(history, null, 2));
    }

    // [FEATURE] Alertas por Telegram Automáticas: Comprueba el Spread configurado y notifica en segundo plano.
    if (settings.telToken && settings.telChat && Number.isFinite(settings.telMinSpread)) {
      if (item.spread >= settings.telMinSpread) {
        const now = Date.now();
        if (now - lastAlertTime > 30 * 60 * 1000 || item.spread > lastAlertSpread) {
          lastAlertTime = now;
          lastAlertSpread = item.spread;
          const spreadSign = item.spread > 0 ? '+' : '';
          const msg = `🚀 *Alerta P2P BOB/USDT*\n\n📈 *Spread:* ${spreadSign}${fmt(item.spread, 4)} BOB\n🟢 *Compra USDT:* ${fmt(item.bestBuy, 4)} BOB\n🔴 *Venta USDT:* ${fmt(item.bestSell, 4)} BOB\n\n⏰ _Automático vía bot Azure_`;

          fetch(`https://api.telegram.org/bot${settings.telToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: settings.telChat, text: msg, parse_mode: 'Markdown' })
          }).catch(err => console.error('Telegram ping error:', err));
        }
      } else {
        lastAlertSpread = -999;
      }
    }

    return item;
  } catch (err) {
    console.error('DoScan error:', err.message);
    throw err;
  }
}

function applyAutoScan() {
  // [FEATURE] Proceso en Segundo Plano (Daemon): Inicia o detiene el bucle de barrido del mercado de forma asíncrona usando timers.
  if (scanTimer) clearInterval(scanTimer);
  if (settings.autoScanEnabled) {
    const ms = Math.max(1, settings.intervalMinutes || 5) * 60 * 1000;
    // initial sweep on turn on
    doScan().catch(e => console.error(e));
    scanTimer = setInterval(() => doScan().catch(e => console.error(e)), ms);
    console.log(`Auto scanner started (${settings.intervalMinutes} min).`);
  } else {
    console.log('Auto scanner strictly inactive.');
  }
}

async function saveSettings(newFields) {
  settings = { ...settings, ...newFields };
  await fs.promises.writeFile(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

// Endpoints API
async function handleHistoryGet(req, res) {
  try {
    const data = await fs.promises.readFile(HISTORY_FILE, 'utf8');
    send(res, 200, { 'Content-Type': 'application/json' }, data);
  } catch (e) {
    send(res, 200, { 'Content-Type': 'application/json' }, '[]');
  }
}

async function handleHistoryDelete(req, res) {
  try {
    await fs.promises.writeFile(HISTORY_FILE, '[]');
    send(res, 200, { 'Content-Type': 'application/json' }, '{"success":true}');
  } catch (e) {
    send(res, 500, { 'Content-Type': 'application/json' }, JSON.stringify({ error: e.message }));
  }
}

async function proxyBinance(req, res) {
  // [FEATURE] Proxy API Inverso: Escuda las peticiones para evadir bloqueos por CORS al usar un cliente web.
  try {
    const payload = await readJsonBody(req);
    const upstream = await fetch(BINANCE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const text = await upstream.text();
    return send(res, upstream.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS'
    }, text);
  } catch (err) {
    return send(res, 500, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS'
    }, JSON.stringify({ error: err.message || 'Error interno' }));
  }
}

// [FEATURE] Servidor Node.js Nativo (sin Express): Usa el módulo Http directamente por eficiencia y bajo nivel.
const server = http.createServer(async (req, res) => {
  if (!req.url || !req.method) {
    return send(res, 400, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Bad request');
  }

  const corsHeadersOpts = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  };

  // Preflight
  if (req.method === 'OPTIONS') {
    return send(res, 204, corsHeadersOpts, '');
  }

  if (req.url === '/api/p2p') {
    if (req.method === 'POST') return proxyBinance(req, res);
    return send(res, 405, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Method not allowed');
  }

  if (req.url === '/api/history') {
    if (req.method === 'GET') return handleHistoryGet(req, res);
    if (req.method === 'DELETE') return handleHistoryDelete(req, res);
    return send(res, 405, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Method not allowed');
  }

  if (req.url === '/api/settings') {
    if (req.method === 'GET') {
      return send(res, 200, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify({ ...settings, lastScanAttempt }));
    }
    if (req.method === 'POST') {
      try {
        const payload = await readJsonBody(req);
        await saveSettings(payload);
        applyAutoScan();
        return send(res, 200, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify({ success: true, settings }));
      } catch (e) {
        return send(res, 500, { 'Content-Type': 'text/plain' }, e.message);
      }
    }
    return send(res, 405, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Method not allowed');
  }

  if (req.url === '/api/scan') {
    if (req.method === 'POST') {
      try {
        const item = await doScan();
        return send(res, 200, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify(item));
      } catch (e) {
        return send(res, 500, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify({ error: e.message }));
      }
    }
    return send(res, 405, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Method not allowed');
  }

  if (req.method === 'GET') {
    return handleStatic(req, res);
  }

  return send(res, 405, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Method not allowed');
});

// Start Background Scan Thread
applyAutoScan();

server.listen(PORT, HOST, () => {
  console.log(`Servidor Node.js listo en http://${HOST}:${PORT}`);
});
