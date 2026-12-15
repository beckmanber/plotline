#!/usr/bin/env node
import { relay } from "./live.ts";
import { realpath, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { renderPage } from "./page.ts";
import { makeFilm, projects, revision } from "./projects.ts";
import { roomFor, hostAddress } from "./session.ts";

const HELP = `plotline [repository or parent directory] [options]
  --out <file>        offline output (default plotline.html)
  --title <text>      name for one film
  --branch <name>     branch to follow
  --exclude <glob>    exclude files (repeatable)
  --live              watch a single project on this computer
  --team              host one project on a trusted private network
  --address <ip>      select a private network interface for --team
  --rotate            replace saved invitations on start
  --no-write          serve without writing a file
  --github <owner/repo>  include optional PR and workflow snapshots via gh
  --help              show this text

A parent directory includes immediate Git projects. Files contain names and dates, never source code.
Team links grant access to project metadata. Use a trusted private network only.`;

async function main() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string", default: "plotline.html" },
      title: { type: "string" },
      branch: { type: "string" },
      exclude: { type: "string", multiple: true },
      help: { type: "boolean", short: "h" },
      live: { type: "boolean" },
      team: { type: "boolean" },
      address: { type: "string" },
      rotate: { type: "boolean" },
      "no-write": { type: "boolean" },
      github: { type: "string" },
    },
  });
  if (v.help) return console.log(HELP);
  if (positionals.length > 1) throw Error("Give one repository or a parent directory.");
  const root = await realpath(positionals[0] ?? ".");
  const repos = await projects(root),
    live = v.live || v.team;
  if ((repos.length > 1 || repos[0] !== root) && (live || v.github))
    throw Error("Choose one project for a private room or GitHub integration.");
  if (!live && v["no-write"]) throw Error("--no-write requires --team or --live");
  const options = {
    branch: v.branch,
    exclude: v.exclude,
    title: repos.length === 1 ? v.title : undefined,
    github: v.github,
  };
  const films = [];
  const repo = repos[0]!;
  let tip = live ? await revision(repo, v.branch) : "";
  for (const path of repos) {
    try {
      films.push(await makeFilm(path, options));
    } catch (e) {
      if (repos.length === 1) throw e;
      console.warn("Skipped", JSON.stringify(path), e instanceof Error ? e.message : String(e));
    }
  }
  if (!films.length) throw Error("No readable project history.");
  const film = films[0]!;
  const page = await renderPage(film, films);
  if (!v["no-write"]) await writeFile(v.out, page);
  if (!live) {
    for (const f of films)
      console.log(JSON.stringify(f.title), f.commits.length, "commits,", f.files.length, "files.");
    console.log("Open", v.out, "in a browser.");
    return;
  }
  const host = v.team ? hostAddress(v.address) : "127.0.0.1";
  const { room, save } = await roomFor(JSON.stringify([root, !!v.team, v.branch, v.exclude]), v.rotate);
  const { server, viewer, invite, update } = relay(
    page,
    film.groups.map((g) => g.path),
    15000,
    room,
    host,
  );
  server.on("error", (e) => {
    console.error("Could not host this room.", e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  });
  server.listen(room.port, host, async () => {
    const address = server.address();
    if (!address || typeof address === "string") return;
    try {
      await save(address.port);
    } catch (e) {
      server.close();
      console.error(e);
      process.exitCode = 1;
      return;
    }
    const url = "http://" + host + ":" + address.port + viewer;
    console.log("View: " + url);
    console.log("Invite: " + url + "#" + invite);
    console.log("Keep these links private. Ctrl+C stops hosting. Restart with the same command to resume.");
    let busy = false;
    const timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const current = await revision(repo, v.branch);
        if (current !== tip) {
          const next = await makeFilm(repo, options),
            html = await renderPage(next);
          if (!v["no-write"]) await writeFile(v.out, html);
          update(
            html,
            next.groups.map((g) => g.path),
          );
          tip = current;
        }
      } catch (e) {
        console.error("Refresh failed:", e instanceof Error ? e.message : String(e));
      } finally {
        busy = false;
      }
    }, 5000);
    server.once("close", () => clearInterval(timer));
  });
}
main().catch((error: Error) => {
  console.error("plotline:", error.message);
  process.exitCode = 1;
});
