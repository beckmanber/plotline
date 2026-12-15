"""Build the local VS Code extension from the compiled CLI and offline player."""

import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]

CONTENT_TYPES = """<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="json" ContentType="application/json"/>
<Default Extension="js" ContentType="application/javascript"/>
<Default Extension="woff2" ContentType="font/woff2"/>
<Default Extension="css" ContentType="text/css"/>
<Default Extension="html" ContentType="text/html"/>
<Default Extension="md" ContentType="text/markdown"/>
<Default Extension="txt" ContentType="text/plain"/>
<Default Extension="vsixmanifest" ContentType="text/xml"/>
</Types>"""

MANIFEST = """<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata>
<Identity Language="en-US" Id="plotline-live" Version="{version}" Publisher="plotline-local"/>
<DisplayName>Plotline Live</DisplayName>
<Description xml:space="preserve">Share folder activity with a private Plotline session.</Description>
<Tags>plotline</Tags><Categories>Other</Categories>
<Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="{engine}"/><Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace"/></Properties>
<License>extension/LICENSE.txt</License>
</Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
<Dependencies/>
<Assets>
<Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
<Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
</Assets></PackageManifest>"""


def package():
    metadata = json.loads((ROOT / "editor/package.json").read_text(encoding="utf-8"))
    manifest = MANIFEST.format(
        version=metadata["version"], engine=metadata["engines"]["vscode"]
    )
    if not (ROOT / "dist/cli.js").is_file():
        raise SystemExit("Run npm run build before packaging the extension.")

    with ZipFile(ROOT / "plotline-live.vsix", "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", CONTENT_TYPES)
        archive.writestr("extension.vsixmanifest", manifest)
        for name in ("package.json", "extension.js"):
            archive.write(ROOT / "editor" / name, f"extension/{name}")
        archive.write(ROOT / "LIVE.md", "extension/README.md")
        archive.write(ROOT / "LICENSE", "extension/LICENSE.txt")
        archive.writestr("extension/dist/package.json", '{"type":"module"}')
        for folder, pattern in (("dist", "*.js"), ("assets", "**/*")):
            for path in sorted((ROOT / folder).glob(pattern)):
                if path.is_file():
                    archive.write(path, "extension/" + path.relative_to(ROOT).as_posix())


if __name__ == "__main__":
    package()
