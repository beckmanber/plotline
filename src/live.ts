/** Serves a film to a team and passes along who is editing which folder. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { freshRoom } from "./session.ts";

const asset = (name: string) => readFileSync(new URL(`../assets/live/${name}`, import.meta.url), "utf8");
const roomPage = asset("room.html");
const filmScript = asset("film.js");

const MAX_BODY = 1024;
const MAX_EDITORS = 64;

type Editor = { name: string; group: string; until: number };

/** Reads a small request body, or gives undefined when it is too big. */
async function readBody(req: IncomingMessage): Promise<string | undefined> {
  let body = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_BODY) return;
  }
  return body;
}

export function relay(page: string, groups: string[], ttl = 15_000, room = freshRoom(), host = "127.0.0.1") {
  const { viewer, invite } = room;
  const viewers = new Set<ServerResponse>();
  const editors = new Map<string, Editor>();

  const revision = () => createHash("sha256").update(page).digest("hex").slice(0, 16);
  const revisionEvent = () => `event: revision\ndata: ${revision()}\n\n`;
  const editorsEvent = () =>
    `data: ${JSON.stringify([...editors.values()].map(({ name, group }) => ({ name, group })))}\n\n`;
  const broadcast = (event: string) => viewers.forEach((res) => res.write(event));

  const timer = setInterval(
    () => {
      const before = editors.size;
      for (const [id, editor] of editors) if (editor.until <= Date.now()) editors.delete(id);
      broadcast(editors.size === before ? ": ping\n\n" : editorsEvent());
    },
    Math.min(5000, ttl),
  ).unref();

  /** Applies an edit signal and gives the status to answer with. */
  function receive(body: string): number {
    const { id, name, group } = JSON.parse(body);
    if (typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id)) return 400;
    if (group === null) editors.delete(id);
    else {
      const validName = typeof name === "string" && /^[\p{L}\p{N} ._-]{1,24}$/u.test(name) && name.trim();
      if (!validName || !groups.includes(group)) return 400;
      if (!editors.has(id) && editors.size >= MAX_EDITORS) return 429;
      editors.set(id, { name, group, until: Date.now() + ttl });
    }
    broadcast(editorsEvent());
    return 204;
  }

  const server = createServer(async (req, res) => {
    const send = (status: number, type?: string, body?: string) => {
      res.writeHead(status, type ? { "Content-Type": type } : {});
      res.end(body);
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.headers.host?.split(":")[0] !== host) return send(404);

    // The secret path is enough to watch.
    const route = `${req.method} ${req.url}`;
    if (route === `GET ${viewer}`)
      return send(200, "text/html; charset=utf-8", roomPage.replace("{{REVISION}}", revision()));
    if (route === `GET ${viewer}film`) {
      const film = page.replace("</body>", () => `<script>${filmScript}</script></body>`);
      return send(200, "text/html; charset=utf-8", film);
    }
    if (route === `GET ${viewer}events`) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      viewers.add(res);
      res.on("close", () => viewers.delete(res));
      res.write(revisionEvent());
      res.write(editorsEvent());
      return;
    }

    // Sharing edits also needs the invitation.
    if (req.headers.authorization !== `Bearer ${invite}`) return send(404);
    if (route === "GET /groups") return send(200, "application/json", JSON.stringify(groups));
    if (route !== "POST /edit") return send(404);
    try {
      const body = await readBody(req);
      send(body === undefined ? 413 : receive(body));
    } catch {
      send(400);
    }
  });
  server.once("close", () => clearInterval(timer));

  function update(nextPage: string, nextGroups: string[]) {
    page = nextPage;
    groups = nextGroups;
    broadcast(revisionEvent());
  }
  return { server, viewer, invite, update };
}
