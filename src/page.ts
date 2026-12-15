/** Builds the page: one HTML file with the film, the player, the styles and the fonts inside. */
import { readFile } from "node:fs/promises";
import type { ProjectFilm } from "./projects.ts";

const asset = (name: string) => readFile(new URL(`../assets/${name}`, import.meta.url));
const text = (name: string) => readFile(new URL(`../assets/${name}`, import.meta.url), "utf8");

// These files share one script scope, so the order matters. player.js starts the film and comes last.
const PLAYER = [
  "player/timeline.js",
  "player/palette.js",
  "player/camera.js",
  "player/drawing.js",
  "player/captions.js",
  "player/surfaces.js",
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

export async function playerSource(): Promise<string> {
  return (await Promise.all(PLAYER.map(text))).join("\n");
}

/** One self-contained page that makes no requests, so file names never leave the machine. */
export async function renderPage(...films: ProjectFilm[]): Promise<string> {
  const [template, styles, regular, bold, player] = await Promise.all([
    text("page.html"),
    text("player.css"),
    asset("regular.woff2"),
    asset("bold.woff2"),
    playerSource(),
  ]);
  const values: Record<string, string> = {
    STYLE: styles
      .replace("{{REGULAR}}", regular.toString("base64"))
      .replace("{{BOLD}}", bold.toString("base64")),
    PLAYER: player,
    // File names come from the repository: "<" is escaped so none of them can close the script tag.
    FILM: JSON.stringify(films.length > 1 ? { systems: films } : films[0])
      .replaceAll("<", "\\u003c")
      .replaceAll(" ", "\\u2028")
      .replaceAll(" ", "\\u2029"),
  };
  return template.replace(/\{\{([A-Z]+)\}\}/g, (_, key: string) => values[key] ?? "");
}
