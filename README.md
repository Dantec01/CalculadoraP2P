# 🚀 Calculadora P2P Binance + Radar de Mercado (BOB/USDT)

<p align="left">
  <img src="https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white" alt="Node.js 18+">
  <img src="https://img.shields.io/badge/Frontend-HTML%20%2B%20JS-E34F26?logo=html5&logoColor=white" alt="HTML + JS">
  <img src="https://img.shields.io/badge/API-HTTP%20Server-blue" alt="API HTTP">
  <img src="https://img.shields.io/badge/Binance-P2P-F3BA2F?logo=binance&logoColor=black" alt="Binance P2P">
  <img src="https://img.shields.io/badge/Telegram-Alerts-26A5E4?logo=telegram&logoColor=white" alt="Telegram Alerts">
</p>

Aplicación web + backend Node.js para **calcular rentabilidad en arbitraje P2P** y hacer **escaneo automático del mercado Binance P2P (BOB/USDT)**, con historial persistente y alertas por Telegram.

---

## ✨ Resumen ejecutivo (para reclutadores)

Este proyecto demuestra capacidad de construir un producto completo **end-to-end**:

- 🧠 **Lógica de negocio financiera** (spread, ROI, comisiones maker/taker).
- 🌐 **Integración con API externa** (Binance P2P).
- ⚙️ **Backend sin frameworks** (Node.js nativo, routing HTTP, CORS, persistencia local).
- 🤖 **Automatización** (scanner en background con intervalos configurables).
- 🔔 **Notificaciones en tiempo real** (Telegram Bot API).
- 🎨 **UI funcional y clara** para operación y monitoreo.

---

## 🧩 Características principales

- 📈 Calculadora de operación P2P (compra/venta USDT en BOB).
- 💸 Soporte para comisiones **Maker** (%)/**Taker** (monto fijo).
- 🔎 Radar de mercado: obtiene mejores precios BUY/SELL desde Binance P2P.
- 🕒 Autoescaneo configurable por intervalo.
- 🗂️ Historial persistente en `history.json` (hasta 5000 registros).
- 🧰 Configuración persistente en `settings.json`.
- 📲 Alertas por Telegram cuando el spread supera un umbral mínimo.
- 🛡️ Proxy backend para evitar problemas de CORS en el cliente web.

---

## 🏗️ Arquitectura técnica

- **Frontend:** `calculadora-p2p.html` (HTML/CSS/JS vanilla, interfaz con tabs, cálculo y radar).
- **Backend:** `server.js` (Node.js nativo con módulo `http`).
- **Persistencia local:**
  - `history.json` → snapshots de mercado
  - `settings.json` → configuración del escáner y Telegram
- **Runtime:** Node.js >= 18

---

## 🔌 API del proyecto

### 1) Proxy Binance P2P
`POST /api/p2p`  
Reenvía payload al endpoint de Binance:
`https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search`

---

### 2) Historial
- `GET /api/history` → devuelve historial de escaneos
- `DELETE /api/history` → limpia historial

---

### 3) Configuración
- `GET /api/settings` → configuración actual + `lastScanAttempt`
- `POST /api/settings` → actualiza configuración y aplica autoescaneo

Campos relevantes:
- `autoScanEnabled` (boolean)
- `intervalMinutes` (number)
- `topAnuncios` (number)
- `telToken` (string)
- `telChat` (string)
- `telMinSpread` (number)

---

### 4) Escaneo manual
`POST /api/scan`  
Ejecuta un escaneo inmediato y retorna snapshot:

- `timestamp`
- `bestBuy`
- `bestSell`
- `spread`
- `makerFeeBuyPct`, `makerFeeSellPct`
- `takerFeeBuyPct`, `takerFeeSellPct`

---

## ▶️ Ejecución local

### Requisitos
- Node.js **18+**

### Pasos
```bash
npm install
npm start
```

Servidor por defecto:
- `HOST=0.0.0.0`
- `PORT=8787`

Abrir en navegador:
- `http://localhost:8787`

---

## ⚙️ Variables / configuración

Puedes configurar por archivo (`settings.json`) o por API (`/api/settings`).

Ejemplo de `settings.json`:
```json
{
  "autoScanEnabled": false,
  "intervalMinutes": 5,
  "topAnuncios": 5,
  "telToken": "",
  "telChat": "",
  "telMinSpread": 0.05
}
```

---

## 📸 Flujo funcional

1. Usuario define precios/comisiones/capital en la calculadora.  
2. Frontend calcula rentabilidad esperada.  
3. Radar ejecuta escaneo (manual o automático).  
4. Backend consulta Binance, calcula spread y guarda snapshot.  
5. Si el spread supera umbral, se envía alerta a Telegram.

---

## 🧪 Posibles mejoras (roadmap)

- [ ] Dockerfile + docker-compose para despliegue.
- [ ] Tests unitarios para lógica de cálculo y escaneo.
- [ ] Validación de payloads y rate limiting.
- [ ] Persistencia en SQLite/PostgreSQL.
- [ ] Panel de métricas (gráficas de spread histórico).
- [ ] Autenticación para endpoints administrativos.

---

## 👨‍💻 Autor

**Dantec01**  
Proyecto: **CalculadoraP2P**  
Descripción: *Calculadora p2p para binance con bot de telegram*

---

## 📄 Licencia

Este proyecto es propietario.
Todos los derechos reservados.
No está permitido usar, copiar, modificar ni distribuir este software sin autorización previa y por escrito del autor.
