// Stand-ins for GitHub and OpenRouter, so that the server can be tried without accounts, keys or money.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

export const FAKE = {
  clientId: "fake-client",
  clientSecret: "fake-client-secret",
  openRouterKey: "fake-openrouter-key",
  /** The first two are on the server's list. */
  people: [
    { id: 1001, login: "demo-drummer" },
    { id: 1002, login: "demo-partner" },
    { id: 1003, login: "demo-stranger" },
  ],
};

/** The settings that point the server at the stand-ins. All of them are made up. */
export const fakeSettings = (url, origins) => ({
  vars: { ALLOWED_ORIGINS: origins.join(","), GITHUB_URL: url, GITHUB_API_URL: `${url}/api`, OPENROUTER_URL: url },
  secrets: {
    GITHUB_CLIENT_ID: FAKE.clientId,
    GITHUB_CLIENT_SECRET: FAKE.clientSecret,
    OPENROUTER_API_KEY: FAKE.openRouterKey,
    ALLOWED_GITHUB_IDS: "1001, 1002",
  },
});

const readText = async (req) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  return body;
};

/** Kazoo's AI, for one thing: whatever is asked, it turns the volume up. */
const louder = () => ({
  choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "call-1", type: "function", function: { name: "set_knob", arguments: '{"knob":"Intensity","change":25}' } }] } }],
});

/** Starts them on `port` (0: any). `asked` collects what reached OpenRouter; `answer` decides what it says. */
export async function startStandIns(port = 0) {
  const codes = new Map();
  const tokens = new Map();
  const close = () => new Promise((done) => {
    server.close(done);
    server.closeAllConnections();
  });
  /** @type {{ url: string, asked: any[], answer: (body: any) => any, close: () => Promise<unknown> }} */
  const standIns = { url: "", asked: [], answer: (_body) => louder(), close };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, standIns.url);
    const json = (value, status = 200) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
    const q = url.searchParams;

    if (url.pathname === "/login/oauth/authorize") {
      const back = (params) => `${q.get("redirect_uri")}?${new URLSearchParams({ ...params, state: q.get("state") })}`;
      const links = FAKE.people.map((person) => {
        const code = randomUUID();
        codes.set(code, { person, challenge: q.get("code_challenge") });
        return `<p><a href="${back({ code })}">Continue as ${person.login}</a></p>`;
      });
      return res.writeHead(200, { "Content-Type": "text/html" }).end(`<title>Stand-in for GitHub</title><h1>Stand-in for GitHub</h1><p>No real account is used.</p>${links.join("")}<p><a href="${back({ error: "access_denied" })}">Cancel</a></p>`);
    }
    if (url.pathname === "/login/oauth/access_token") {
      const body = JSON.parse(await readText(req));
      const login = codes.get(body.code);
      codes.delete(body.code);
      const proof = createHash("sha256").update(body.code_verifier ?? "").digest("base64url");
      if (!login || login.challenge !== proof || body.client_id !== FAKE.clientId || body.client_secret !== FAKE.clientSecret) return json({ error: "bad_verification_code" });
      const token = randomUUID();
      tokens.set(token, login.person);
      return json({ access_token: token, token_type: "bearer", scope: "" });
    }
    if (url.pathname === "/api/user") {
      const person = tokens.get(req.headers.authorization?.replace("Bearer ", ""));
      return person ? json(person) : json({ message: "Bad credentials" }, 401);
    }
    if (url.pathname === "/api/v1/chat/completions") {
      const body = JSON.parse(await readText(req));
      if (req.headers.authorization !== `Bearer ${FAKE.openRouterKey}`) return json({ error: { code: 401, message: "No auth" } }, 401);
      standIns.asked.push(body);
      const answer = await standIns.answer(body);
      return json(answer.body ?? answer, answer.status ?? 200);
    }
    return json({ message: "Not Found" }, 404);
  });

  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  standIns.url = `http://127.0.0.1:${server.address().port}`;
  return standIns;
}
