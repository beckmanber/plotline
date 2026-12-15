/** Where a room lives: its address on the private network and the links saved between runs. */
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir, networkInterfaces } from "node:os";
import { join } from "node:path";

export type Room = { port: number; viewer: string; invite: string };

const PRIVATE_IPV4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

export function freshRoom(): Room {
  const token = () => randomBytes(24).toString("hex");
  return { port: 0, viewer: `/${token()}/`, invite: token() };
}

function parseRoom(text: string): Room | undefined {
  try {
    const room = JSON.parse(text);
    const valid =
      Number.isInteger(room.port) &&
      room.port >= 1 &&
      room.port <= 65535 &&
      /^\/[a-f0-9]{48}\/$/.test(room.viewer) &&
      /^[a-f0-9]{48}$/.test(room.invite);
    return valid ? room : undefined;
  } catch {
    return undefined;
  }
}

/** The saved room for this key, or a new one. Rotating keeps the port and replaces both links. */
export async function roomFor(key: string, rotate = false, dir = join(homedir(), ".plotline", "rooms")) {
  const file = join(dir, createHash("sha256").update(key).digest("hex") + ".json");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const saved = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  let room = freshRoom();
  if (saved !== undefined) {
    const previous = parseRoom(saved);
    if (!previous) throw new Error(`The saved room in ${file} is damaged. Delete that file and try again.`);
    room = rotate ? { ...room, port: previous.port } : previous;
  }
  return {
    room,
    async save(port: number) {
      const tmp = file + "." + randomBytes(8).toString("hex");
      await writeFile(tmp, JSON.stringify({ ...room, port }), { flag: "wx", mode: 0o600 });
      await rename(tmp, file);
    },
  };
}

/** The address to listen on. VPN addresses (100.64.0.0/10) come first. */
export function hostAddress(requested?: string): string {
  const addresses = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal && PRIVATE_IPV4.test(a.address))
    .map((a) => a.address);
  const host = requested ?? addresses.find((a) => a.startsWith("100.")) ?? addresses[0];
  if (!host || !addresses.includes(host))
    throw new Error("Join a private network or use --live for a local session.");
  return host;
}
