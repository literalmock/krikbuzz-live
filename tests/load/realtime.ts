// Connects many fans to a running server and checks that every ball reaches every fan, in order,
// within a second. Some fans keep losing their connection and must catch up without a gap.
//   TARGET_URL=https://example.com CLIENTS=50 DURATION=40 npm run test:load
import type { Ball } from "@krikbuzz/shared";

const target = process.env.TARGET_URL ?? "http://127.0.0.1:4000";
const clientCount = Number(process.env.CLIENTS ?? 50);
const seconds = Number(process.env.DURATION ?? 40);
const LIMIT_MS = 1000;
const REPLAY = 20;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const latestSeq = async (): Promise<number> =>
  (await (await fetch(new URL("/api/matches/demo", target))).json()).match.seq;

interface Fan {
  seqs: number[];
  /** For balls bowled while connected: when each arrived. */
  live: { seq: number; ts: number; at: number }[];
  drops: number;
}

const start = Math.max(0, (await latestSeq()) - REPLAY);
const endsAt = Date.now() + seconds * 1000;

function open(fan: Fan): Promise<WebSocket> {
  const url = new URL("/ws", target);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.search = `${new URLSearchParams({ matchId: "demo", since: `${fan.seqs.at(-1) ?? start}` })}`;
  const socket = new WebSocket(url);
  let openedAt = Number.POSITIVE_INFINITY;
  socket.onmessage = ({ data }) => {
    const at = Date.now();
    const message = JSON.parse(data) as Ball;
    if (message.type !== "ball") return;
    fan.seqs.push(message.seq);
    const ts = Date.parse(message.ts);
    if (ts > openedAt) fan.live.push({ seq: message.seq, ts, at });
  };
  return new Promise((resolve, reject) => {
    socket.onopen = () => {
      openedAt = Date.now();
      resolve(socket);
    };
    socket.onerror = () => reject(new Error("Could not connect"));
  });
}

async function runFan(dropsOut: boolean): Promise<Fan> {
  const fan: Fan = { seqs: [], live: [], drops: 0 };
  let socket = await open(fan);
  while (dropsOut && Date.now() < endsAt - 5000) {
    await sleep(1000 + Math.random() * 4000);
    socket.onmessage = null; // Whatever is in flight is lost.
    socket.close();
    fan.drops++;
    await sleep(Math.random() * 6000);
    socket = await open(fan);
  }
  await sleep(Math.max(0, endsAt - Date.now()));
  const last = await latestSeq();
  await sleep(LIMIT_MS); // The time allowed for the final ball.
  socket.close();
  if ((fan.seqs.at(-1) ?? 0) < last) throw new Error(`A fan never received ball ${last}`);
  return fan;
}

console.log(`${clientCount} fans on ${target} for ${seconds} s, one in five dropping out`);
const fans = await Promise.all(Array.from({ length: clientCount }, (_, i) => runFan(i % 5 === 0)));

const problems: string[] = [];
for (const [i, fan] of fans.entries()) {
  const wrong = fan.seqs.findIndex((seq, n) => seq !== start + 1 + n);
  if (wrong !== -1)
    problems.push(`Fan ${i}: expected ${start + 1 + wrong}, got ${fan.seqs[wrong]}`);
}
const delays = fans.flatMap((fan) => fan.live.map(({ ts, at }) => at - ts)).sort((a, b) => a - b);
const arrivals = Map.groupBy(
  fans.flatMap((fan) => fan.live),
  ({ seq }) => seq,
);
const spread = Math.max(
  ...[...arrivals.values()].map((list) => {
    const times = list.map(({ at }) => at);
    return Math.max(...times) - Math.min(...times);
  }),
);
const percentile = (p: number) =>
  delays[Math.min(delays.length - 1, Math.floor(delays.length * p))];
const slowest = delays.at(-1) ?? Number.POSITIVE_INFINITY;
if (arrivals.size < Math.floor(seconds / 3) - 1) problems.push(`Only ${arrivals.size} live balls`);
if (slowest > LIMIT_MS) problems.push(`Slowest delivery took ${slowest} ms`);

console.log(`Live balls:        ${arrivals.size}, ${delays.length} deliveries`);
console.log(`Reconnects:        ${fans.reduce((sum, fan) => sum + fan.drops, 0)}`);
// Compares the server's clock with this computer's, so both must be accurate.
console.log(
  `Bowled to arrival: p50 ${percentile(0.5)} ms, p99 ${percentile(0.99)} ms, max ${slowest} ms`,
);
console.log(`First to last fan: max ${spread} ms`);
console.log(problems.length > 0 ? `FAILED\n${problems.join("\n")}` : "PASSED");
process.exitCode = problems.length > 0 ? 1 : 0;
