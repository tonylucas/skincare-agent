// CopilotKit runtime: relays the front's chat to the FastAPI AG-UI routes. It holds no
// model key and no data of its own: the API checks the Supabase JWT forwarded here, the
// age, the kill switch, the quota and the thread's owner on every call.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

import { EventType, HttpAgent } from "@ag-ui/client";
import { CopilotRuntime, InMemoryAgentRunner } from "@copilotkit/runtime/v2";
import { createCopilotNodeListener } from "@copilotkit/runtime/v2/node";
import { EMPTY, concat, defer, filter, tap } from "rxjs";

const api = process.env.SKINCARE_API_URL ?? "http://127.0.0.1:8000";
const origins = (process.env.SKINCARE_CORS_ORIGINS ?? "http://localhost:8081").split(",");
const port = Number(process.env.PORT ?? 4000);
// The API's body caps (api.MAX_BODY, api.MAX_SUGGESTIONS_BODY), enforced here too: the
// runtime buffers a body (to read its threadId) before the API sees it, on a 256 MB machine.
const MAX_BODY = 256 * 1024;
const MAX_SUGGEST_BODY = 4 * 1024 ** 2;

// The routes the front uses, each for its own agent. The others (threads/*, inspector,
// memories…) read the runner's in-memory events by thread id alone, whoever asks: never
// served. agent/suggest on "chat" would run the chat outside the runner's per-thread lock.
const ROUTES = {
  info: null,
  "agent/run": "chat",
  "agent/connect": "chat",
  "agent/stop": "chat",
  "agent/suggest": "suggestions",
};

/** Throws unless the API, with the caller's JWT, says the thread is hers. The runner
 * finds a run by thread id alone: without this, anyone could stop another person's
 * answer (which the API then rewinds and refunds) or hold her thread with a run. */
async function checkOwner(request, threadId) {
  const response = await fetch(`${api}/copilotkit/thread`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: request.headers.get("authorization") ?? "",
      ...(request.headers.has("fly-client-ip") ? { "fly-client-ip": request.headers.get("fly-client-ip") } : {}),
    },
    body: JSON.stringify({ threadId: String(threadId ?? "") }),
  });
  if (response.status !== 204) throw new Response("Conversation refusée.", { status: response.status === 401 ? 401 : 403 });
}

/** Runs stay in memory (stop needs them); a thread's history comes from the API's
 * checkpointer, under the caller's JWT, instead of this process's memory. */
class ApiRunner extends InMemoryAgentRunner {
  /** The run in flight per thread, as the built-in runner streams it (a replay of the run
   * from its start): what a reconnecting page needs to keep receiving the answer. */
  live = new Map();

  run(request) {
    const events = super.run(request);
    const forget = () => {
      if (this.live.get(request.threadId) === events) this.live.delete(request.threadId);
    };
    this.live.set(request.threadId, events);
    events.subscribe({ complete: forget, error: forget });
    return events;
  }

  /** The stored history first (the API refuses another person's thread), then, when a run
   * is in flight, its events minus the messages the history already holds: as the
   * built-in connect does with its own replay, which this process does not keep. */
  connect({ threadId, headers }) {
    const shown = new Set();
    let refused = false;
    const history = new HttpAgent({ url: `${api}/copilotkit/chat/history`, headers })
      .run({
        threadId,
        runId: randomUUID(),
        messages: [],
        tools: [],
        context: [],
        state: {},
        forwardedProps: {},
      })
      .pipe(
        tap((event) => {
          if (event.type === EventType.RUN_ERROR) refused = true;
          if (event.type !== EventType.MESSAGES_SNAPSHOT) return;
          for (const message of event.messages) {
            shown.add(message.id);
            for (const call of message.toolCalls ?? []) shown.add(call.id);
          }
        }),
      );
    const tail = defer(() => {
      const live = this.live.get(threadId);
      if (refused || !live) return EMPTY;
      return live.pipe(filter((event) => !shown.has(event.messageId) && !shown.has(event.toolCallId)));
    });
    return concat(history, tail);
  }
}

const runtime = new CopilotRuntime({
  agents: {
    chat: new HttpAgent({ url: `${api}/copilotkit/chat` }),
    suggestions: new HttpAgent({ url: `${api}/copilotkit/suggestions` }),
  },
  // Bounded: the default store keeps up to 512 MB of past events, past this machine's RAM.
  runner: new ApiRunner({ maxThreads: 200, maxRunsPerThread: 1, maxBytes: 32 * 1024 ** 2 }),
  // The JWT, and the browser's IP as Fly's edge stamped it: the API throttles per IP, and
  // over the private network every request would otherwise come from this machine.
  // Everything else (the browser's own headers) stays here.
  forwardHeaders: { allow: ["authorization", "fly-client-ip"] },
});

const copilot = createCopilotNodeListener({
  runtime,
  basePath: "/api/copilotkit",
  cors: { origin: origins.map((o) => o.trim()) },
  hooks: {
    // A cheap gate before any agent call; the API does the real check.
    onRequest: ({ request }) => {
      if (request.method !== "OPTIONS" && !request.headers.get("authorization")) {
        throw new Response("Connexion requise.", { status: 401 });
      }
    },
    onBeforeHandler: async ({ route, request }) => {
      if (!(route.method in ROUTES)) throw new Response("Introuvable.", { status: 404 });
      const agent = ROUTES[route.method];
      if (agent && route.agentId !== agent) throw new Response("Introuvable.", { status: 404 });
      if (route.method === "agent/stop") await checkOwner(request, route.threadId);
      else if (route.method === "agent/run" || route.method === "agent/connect") {
        const body = await request
          .clone()
          .json()
          .catch(() => ({}));
        await checkOwner(request, body?.threadId);
      }
    },
  },
});

/** Counts the body as it arrives, before anything parses it: a chunked request has no
 * Content-Length to trust. Past the cap, answers 413 and closes the connection. */
function limitBody(req, res) {
  const limit = new URL(req.url, "http://runtime").pathname.endsWith("/suggest") ? MAX_SUGGEST_BODY : MAX_BODY;
  const refuse = () => {
    console.warn(`Corps refusé : plus de ${limit} octets sur ${req.url}.`);
    if (res.headersSent) return req.destroy();
    res.writeHead(413, { "content-type": "text/plain; charset=utf-8", connection: "close" });
    res.end("Requête trop volumineuse.", () => req.destroy());
  };
  if (Number(req.headers["content-length"]) > limit) {
    refuse();
    return false;
  }
  let received = 0;
  req.on("data", (chunk) => {
    received += chunk.length;
    if (received > limit && !req.destroyed && !res.writableEnded) refuse();
  });
  return true;
}

createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" }).end('{"status":"ok"}');
    return;
  }
  if (limitBody(req, res)) copilot(req, res);
}).listen(port, () => console.log(`Runtime CopilotKit sur le port ${port}, API ${api}`));
