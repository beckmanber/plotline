# Plotline Live (beta)

A room runs on one team member’s machine. It has no subscription, cloud account, database or built-in expiry. The host needs Git and Node.js 22.18 or newer. The extension runs in desktop VS Code in a trusted local workspace.

## Start or resume a team room

1. Download `plotline-live.vsix` from the [latest release](https://github.com/beckmanber/plotline/releases/latest) and install it via **Extensions → Install from VSIX**. To build it from source run `npm install`, `npm run build` and `python3 editor/package.py` at the project root.
2. Open one repository at its root. In the Command Palette choose **Plotline: Host or Resume Room**. Confirm the private network prompt. A browser opens with the live view.
3. Choose **Plotline: Copy Invite** and privately send the link to teammates. The host can choose **Join as editor** to show their own activity. Hosting alone does not share edits.
4. To stop, click the hosting indicator or choose **Plotline: Stop Hosting**. Start again from the same folder to reuse the saved port and tokens. **Plotline: Replace Links and Host** replaces both tokens after stopping. Rotation blocks future access with the old links. It cannot erase pages previously downloaded by participants.

## Join

Open the invite in a browser to watch. To show edits, install the extension, open your own checkout of the same repository and choose **Plotline: Join Room**. Paste the complete link, enter a display name, then choose **Share once** or **Reconnect automatically in this workspace**. Only the second choice stores the invite and name in VS Code SecretStorage. Click the sharing indicator or use **Plotline: Stop Sharing and Forget** to opt out.

On an active document change, the extension sends a random participant ID, alias and mapped folder. No code, file contents, full document paths or keystrokes are sent by the editor. Formatters may count as edits. The host shares its committed file names, historical paths, dates and sizes with viewers. Everyone can see aliases and recent folder activity. Aliases are self-reported. Indicators expire after 15–20 seconds of inactivity. Folders absent from the current map use the other group when available. While editing, the extension periodically refreshes the folder list.

## Keeping a room available

Keep the host computer awake, connected and running VS Code. To keep a room running independently of VS Code use a terminal on an always-on team machine instead.

```sh
node dist/cli.js /path/to/repository --team --no-write
```

The host checks its local Git revision every five seconds. New commits refresh the browser view. The host never pulls remote code. Reopen the same project at the same path to resume. Credentials are saved under `~/.plotline/rooms` on that computer. Keep that directory private. If the address changes, copy the updated invite and rejoin. If the port is occupied, stop the previous host first.

## Network and access

Use a trusted private LAN or an existing encrypted private network connecting teammates. There is no public discovery, NAT traversal or external relay. The team server binds to one private IPv4 address, preferring the 100.64.0.0/10 range. To select a specific interface pass `--address 192.168.1.20` with your own local address. Use `--live` instead of `--team` to serve only on loopback.

Traffic is HTTP. Anyone with the invitation can view project metadata and submit activity. Anyone with the view-only link can read the history. Keep links out of logs, issues and public channels. Do not expose the port to the public internet. Use an encrypted private network for sensitive projects. The view-only URL is the invitation without the hash and everything after it.
