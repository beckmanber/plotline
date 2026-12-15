#!/usr/bin/env node
import { realpath, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { relay } from "./live.ts";
import { renderPage } from "./page.ts";
import { makeFilm, projects, revision, type FilmOptions, type ProjectFilm } from "./projects.ts";
import { hostAddress, roomFor } from "./session.ts";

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

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const groupPaths = (film: ProjectFilm) => film.groups.map((group) => group.path);

function readArgs() {
  return parseArgs({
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
}
type Flags = ReturnType<typeof readArgs>["values"];

/** Writes a page with one film, or a galaxy when there are several projects. */
async function generate(repos: string[], options: FilmOptions, out: string) {
  const films: ProjectFilm[] = [];
  for (const repo of repos) {
    try {
      films.push(await makeFilm(repo, options));
    } catch (error) {
      if (repos.length === 1) throw error;
      console.warn("Skipped", JSON.stringify(repo), messageOf(error));
    }
  }
  if (!films.length) throw new Error("No readable project history.");
  await writeFile(out, await renderPage(...films));
  for (const film of films)
    console.log(JSON.stringify(film.title), film.commits.length, "commits,", film.files.length, "files.");
  console.log("Open", out, "in a browser.");
}

/** Serves one project and refreshes it when the local branch gets new commits. */
async function host(repo: string, options: FilmOptions, flags: Flags) {
  let tip = "";
  const film = async () => {
    tip = await revision(repo, options.branch);
    const next = await makeFilm(repo, options);
    const page = await renderPage(next);
    if (!flags["no-write"]) await writeFile(flags.out, page);
    return [page, groupPaths(next)] as const;
  };

  const [page, groups] = await film();
  const address = flags.team ? hostAddress(flags.address) : "127.0.0.1";
  const key = JSON.stringify([repo, !!flags.team, flags.branch, flags.exclude]);
  const { room, save } = await roomFor(key, flags.rotate);
  const { server, viewer, invite, update } = relay(page, groups, undefined, room, address);

  await new Promise<void>((resolve, reject) => {
    server.once("error", (error) => reject(new Error(`Could not host this room. ${error.message}`)));
    server.listen(room.port, address, resolve);
  });
  const { port } = server.address() as { port: number };
  await save(port).catch((error) => {
    server.close();
    throw error;
  });
  const url = `http://${address}:${port}${viewer}`;
  console.log(`View: ${url}`);
  console.log(`Invite: ${url}#${invite}`);
  console.log("Keep these links private. Ctrl+C stops hosting. Restart with the same command to resume.");

  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    const shown = tip;
    try {
      if ((await revision(repo, options.branch)) !== shown) update(...(await film()));
    } catch (error) {
      tip = shown;
      console.error("Refresh failed:", messageOf(error));
    }
    busy = false;
  }, 5000);
}

async function main() {
  const { values: flags, positionals } = readArgs();
  if (flags.help) return console.log(HELP);
  if (positionals.length > 1) throw new Error("Give one repository or a parent directory.");
  const given = positionals[0] ?? ".";
  const root = await realpath(given).catch(() => {
    throw new Error(`There is no folder at ${given}`);
  });
  const repos = await projects(root);
  const live = flags.live || flags.team;
  if (repos[0] !== root && (live || flags.github))
    throw new Error("Choose one project for a private room or GitHub integration.");
  if (!live && flags["no-write"]) throw new Error("--no-write requires --team or --live");

  const options: FilmOptions = {
    branch: flags.branch,
    exclude: flags.exclude,
    title: repos.length === 1 ? flags.title : undefined,
    github: flags.github,
  };
  if (live) await host(root, options, flags);
  else await generate(repos, options, flags.out);
}

main().catch((error: unknown) => {
  console.error("plotline:", messageOf(error));
  process.exitCode = 1;
});
