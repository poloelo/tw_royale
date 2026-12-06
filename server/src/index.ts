// Phase 1 : serveur minimal. La simulation autoritaire arrive en phase 2.
import { WebSocketServer } from 'ws';
import { CONFIG } from '@tdr/shared';

const PORT = Number(process.env.PORT ?? 8787);
const wss = new WebSocketServer({ port: PORT });
wss.on('connection', (ws) => ws.send(JSON.stringify({ t: 'hello', tickRate: CONFIG.tickRate, phase: 1 })));
console.log(`[server] ws://localhost:${PORT} (phase 1 : la partie solo tourne dans le navigateur)`);
