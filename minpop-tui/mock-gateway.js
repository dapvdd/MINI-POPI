#!/usr/bin/env node
'use strict';
/**
 * Mock Hermes Gateway — speaks just enough of the real gateway protocol
 * for minpop-tui to be tested without the real gateway running.
 *
 *   node mock-gateway.js [--port 9119]
 *
 * Behaviour per connection:
 *   - missing ?token=  -> close 1008 (lets the TUI exercise its auth path)
 *   - on connect      -> event gateway.ready
 *   - session.create  -> { result: { session_id: "sess-mock-001" } }
 *   - prompt.submit   -> accepted, then streams:
 *       message.start, thinking.delta, (tool.start/tool.complete when the
 *       prompt mentions "tool" or "terminal"), message.delta chunks,
 *       message.complete { status: "ok" }
 */

const WebSocket = require('ws');

const port = Number(process.argv[2] === '--port' ? process.argv[3] : 9119) || 9119;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const wss = new WebSocket.Server({ port, host: '127.0.0.1' }, () => {
  console.log(`[mock-gateway] listening on ws://127.0.0.1:${port}/api/ws`);
});

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const token = url.searchParams.get('token');
  if (!token) {
    console.log('[mock-gateway] rejected: no token (1008)');
    ws.close(1008, 'missing token');
    return;
  }
  console.log('[mock-gateway] client connected');

  const send = (obj) => ws.send(JSON.stringify(obj));
  const event = (type, payload = {}, session_id) =>
    send({ jsonrpc: '2.0', method: 'event', params: { type, session_id, payload } });

  send({ jsonrpc: '2.0', method: 'event', params: { type: 'gateway.ready' } });

  let sessionId = null;

  ws.on('message', async (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    console.log('[mock-gateway] <-', msg.method, `(id ${msg.id})`);

    if (msg.method === 'session.create') {
      sessionId = 'sess-mock-001';
      send({ jsonrpc: '2.0', id: msg.id, result: { session_id: sessionId } });
      return;
    }

    if (msg.method === 'prompt.submit') {
      send({ jsonrpc: '2.0', id: msg.id, result: { accepted: true } });
      const text = String(msg.params?.text || '');
      const wantsTool = /tool|terminal/i.test(text);

      event('message.start', {}, sessionId);
      await sleep(200);
      event('thinking.delta', { text: 'memikirkan jawaban…' }, sessionId);
      await sleep(250);

      if (wantsTool) {
        event('tool.generating', { name: 'terminal' }, sessionId);
        await sleep(200);
        event(
          'tool.start',
          { name: 'terminal', args: { command: "printf 'MOCK TOOL OK\\n'" } },
          sessionId,
        );
        await sleep(350);
        event(
          'tool.complete',
          {
            name: 'terminal',
            result: { output: 'MOCK TOOL OK\n', exit_code: 0 },
            duration_s: 0.35,
          },
          sessionId,
        );
        await sleep(200);
      }

      const reply =
        'Halo! Ini jawaban mock dari Hermes Gateway. Streaming jalan, ' +
        'session sess-mock-001 aktif, dan TUI-mu sudah bisa menampilkan ' +
        'jawaban yang mengalir kata per kata.';
      for (const chunk of reply.match(/.{1,12}/g)) {
        event('message.delta', { delta: chunk }, sessionId);
        await sleep(60);
      }
      await sleep(150);
      event('message.complete', { status: 'ok' }, sessionId);
      return;
    }

    // Unknown method: JSON-RPC error, like the real gateway would.
    send({
      jsonrpc: '2.0',
      id: msg.id ?? null,
      error: { code: -32601, message: `method not found: ${msg.method}` },
    });
  });

  ws.on('close', () => console.log('[mock-gateway] client disconnected'));
});
