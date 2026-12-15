import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir, networkInterfaces } from "node:os";
import { join } from "node:path";

export type Room = { port: number; viewer: string; invite: string };
export function freshRoom(): Room {
  const token = () => randomBytes(24).toString("hex");
  return { port: 0, viewer: "/" + token() + "/", invite: token() };
}
export async function roomFor(key: string, rotate = false, dir = join(homedir(), ".plotline", "rooms")) {
  const file = join(dir, createHash("sha256").update(key).digest("hex") + ".json");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  let room = freshRoom();
  try {
    const previous = JSON.parse(await readFile(file, "utf8"));
    if (
      !Number.isInteger(previous.port) ||
      previous.port < 1 ||
      previous.port > 65535 ||
      !/^\/[a-f0-9]{48}\/$/.test(previous.viewer) ||
      !/^[a-f0-9]{48}$/.test(previous.invite)
    )
      throw Error("Invalid saved room");
    room = rotate ? { ...room, port: previous.port } : previous;
  } catch (e) {
    if (!(e instanceof Error && "code" in e && e.code === "ENOENT")) throw e;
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
export function hostAddress(requested?: string) {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a?.family === "IPv4" && !a.internal)
    .map((a) => a!.address)
    .filter((ip) =>
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip),
    );
  const host = requested ?? addresses.find((a) => a.startsWith("100.")) ?? addresses[0];
  if (!host || !addresses.includes(host))
    throw Error("Join a private network or use --live for a local session.");
  return host;
}
