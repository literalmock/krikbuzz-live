/*
 * Runs two real servers, linked by Redis, on a database of their own. Fans on both watch and chat
 * while the server that bowls is killed without warning. Takes about 30 s.
 */
import { type ChildProcess, spawn } from "node:child_process";
import type { Ball } from "@krikbuzz/shared";
import { createTestDb } from "../../apps/server/test/test-db.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const problems: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok    " : "FAILED"} ${what}`);
  if (!ok) problems.push(what);
};

const { db, drop, url: databaseUrl } = await createTestDb();
const PORTS = [4101, 4102] as const;
const servers = new Map<number, { process: ChildProcess; log: string }>();
function start(port: number) {
  const child = spawn(process.execPath, ["apps/server/src/index.ts"], {
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: databaseUrl,
      REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6380",
      AUTH_SECRET: "only-for-this-check-0123456789-0123456789",
      // The free AI limits are for fans.
      GROQ_API_KEY: "",
      GEMINI_API_KEY: "",
      LOG_LEVEL: "info",
    },
  });
  const server = { process: child, log: "" };
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (data) => {
      server.log += data;
    });
  }
  servers.set(port, server);
}
async function ready(port: number) {
  for (let i = 0; i < 60; i++) {
    const response = await fetch(`http://127.0.0.1:${port}/api/ready`).catch(() => null);
    if (response?.ok && servers.get(port)?.log.includes("Linked to the other")) return;
    await sleep(250);
  }
  throw new Error(`Server ${port} did not start:\n${servers.get(port)?.log}`);
}

interface Fan {
  seqs: number[];
  delays: number[];
  chat: string[];
}
/** Watches like the web app: when its server is gone, it goes on with the other one. */
function watch(first: number, until: AbortSignal): Fan {
  const fan: Fan = { seqs: [], delays: [], chat: [] };
  let port = first;
  const connect = () => {
    if (until.aborted) return;
    const since = fan.seqs.at(-1);
    const query = new URLSearchParams({ matchId: "demo", ...(since && { since: `${since}` }) });
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?${query}`);
    let live = false;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.type === "ready") live = true;
      if (message.type === "chat") fan.chat.push(message.text);
      if (message.type !== "ball") return;
      const ball = message as Ball;
      fan.seqs.push(ball.seq);
      if (live) fan.delays.push(Date.now() - Date.parse(ball.ts));
    };
    socket.onclose = () => {
      port = PORTS.find((other) => other !== port) ?? port;
      setTimeout(connect, 200);
    };
    until.addEventListener("abort", () => socket.close());
  };
  connect();
  return fan;
}

const stop = new AbortController();
try {
  // One first, so that it is known which server bowls.
  start(PORTS[0]);
  await ready(PORTS[0]);
  start(PORTS[1]);
  await ready(PORTS[1]);
  while (!servers.get(PORTS[0])?.log.includes("Simulator started")) await sleep(100);

  const fans = Array.from({ length: 20 }, (_, i) => watch(PORTS[i % 2] as number, stop.signal));
  await sleep(6000);

  const api = (port: number, path: string, body: object, token = "") =>
    fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  const fan = { email: "fan@example.com", password: "long enough", name: "Asha" };
  const { token } = await (await api(PORTS[0], "/api/auth/signup", fan)).json();
  const codes: number[] = [];
  for (let i = 0; i < 6; i++) {
    const response = await api(
      PORTS[i % 2] as number,
      "/api/matches/demo/chat",
      { text: `Message ${i + 1}` },
      token,
    );
    codes.push(response.status);
  }
  check(
    codes.join() === "201,201,201,201,201,429",
    `the sixth message is refused, across both servers (${codes})`,
  );
  await sleep(500);
  const heard = fans.filter(({ chat }) => chat.length === 5).length;
  check(
    heard === fans.length,
    `chat from either server reaches fans of both (${heard} of ${fans.length})`,
  );
  const slowest = Math.max(...fans.flatMap(({ delays }) => delays));
  check(
    slowest < 1000,
    `every ball reaches fans of both servers within a second (slowest ${slowest} ms)`,
  );

  const before = Math.max(...fans.map(({ seqs }) => seqs.at(-1) ?? 0));
  servers.get(PORTS[0])?.process.kill("SIGKILL");
  const killedAt = Date.now();
  while (
    Math.max(...fans.map(({ seqs }) => seqs.at(-1) ?? 0)) <= before &&
    Date.now() - killedAt < 10_000
  ) {
    await sleep(50);
  }
  const pause = Date.now() - killedAt;
  check(
    pause < 6000,
    `play goes on after the bowling server is killed (next ball after ${pause} ms)`,
  );
  await sleep(8000);
  stop.abort();
  const whole = fans.filter(({ seqs }) =>
    seqs.every((seq, i) => i === 0 || seq === (seqs[i - 1] as number) + 1),
  );
  check(
    whole.length === fans.length,
    `no fan missed or repeated a ball (${whole.length} of ${fans.length})`,
  );
  const last = Math.max(...fans.map(({ seqs }) => seqs.at(-1) ?? 0));
  check(
    fans.every(({ seqs }) => (seqs.at(-1) ?? 0) >= last - 1),
    `every fan is up to date (ball ${last})`,
  );
} catch (error) {
  problems.push(String(error));
  console.error(error);
} finally {
  stop.abort();
  for (const { process: child } of servers.values()) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const closed = new Promise((resolve) => child.once("exit", resolve));
    child.kill("SIGTERM");
    await closed;
  }
  await db.query("SELECT 1");
  await drop();
}
console.log(problems.length === 0 ? "PASSED" : "FAILED");
process.exit(problems.length === 0 ? 0 : 1);
