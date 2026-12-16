// Packs the app from the repository root, so it ships the same build and assets as the command line.
import { readFileSync } from "node:fs";

const { version } = JSON.parse(
  readFileSync(new URL("node_modules/electron/package.json", import.meta.url), "utf8"),
);
const folderAccess = "plotline reads the git history of the projects you choose.";

export default {
  appId: "io.github.beckmanber.plotline",
  productName: "plotline",
  copyright: "Copyright © 2026 Bernardo Beckman",
  electronVersion: version,
  extraMetadata: { name: "plotline", main: "desktop/main.js" },
  directories: { output: "desktop/out", buildResources: "desktop" },
  files: ["dist/*.js", "assets", "desktop/*.{js,cjs,html,css}", "!desktop/builder.config.js", "LICENSE"],
  electronLanguages: ["en"],
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    onlyLoadAppFromAsar: true,
    enableEmbeddedAsarIntegrityValidation: true,
  },
  mac: {
    target: { target: "dmg", arch: "universal" },
    icon: "desktop/icon.png",
    category: "public.app-category.developer-tools",
    // Signed only for this computer ("-"). Apple silicon refuses to run an app with no signature at all.
    identity: "-",
    hardenedRuntime: false,
    gatekeeperAssess: false,
    extendInfo: {
      NSDesktopFolderUsageDescription: folderAccess,
      NSDocumentsFolderUsageDescription: folderAccess,
      NSDownloadsFolderUsageDescription: folderAccess,
      NSRemovableVolumesUsageDescription: folderAccess,
      NSNetworkVolumesUsageDescription: folderAccess,
      // Lets people drop a folder on the Dock icon.
      CFBundleDocumentTypes: [
        { CFBundleTypeName: "Folder", CFBundleTypeRole: "Viewer", LSItemContentTypes: ["public.folder"] },
      ],
    },
  },
  dmg: {
    title: "plotline",
    artifactName: "plotline-mac.dmg",
    icon: "desktop/volume.icns",
    // The names sit on the planet: the Finder writes them in black or white, and both can be read there.
    background: "desktop/background.png",
    window: { width: 660, height: 420 },
    iconSize: 128,
    iconTextSize: 13,
    contents: [
      { x: 180, y: 200 },
      { x: 480, y: 200, type: "link", path: "/Applications" },
    ],
  },
};
