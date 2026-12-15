import { createServer, type ServerResponse } from "node:http";
import { freshRoom } from "./session.ts";
import { createHash } from "node:crypto";

// Only the live wrapper connects to the relay. The film keeps its offline CSP.
export function relay(page: string, paths: string[], ttl = 15000, room = freshRoom(), host = "127.0.0.1") {
  const { viewer, invite } = room;
  const version = () => createHash("sha256").update(page).digest("hex").slice(0, 16);
  let revision = version();
  const clients = new Set<ServerResponse>();
  const active = new Map<string, { name: string; group: string; until: number }>();
  const snapshot = () =>
    "data: " + JSON.stringify([...active.values()].map(({ name, group }) => ({ name, group }))) + "\n\n";
  function broadcast() {
    const data = snapshot();
    for (const client of clients) client.write(data);
  }
  const timer = setInterval(
    () => {
      let changed = false;
      for (const [id, p] of active)
        if (p.until <= Date.now()) {
          active.delete(id);
          changed = true;
        }
      if (changed) broadcast();
      else for (const client of clients) client.write(": ping\n\n");
    },
    Math.min(5000, ttl),
  ).unref();
  const livePage = () =>
    page.replace(
      "</body>",
      () => `<script>
    const badge=node("div","Connecting…");
    badge.id="team"; badge.setAttribute("role","status"); document.querySelector("main").append(badge);
    setAmbient(true);
    const copy=node("button","Copy invite");
    copy.hidden=true;
    $("actions").prepend(copy);
    copy.onclick=()=>parent.postMessage("invite",location.origin);
    window.addEventListener("message",e=>{
      if(e.source!==parent||e.origin!==location.origin) return;
      if(e.data==="canInvite") copy.hidden=false;
    });
    window.addEventListener("message",e=>{
      if(e.source!==parent || e.origin!==location.origin || !Array.isArray(e.data?.people)) return;
      crewUpdate(e.data.people);
      badge.textContent=e.data.online ? "Live · "+(presence.length?presence.map(p=>p.name+" / "+(p.group==="*"?"other":p.group||"root")).join(" · "):"No recent edits"):"Reconnecting…";
      dirty=true;
    });
  </script></body>`,
    );
  const wrapper = () => `<!doctype html><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'self'; frame-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'">
    <title>plotline · Live</title><style>iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style>
    <iframe title="Live galaxy" src="film"></iframe><script>
    const frame=document.querySelector("iframe");
    const invitation=location.href;
    const canInvite=/^#[a-f0-9]{48}$/.test(location.hash);
    window.addEventListener("message",e=>{
      if(e.origin!==location.origin||e.source!==frame.contentWindow||e.data!=="invite"||!canInvite) return;
      navigator.clipboard?.writeText(invitation).catch(()=>prompt("Copy this team invite",invitation));
      if(!navigator.clipboard) prompt("Copy this team invite",invitation);
    });
    const feed=new EventSource("events");
    let state={online:false,people:[]};
    function show(){
      if(canInvite) frame.contentWindow.postMessage("canInvite",location.origin);
      frame.contentWindow.postMessage(state,location.origin);
    }
    frame.onload=show;
    feed.onmessage=e=>{state={online:true,people:JSON.parse(e.data)};show();};
    feed.addEventListener("revision",e=>{if(e.data!=="${revision}") location.reload();});
    feed.onerror=()=>{state={online:false,people:[]};show();};
    </script>`;
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const reject = (status = 404) => {
      res.writeHead(status);
      res.end();
    };
    if (req.headers.host?.split(":")[0] !== host) return reject();
    if (req.method === "GET" && (req.url === viewer || req.url === viewer + "film")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(req.url === viewer ? wrapper() : livePage());
      return;
    }
    if (req.method === "GET" && req.url === viewer + "events") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      clients.add(res);
      res.on("close", () => clients.delete(res));
      res.write("event: revision\ndata: " + revision + "\n\n");
      res.write(snapshot());
      return;
    }
    if (req.headers.authorization !== "Bearer " + invite) return reject();
    if (req.method === "GET" && req.url === "/groups") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(paths));
      return;
    }
    if (req.method !== "POST" || req.url !== "/edit") return reject();
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 1024) return reject(413);
      }
      const { id, name, group } = JSON.parse(body);
      if (typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id)) return reject(400);
      if (group === null) active.delete(id);
      else {
        if (
          typeof name !== "string" ||
          !/^[\p{L}\p{N} ._-]{1,24}$/u.test(name) ||
          !name.trim() ||
          !paths.includes(group)
        )
          return reject(400);
        if (!active.has(id) && active.size >= 64) return reject(429);
        active.set(id, { name, group, until: Date.now() + ttl });
      }
      broadcast();
      res.writeHead(204);
      res.end();
    } catch {
      reject(400);
    }
  });
  server.once("close", () => clearInterval(timer));
  function update(html: string, groups: string[]) {
    page = html;
    paths = groups;
    revision = version();
    for (const client of clients) client.write("event: revision\ndata: " + revision + "\n\n");
  }
  return { server, viewer, invite, update };
}
