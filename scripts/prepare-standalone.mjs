import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const standaloneDir = path.join(rootDir, ".next", "standalone");

if (!fs.existsSync(standaloneDir)) {
  process.exit(0);
}

const copies = [
  [path.join(rootDir, "public"), path.join(standaloneDir, "public")],
  [
    path.join(rootDir, ".next", "static"),
    path.join(standaloneDir, ".next", "static"),
  ],
];

for (const [src, dest] of copies) {
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

console.log("Standalone static assets synchronized to .next/standalone");
