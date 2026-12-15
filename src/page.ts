import { readFile } from "node:fs/promises";
import type { Film } from "./story.ts";

const asset = (name: string) => readFile(new URL(`../assets/${name}`, import.meta.url));

// The browser runs one classic script. Keep initialization explicit so the
// standalone HTML works from file:// without a bundler or module requests.
const playerFiles = [
  "player/timeline.js",
  "player/palette.js",
  "player/camera.js",
  "player/captions.js",
  "player/surfaces.js",
  "player/drawing.js",
  "player/layout.js",
  "player/scene.js",
  "player/transfers.js",
  "player/visitor.js",
  "player/activity.js",
  "player/galaxy.js",
  "player/hotspots.js",
  "player/landing.js",
  "player/playback.js",
  "player/explorer.js",
  "player/input.js",
  "player/export.js",
  "player.js",
];

async function inlineSource(name: string): Promise<string> {
  return (await asset(name)).toString("utf8");
}

export async function playerSource(): Promise<string> {
  const sources = await Promise.all(playerFiles.map(inlineSource));
  return sources.join("\n");
}

/** One self-contained page that makes no requests, so file names never leave the machine. */
export async function renderPage(film: Film, films: Film[] = [film]): Promise<string> {
  const [template, css, regular, bold, player] = await Promise.all([
    asset("page.html"),
    inlineSource("player.css"),
    asset("regular.woff2"),
    asset("bold.woff2"),
    playerSource(),
  ]);
  const values: Record<string, string> = {
    STYLE: css
      .replace("{{REGULAR}}", regular.toString("base64"))
      .replace("{{BOLD}}", bold.toString("base64")),
    PLAYER: player,
    // File names come from the repository: "<" is escaped so none of them can close the script tag.
    FILM: JSON.stringify(films.length > 1 ? { systems: films } : film)
      .replaceAll("<", "\\u003c")
      .replaceAll("\u2028", "\\u2028")
      .replaceAll("\u2029", "\\u2029"),
  };
  return template.toString().replace(/\{\{([A-Z]+)\}\}/g, (_, key: string) => values[key] ?? "");
}
