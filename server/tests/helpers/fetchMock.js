// Replaces globalThis.fetch for the server code under test. Every outgoing
// call (Python AI service, Cloudflare Turnstile, R2, job feeds) is recorded;
// a call nobody registered a handler for fails like a refused connection, so
// a test can never reach a real service by accident.
//
//   fetchMock.on("POST", "/ask", () => json({ answer: "hi" }))
//   fetchMock.on("POST", /turnstile/, ...)
//   fetchMock.calls  → [{ method, url, path, headers, body, json }]

const realFetch = globalThis.fetch;

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

async function readBody(body) {
  if (body == null) return null;
  if (typeof body === "string") return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof FormData) return body;
  if (typeof body[Symbol.asyncIterator] === "function") {
    const chunks = [];
    for await (const chunk of body) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  }
  return body;
}

export const fetchMock = {
  calls: [],
  handlers: [],

  install() {
    globalThis.fetch = (input, init) => this.handle(input, init);
  },
  uninstall() {
    globalThis.fetch = realFetch;
  },
  reset() {
    this.calls = [];
    this.handlers = [];
  },

  // method: "GET" | "POST" | ... | "*"; match: a path (exact, query ignored),
  // a RegExp tested against the full URL, or a function(call).
  on(method, match, respond) {
    this.handlers.push({ method: method.toUpperCase(), match, respond });
    return this;
  },

  callsTo(match) {
    return this.calls.filter((c) => matches(match, c));
  },

  async handle(input, init = {}) {
    const url = new URL(String(input?.url ?? input));
    const method = String(init.method || "GET").toUpperCase();
    const headers = Object.fromEntries(new Headers(init.headers || {}).entries());
    const body = await readBody(init.body);
    let parsed;
    if (typeof body === "string") {
      try {
        parsed = JSON.parse(body);
      } catch {
        parsed = undefined;
      }
    }
    const call = { method, url: url.toString(), host: url.host, path: url.pathname, search: url.search, headers, body, json: parsed };
    this.calls.push(call);
    // Latest registration wins, so a test can override a default.
    for (let i = this.handlers.length - 1; i >= 0; i--) {
      const h = this.handlers[i];
      if ((h.method === "*" || h.method === method) && matches(h.match, call)) {
        const result = await h.respond(call);
        if (result instanceof Error) throw result;
        return result;
      }
    }
    throw new TypeError(`fetch failed (test mock: no handler for ${method} ${url})`);
  },
};

function matches(match, call) {
  if (typeof match === "function") return match(call);
  if (match instanceof RegExp) return match.test(call.url);
  return call.path === match;
}
