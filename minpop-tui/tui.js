#!/usr/bin/env node
'use strict';
/**
 * MINPOP TUI — terminal virtual office for the Hermes Gateway.
 *
 * Prototype: connects to the same gateway the web dashboard (hermes-office)
 * uses, over JSON-RPC 2.0 on WebSocket, and renders the session as a live
 * terminal "office": boot animation, streaming answers, tool calls, status.
 *
 * Protocol (proven by hermes-ws-poc/poc2..poc5):
 *   connect ws://127.0.0.1:9119/api/ws?token=<HERMES_TOKEN>
 *   <- event gateway.ready
 *   -> { jsonrpc: "2.0", id, method: "session.create", params: {} }
 *   <- { id, result: { session_id } }
 *   -> { jsonrpc: "2.0", id, method: "prompt.submit",
 *        params: { session_id, text } }
 *   <- events: message.start, thinking.delta, reasoning.delta,
 *      tool.generating, tool.start, tool.complete,
 *      message.delta { payload.delta }, message.complete { status }
 *
 * Run:
 *   HERMES_TOKEN=<token> npm start          # against the real gateway
 *   npm run mock   # in another terminal, then npm start (mock gateway)
 *
 * Commands while running: /quit, /exit, /retry, /status. Ctrl+C quits.
 */

const WebSocket = require('ws');
const readline = require('readline');

const WS_URL = process.env.HERMES_WS_URL || 'ws://127.0.0.1:9119/api/ws';
const TOKEN = process.env.HERMES_TOKEN || process.env.HERMES_SESSION_TOKEN || '';
const USE_COLOR = process.stdout.isTTY && !process.env.NO_COLOR;

const C = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  green: '\x1b[92m',
  yellow: '\x1b[33m',
  red: '\x1b[91m',
  cyan: '\x1b[96m',
};
const paint = (color, s) => (USE_COLOR ? color + s + C.reset : s);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- output
// The terminal is append-only in this prototype: one live spinner line at
// most, everything else is printed as lines. `atLineStart` tracks whether
// the cursor is at the start of a fresh line so streamed deltas, tool
// events and the spinner never overwrite each other.
let atLineStart = true;
let spinnerTimer = null;
let spinnerFrame = 0;
const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

function rawWrite(s) {
  process.stdout.write(s);
  atLineStart = s.endsWith('\n');
}

function newlineIfNeeded() {
  if (!atLineStart) rawWrite('\n');
}

function stopSpinner() {
  if (spinnerTimer) {
    clearInterval(spinnerTimer);
    spinnerTimer = null;
    rawWrite('\r\x1b[K');
  }
}

function startSpinner(labelFn) {
  stopSpinner();
  spinnerTimer = setInterval(() => {
    const frame = SPINNER[spinnerFrame++ % SPINNER.length];
    rawWrite(`\r${frame} ${labelFn()} \x1b[K`);
  }, 90);
}

function say(line) {
  stopSpinner();
  newlineIfNeeded();
  rawWrite(line + '\n');
}

function sayDim(line) {
  say(paint(C.dim, line));
}

// ---------------------------------------------------------------- state
let ws = null;
let rpcId = 1;
let sessionCreateId = null;
let promptSubmitId = null;
let sessionId = null;
let status = 'OFFLINE';
let turnActive = false;
let answerStarted = false;
let shouldQuit = false;
let pendingQuit = false;
let stdinEnded = false;
let authFailed = false;
let reconnectAttempt = 0;
let reconnectTimer = null;
const inputQueue = [];

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: paint(C.green, '› '),
});

function setStatus(next, note) {
  status = next;
  if (note) sayDim(`[status] ${next} — ${note}`);
}

function promptUser() {
  if (!shouldQuit && !turnActive && sessionId) rl.prompt();
}

// ---------------------------------------------------------------- rpc
function sendRpc(method, params) {
  const id = rpcId++;
  ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
  return id;
}

// ---------------------------------------------------------------- connect
function connect() {
  if (shouldQuit || authFailed) return;
  const url = `${WS_URL}?token=${encodeURIComponent(TOKEN)}`;
  setStatus('CONNECTING', `ke ${WS_URL}`);
  startSpinner(() => `menghubungi gateway… (${status})`);

  ws = new WebSocket(url);

  ws.on('open', () => {
    say('🔌 WebSocket tersambung, menunggu gateway.ready…');
  });

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    handleMessage(msg);
  });

  ws.on('error', (err) => {
    const text = String((err && err.message) || err);
    if (/401|403/.test(text) || /unexpected server response/i.test(text)) {
      onAuthFailure(text);
    }
  });

  ws.on('close', (code, reason) => {
    if (shouldQuit || authFailed || pendingQuit) return;
    if (code === 1008) {
      onAuthFailure(`gateway menutup koneksi (1008 ${reason || ''})`);
      return;
    }
    stopSpinner();
    sessionId = null;
    turnActive = false;
    answerStarted = false;
    say(paint(C.yellow, `🔌 koneksi putus (code ${code}). mencoba sambung lagi…`));
    scheduleReconnect();
  });
}

