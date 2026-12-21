/**
 * WebSocket progress emitter — streams portal operation logs to the web app.
 */
import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'node:http';

let wss: WebSocketServer | null = null;

export function attachProgressSocket(server: Server): void {
  wss = new WebSocketServer({ server, path: '/ws/portal/progress' });
  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'connected', ts: Date.now() }));
  });
}

export function emit(portal: string, step: string, detail?: string): void {
  if (!wss) return;
  const msg = JSON.stringify({ type: 'progress', portal, step, detail, ts: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

export function emitError(portal: string, error: string): void {
  if (!wss) return;
  const msg = JSON.stringify({ type: 'error', portal, error, ts: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

export function emitDone(portal: string, result: unknown): void {
  if (!wss) return;
  const msg = JSON.stringify({ type: 'done', portal, result, ts: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}
