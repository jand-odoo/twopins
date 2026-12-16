// Live updates for Two Pins. The Pages API forwards an app's WebSocket here (GET /api/live, already
// signed in through Access) and POSTs /notify after every change; the room then tells every open
// app "changed" and they reload their data. Uses WebSocket Hibernation, so the room sleeps (and
// costs nothing) between changes; pings are answered without waking it.
import { DurableObject } from 'cloudflare:workers';

interface Env { ROOM: DurableObjectNamespace<LiveRoom> }

export class LiveRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/notify' && request.method === 'POST') {
      const { by = '', what = '' }: { by?: string; what?: string } = await request.json<{ by?: string; what?: string }>().catch(() => ({}));
      const msg = JSON.stringify({ type: 'changed', by, what, at: Date.now() });
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch { /* closing */ } }
      return new Response(null, { status: 204 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage() { /* apps only send pings, answered automatically */ }
  async webSocketClose(ws: WebSocket, code: number) { try { ws.close(code === 1005 ? 1000 : code); } catch { /* already closed */ } }
}

export default {
  fetch: () => new Response('Not here', { status: 404 }),
} satisfies ExportedHandler<Env>;
