import type { FastifyInstance } from "fastify";
import { type WebSocket, WebSocketServer } from "ws";
import { z } from "zod";
import { sinceParam } from "../match/since.ts";
import { CLOSE, type Hub } from "./hub.ts";

const HEARTBEAT_MS = 25_000;

const paramsSchema = z.object({
  matchId: z.string().min(1).max(100),
  since: sinceParam.optional(),
});

/** Serves /ws?matchId=<id>&since=<seq> on the app's own port. */
export function attachWebSocket(app: FastifyInstance, hub: Hub): void {
  // Fans only listen, so anything large sent to us is refused.
  const server = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const alive = new WeakSet<WebSocket>();

  app.server.on("upgrade", (request, socket, head) => {
    const url = URL.parse(request.url ?? "", "http://localhost");
    if (url?.pathname !== "/ws") {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    server.handleUpgrade(request, socket, head, (ws) => {
      ws.on("error", (error) => app.log.debug(error, "WebSocket error"));
      alive.add(ws);
      ws.on("pong", () => alive.add(ws));
      // Bad input is refused after connecting, because browsers hide the reason otherwise.
      const params = paramsSchema.safeParse(Object.fromEntries(url.searchParams));
      if (!params.success) {
        ws.close(CLOSE.badRequest, "matchId is required and since must be a whole number");
        return;
      }
      void hub.connect(ws, params.data.matchId, params.data.since ?? null);
    });
  });

  // Finds connections that died without saying so, and keeps proxies from closing quiet ones.
  const heartbeat = setInterval(() => {
    for (const ws of server.clients) {
      if (!alive.delete(ws)) ws.terminate();
      else ws.ping();
    }
  }, HEARTBEAT_MS);

  // Before the HTTP server closes, because it waits for open connections.
  app.addHook("preClose", async () => {
    clearInterval(heartbeat);
    hub.close();
    const deadline = setTimeout(() => {
      for (const ws of server.clients) ws.terminate();
    }, 1000);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    clearTimeout(deadline);
  });
}
