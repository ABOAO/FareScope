"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const files = [
  "manifest.json", "bridge.js", "worker.js",
  "assets/fares.js", "assets/airports.js", "assets/sites.js", "assets/visible-fares.js", "assets/agency-fares.js"
];

// Only these local files go into the unpacked extension. Fixed timestamps
// and file modes make a rebuild independent of the user's directory metadata.
function build() {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "farescope-extension-"));
  try {
    fs.mkdirSync(path.join(stage, "assets"));
    for (const file of files) {
      const dest = path.join(stage, file);
      fs.copyFileSync(path.join(root, file.startsWith("assets/") ? file : "extension/" + file), dest);
      fs.chmodSync(dest, 0o644);
      fs.utimesSync(dest, 946684800, 946684800);
    }
    return execFileSync("zip", ["-q", "-X", "-", ...files], {
      cwd: stage, env: { ...process.env, TZ: "UTC", ZIPOPT: "" }
    });
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

if (require.main === module) {
  const archive = build();
  const output = path.join(root, "assets/farescope-extension.zip");
  fs.writeFileSync(output, archive);
  console.log("已建立 assets/farescope-extension.zip (" + archive.length + " bytes)");
}
module.exports = { build, files };