function scheduleReconnect() {
  if (shouldQuit || authFailed) return;
  reconnectAttempt += 1;
  const delay = Math.min(1000 * 2 ** (reconnectAttempt - 1), 15000);
  setStatus('OFFLINE', `reconnect #${reconnectAttempt} dalam ${delay / 1000}s`);
  reconnectTimer = setTimeout(connect, delay);
}

function onAuthFailure(detail) {
  if (authFailed) return;
  authFailed = true;
  stopSpinner();
  say(paint(C.red, '❌ Token ditolak gateway (401/403). Retry dihentikan supaya tidak nge-hammer gateway.'));
  sayDim(`  detail: ${detail}`);
  say('  Pulihkan token lalu jalankan lagi:');
  say('    (Invoke-WebRequest http://localhost:9119/).Content   # salin window.__HERMES_SESSION_TOKEN__');
  say('    $env:HERMES_TOKEN = "<token baru>"; npm start');
  shutdown(1);
}

// ---------------------------------------------------------------- messages
function handleMessage(msg) {
  // Gateway ready -> create a session.
  if (msg.method === 'event' && msg.params?.type === 'gateway.ready') {
    stopSpinner();
    say(paint(C.green, '⚡ Gateway ready!'));
    sessionCreateId = sendRpc('session.create', {});
    return;
  }

  // Session created.
  if (msg.id && msg.id === sessionCreateId && msg.result?.session_id) {
    sessionId = msg.result.session_id;
    reconnectAttempt = 0;
    setStatus('IDLE', `session ${sessionId}`);
    say(`🆕 Session: ${paint(C.cyan, sessionId)}`);
    sayDim('Ketik prompt lalu Enter. /status, /retry, /quit.');
    flushQueue();
    // stdin already ended (piped input) and nothing was queued: nothing
    // left to do, exit instead of idling at a prompt nobody can type at.
    if (stdinEnded && inputQueue.length === 0 && !turnActive) {
      shutdown(0);
      return;
    }
    promptUser();
    return;
  }

  // prompt.submit accepted / rejected.
  if (msg.id && msg.id === promptSubmitId) {
    if (msg.error) {
      stopSpinner();
      say(paint(C.red, `❌ prompt.submit ditolak: ${msg.error.message || JSON.stringify(msg.error)}`));
      turnActive = false;
      setStatus('IDLE');
      promptUser();
    }
    return;
  }

  if (msg.method !== 'event') return;
  const type = msg.params?.type;
  const payload = msg.params?.payload ?? {};

  switch (type) {
    case 'message.start':
      turnActive = true;
      answerStarted = false;
      setStatus('THINKING');
      break;

    case 'thinking.delta':
    case 'reasoning.delta':
      // Thinking streams in; keep the spinner moving, don't spam the log.
      setStatus('THINKING');
      break;

    case 'tool.generating':
      setStatus('PREPARING TOOL', payload.name || '');
      break;

    case 'tool.start': {
      const cmd = payload.args?.command ?? payload.context ?? '';
      setStatus('WORKING', payload.name || '');
      say(paint(C.yellow, `⚙ tool.start: ${payload.name || '?'}${cmd ? ` — ${cmd}` : ''}`));
      break;
    }

    case 'tool.complete': {
      const out = payload.result?.output ?? payload.result_text ?? '';
      const code = payload.result?.exit_code;
      const dur = payload.duration_s;
      setStatus('TOOL DONE', payload.name || '');
      say(
        paint(
          C.yellow,
          `✅ tool.complete: ${payload.name || '?'}${dur !== undefined ? ` (${dur}s` : ''}${
            code !== undefined ? `, exit ${code}` : ''
          }${dur !== undefined || code !== undefined ? ')' : ''}`,
        ),
      );
      if (out) sayDim(`   output: ${String(out).slice(0, 200)}`);
      break;
    }

    case 'message.delta': {
      const delta = payload.delta ?? '';
      if (!delta) break;
      if (!answerStarted) {
        answerStarted = true;
        stopSpinner();
        newlineIfNeeded();
        rawWrite(paint(C.green, 'hermes › '));
      }
      rawWrite(delta);
      break;
    }

    case 'message.complete':
      stopSpinner();
      newlineIfNeeded();
      turnActive = false;
      answerStarted = false;
      setStatus(payload.status === 'error' ? 'ERROR' : 'IDLE');
      sayDim(`🏁 ${payload.status === 'error' ? 'turn selesai dengan error' : 'turn selesai'} (${payload.status || 'ok'})`);
      if (pendingQuit || (stdinEnded && inputQueue.length === 0)) {
        shutdown(0);
        return;
      }
      flushQueue();
      promptUser();
      break;

    default:
      break;
  }
}

// ---------------------------------------------------------------- input
// Prompts typed before the session is ready are queued and run in order
// once the session exists, so pasting early (or piping input) just works.
function submitPrompt(text) {
  turnActive = true;
  setStatus('THINKING');
  newlineIfNeeded();
  rawWrite(`${paint(C.cyan, 'you › ')}${text}\n`);
  startSpinner(() => 'Hermes mikir…');
  promptSubmitId = sendRpc('prompt.submit', { session_id: sessionId, text });
}

function flushQueue() {
  if (turnActive || !sessionId || pendingQuit || shouldQuit) return;
  if (inputQueue.length === 0) return;
  submitPrompt(inputQueue.shift());
}

rl.on('line', (line) => {
  const text = line.trim();
  if (text === '/quit' || text === '/exit') {
    shutdown(0);
    return;
  }
  if (text === '/retry') {
    if (ws) ws.close();
    if (reconnectTimer) clearTimeout(reconnectTimer);
    authFailed = false;
    reconnectAttempt = 0;
    say('↻ mencoba sambung ulang…');
    connect();
    return;
  }
  if (text === '/status') {
    say(`status: ${status} | session: ${sessionId || '-'} | gateway: ${WS_URL}`);
    promptUser();
    return;
  }
  if (!text) {
    promptUser();
    return;
  }
  if (!sessionId) {
    inputQueue.push(text);
    sayDim('⏳ belum terhubung — prompt masuk antrean, jalan otomatis begitu session siap.');
    return;
  }
  if (turnActive) {
    sayDim('⏳ Hermes masih mikir — tunggu turn ini selesai dulu.');
    promptUser();
    return;
  }
  submitPrompt(text);
});

rl.on('close', () => {
  // stdin EOF (e.g. piped input ended, or /dev/null). If a turn is still
  // streaming, let it finish first, then quit — otherwise the answer
  // would be cut off. While still booting/connecting, just record it;
  // the session-ready / turn-complete handlers decide the exit.
  stdinEnded = true;
  if (turnActive) {
    pendingQuit = true;
  } else if (!shouldQuit && sessionId) {
    shutdown(0);
  }
});

process.on('SIGINT', () => shutdown(0));

function shutdown(code) {
  if (shouldQuit && code === 0) return;
  shouldQuit = true;
  stopSpinner();
  if (reconnectTimer) clearTimeout(reconnectTimer);
  try {
    if (ws && ws.readyState === WebSocket.OPEN) ws.close();
  } catch {
    /* ignore */
  }
  newlineIfNeeded();
  say(paint(C.dim, '👋 MINPOP TUI berhenti. Sampai jumpa.'));
  try {
    rl.close();
  } catch {
    /* ignore */
  }
  process.exit(code);
}

// ---------------------------------------------------------------- boot
async function boot() {
  rawWrite('\n');
  rawWrite(paint(C.green, '┌─ MINPOP ────────────────────────────────┐\n'));
  rawWrite(paint(C.green, '│  HERMES VIRTUAL OFFICE · terminal     │\n'));
  rawWrite(paint(C.green, '└─────────────────────────────────────────┘\n'));

  // Fail fast on a missing token, before the boot animation / sleeps.
  if (!TOKEN) {
    say(paint(C.red, '❌ HERMES_TOKEN belum diset.'));
    say('   Set dulu token dashboard session gateway:');
    say('     $env:HERMES_TOKEN = "<token>"; npm start');
    sayDim('   (token bisa diambil dari root HTML gateway: (Invoke-WebRequest http://localhost:9119/).Content)');
    process.exit(1);
  }

  await sleep(150);
  sayDim('[boot] minpop-tui v0.1.0');
  await sleep(120);
  sayDim(`[boot] gateway: ${WS_URL}`);
  await sleep(120);

  connect();
}

boot();
