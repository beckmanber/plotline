/** Says what went wrong, and what to do about it, when a project cannot be opened. */
export function explain(error, path) {
  const message = error instanceof Error ? error.message : String(error);
  if (/spawn git|xcode-select|xcrun|Xcode license/.test(message))
    return "plotline needs git to read the history. Open the Terminal, run “xcode-select --install”, and try again.";
  if (error.code === "ENOENT") return `There is nothing at ${path} anymore.`;
  if (error.code === "ENOTDIR") return "That is a file. Choose the project’s folder.";
  if (error.code === "EPERM" || error.code === "EACCES")
    return "macOS blocked access to this folder. Allow plotline in System Settings, Privacy & Security, Files & Folders.";
  if (message.startsWith("No repositories found"))
    return "There is no git project in this folder. Choose a project, or the folder that holds your projects.";
  return message;
}
