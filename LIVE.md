# Live rooms (beta)

A room shows your project as it is right now. New commits appear within a few seconds, and teammates who choose to share show up next to the folder they are editing.

The room runs on one teammate's computer, which needs git and Node 22.18 or later. There is no account, no cloud and no time limit.

## Host a room

From VS Code:

1. Download `plotline-live.vsix` from the [latest release](https://github.com/beckmanber/plotline/releases/latest) and install it with **Extensions → … → Install from VSIX**.
2. Open the repository and run **Plotline: Host or Resume Room** from the Command Palette. The browser opens with the room.
3. Run **Plotline: Copy Invite** and send the link privately to your team.

From a terminal, which is better for a machine that is always on:

```sh
node dist/cli.js /path/to/repository --team --no-write
```

| Option           | What it does                                             |
| :--------------- | :------------------------------------------------------- |
| `--team`         | Serves the room on your private network                  |
| `--live`         | Serves it only on this computer                          |
| `--address <ip>` | Chooses the network address, when you have more than one |
| `--rotate`       | Replaces the saved links, so old ones stop working       |
| `--no-write`     | Does not write an HTML file                              |

The room follows the commits on that computer and never runs `git pull`. Close it and start it again from the same folder, and the links stay the same.

## Join a room

Open the invite in a browser to watch.

To show what you are editing, install the extension, open your own copy of the repository and run **Plotline: Join Room**. Paste the invite, choose a name, and pick **Share once** or **Reconnect automatically in this workspace**. Hosting a room does not share your edits; you join it like everyone else.

**Plotline: Stop Sharing and Forget** ends it and deletes the saved invite.

## What is shared

| Who sends                         | What                                                    |
| :-------------------------------- | :------------------------------------------------------ |
| The host, to anyone with the link | File and folder names, old names, dates and sizes       |
| Each person sharing               | The chosen name and the folder of the file being edited |

Code, file contents, keystrokes and the name of the file you are editing are never sent. A name disappears 15 to 20 seconds after the last edit.

## Before you share a link

- **Anyone with the link can read the project's file names and history.** With the full invite they can also show up as an editor, under any name. Leave out everything from the `#` to share a link that only watches.
- **Traffic is plain HTTP.** Use a network you trust, or an encrypted one such as a VPN, and never open the port to the internet.
- **Replacing the links** blocks the old ones, but cannot take back a page someone has already saved.
- The links are stored in `~/.plotline/rooms` on the host's computer.
