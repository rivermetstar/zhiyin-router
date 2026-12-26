// Embed only the project's fixed, fictional fixture. This build has no code
// path that reads an archive, credentials or a user-supplied source file.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const data = JSON.parse(read("examples/demo.json"));
const safe = JSON.stringify(data).replaceAll("<", "\\u003c");
const engine = read("src/topics.js").replaceAll("export ", "");
const client = read("web/app.js");
const code = [
  engine,
  "let token='demo'; const demoData=" + safe + ";",
  read("scripts/offline.js"),
  client,
].join("\n");
const html = read("web/index.html")
  .replace(
    "<head>",
    `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`,
  )
  .replace(
    /<link rel="stylesheet"[^>]+>\s*<script defer src="\/api.js"><\/script>\s*<script defer src="\/app.js"><\/script>/,
    () => "<style>" + read("web/style.css") + "</style>",
  )
  .replace("</body>", () => "<script>" + code + "</script></body>");
if (
  html.includes('src="/') ||
  !html.includes("<style>") ||
  html.includes("fetch(")
)
  throw Error("Standalone page must be self-contained");
mkdirSync("dist", { recursive: true });
writeFileSync("dist/zhiyin-demo.html", html);
