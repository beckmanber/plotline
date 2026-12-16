# plotline

Watch a git project grow into a planetary system. Every folder is a planet, every file is a moon, and years of commits play as a film of about thirty seconds.

**[Open the live demo](https://beckmanber.github.io/plotline/)** and fly through sixteen years of Flask.

[![Flask growing from 15 files into a planetary system](docs/images/film.gif)](https://beckmanber.github.io/plotline/)

## Film your own project

### With the Mac app

**[Download plotline for Mac](https://github.com/beckmanber/plotline/releases/latest/download/plotline-mac.dmg)** (macOS 13 or later, Apple silicon and Intel, about 210 MB), drag it to Applications, and drop a project folder on its window. It needs git, which comes with Apple's developer tools: if you do not have it, run `xcode-select --install` in the Terminal.

The app is not signed with an Apple developer account, so macOS blocks it the first time:

1. Open plotline and close the warning.
2. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**.

Turn on **Live** in the corner of the window to see new commits arrive as you make them.

### From the terminal

On any system, with git and Node 22.18 or later:

```sh
git clone https://github.com/beckmanber/plotline.git
cd plotline
npm install
npm run build
node dist/cli.js ~/code/my-project
```

This writes `plotline.html`, a single file that works offline. Open it, send it to someone, or use its menu to save a 1920 × 1080 video or a 3840 × 2160 image.

| Option                  | What it does                                                          |
| :---------------------- | :-------------------------------------------------------------------- |
| `--out <file>`          | Page to write (default `plotline.html`)                               |
| `--title <text>`        | Name shown on the film (default: the folder name)                     |
| `--branch <name>`       | Branch to follow (default: the current one)                           |
| `--exclude <glob>`      | Leaves files out, such as `"docs/api/**"`; repeat it for more         |
| `--github <owner/repo>` | Adds recent pull requests and workflow runs, read with the GitHub CLI |

Lock files, minified code, SVGs, `node_modules`, `vendor` and `dist` are always left out, because they would dwarf everything else.

## Look around

The film stops at the moments that changed the project: a release, a folder that appeared, a big move. When it ends, the system keeps orbiting.

**Land on a planet** to see what is inside the folder.

![The docs planet up close, with its subfolders marked on the surface](docs/images/planet.png)

**Open a file** to see when it arrived, how often it changed and every name it has had.

![History of src/flask/app.py, which started as flask.py in 2010](docs/images/file-history.png)

**Point it at a folder of projects** and each one becomes a galaxy you can enter.

![Express and Flask as two galaxies](docs/images/galaxy.png)

| You see    | It means                                                                            |
| :--------- | :---------------------------------------------------------------------------------- |
| Planet     | A folder. More lines, bigger planet. A dark one with a dashed edge is empty by then |
| Moon       | A file. Amber means it has just changed                                             |
| Gold ring  | A file from the first commit that is still there                                    |
| Rocket     | Files renamed from one folder to another                                            |
| Black hole | A large file that changes a lot. Worth a look, not a verdict                        |

<details>
<summary>Keyboard and gestures</summary>

| Key                   | Action                                             |
| :-------------------- | :------------------------------------------------- |
| Space                 | Play or pause                                      |
| ← →                   | Move one second. With Shift, jump between chapters |
| Home, End             | First or last commit                               |
| Drag, or I J K L      | Rotate                                             |
| Scroll, pinch, or + − | Zoom                                               |
| A                     | Keep orbiting at the latest commit                 |
| R                     | Reset the view                                     |
| Esc                   | Leave the planet                                   |

It also works on a phone, and it starts paused if your system asks for reduced motion.

</details>

## Watch your team work (beta)

A room shows the same system live: new commits appear on their own, and teammates who choose to share show up next to the folder they are editing. It runs on one of your machines, inside your private network, with no account or server of mine. There is a small VS Code extension to host and join.

![Two people editing the tests and docs folders of Flask](docs/images/live-room.png)

Rooms use plain HTTP and anyone with the link can see file names, so read [the guide](LIVE.md) first.

## Private projects

Everything runs on your machine and the page makes no network requests. It contains file names, sizes and dates, including deleted files and old names, but no code, authors or commit messages. If your file names are sensitive, so is the page. Folders you leave out with `--exclude` do not appear, even for files that were later moved out of them.

## Good to know

- It follows the main line of the branch. Work done in a side branch shows up on the day it was merged.
- git guesses renames by similarity. A file that was moved and rewritten in the same commit may count as one deleted and one new.
- Releases come from tags such as `v2.0` or `2.0.0`.
- Sizes are in lines, so images and other binary files are tiny.
- A file that turns from binary into text counts its lines from zero.
- Video export depends on the browser. It is tested in Chrome, WebKit and the app on macOS.

## Contributing

```sh
npm test
npm run typecheck
npm run format
```

The Mac app is in `desktop/`. Run `npm install` there, then `npm start`, `npm test` or `npm run package`.

The tests build small repositories with the real git. The browser code is in `assets/player/`, loaded in the order listed in `src/page.ts`.

## License

[MIT](LICENSE). The page embeds [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/), under the [SIL Open Font License](assets/OFL.txt). The demo shows file names and dates from Flask's public history; this project is not affiliated with Pallets.

<!--
# ██████╗ ███████╗ ██████╗██╗  ██╗███╗   ███╗ █████╗ ███╗   ██╗
# ██╔══██╗██╔════╝██╔════╝██║ ██╔╝████╗ ████║██╔══██╗████╗  ██║
# ██████╔╝█████╗  ██║     █████╔╝ ██╔████╔██║███████║██╔██╗ ██║
# ██╔══██╗██╔══╝  ██║     ██╔═██╗ ██║╚██╔╝██║██╔══██║██║╚██╗██║
# ██████╔╝███████╗╚██████╗██║  ██╗██║ ╚═╝ ██║██║  ██║██║ ╚████║
# ╚═════╝ ╚══════╝ ╚═════╝╚═╝  ╚═╝╚═╝     ╚═╝╚═╝  ╚═╝╚═╝  ╚═══╝
-->
