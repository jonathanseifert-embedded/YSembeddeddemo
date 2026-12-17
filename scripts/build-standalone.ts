/**
 * Builds dist/yardstik-integration-builder.html: the integration builder as one self-contained
 * file (JS, CSS, logo and the PDF engine inlined). Open it from disk, email it, or host it anywhere.
 *   npm run standalone
 */
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "dist", "yardstik-integration-builder.html");

const result = await build({
  entryPoints: [path.join(ROOT, "standalone", "entry.tsx")],
  bundle: true,
  write: false,
  minify: true,
  format: "iife",
  platform: "browser",
  target: "es2020",
  jsx: "automatic",
  loader: { ".png": "dataurl", ".svg": "dataurl" },
  define: {
    "process.env.NODE_ENV": '"production"',
    global: "globalThis",
    // pdfkit keys its built-in sRGB profile by a URL derived from import.meta.url, which an
    // inlined IIFE bundle doesn't have. Any fixed value works: the same key registers and reads it.
    "import.meta.url": '"https://yardstik-integration-builder.local/pdfkit.js"',
  },
  tsconfig: path.join(ROOT, "tsconfig.json"),
  logLevel: "warning",
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

const css = fs.readFileSync(path.join(ROOT, "app", "globals.css"), "utf8");
const fontVars = `:root { --font-heading: "Oswald"; --font-body: "Roboto"; --font-code: "Source Code Pro"; }
.nav span.on { color: #fff; font-family: var(--font-heading), Oswald, sans-serif; font-weight: 500; font-size: 15px; letter-spacing: 0.02em; padding: 6px 10px; }`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Yardstik Integration Builder</title>
<meta name="description" content="Plan a Yardstik integration (Connect, Embed or Build) and download the process and API calls as a PDF.">
<link rel="icon" href="https://app.yardstik.com/favicon.ico">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;600&family=Roboto:wght@400;500;700&family=Source+Code+Pro&display=swap">
<style>
${fontVars}
${css}
</style>
</head>
<body>
<div id="root"></div>
<noscript>This page needs JavaScript enabled.</noscript>
<script>
${js}
</script>
</body>
</html>
`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html);
console.log(`Wrote ${path.relative(ROOT, OUT)} (${(html.length / 1024 / 1024).toFixed(2)} MB)`);
