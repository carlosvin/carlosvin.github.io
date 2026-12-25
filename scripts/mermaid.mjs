#!/usr/bin/env node
/**
 * Build-time Mermaid pipeline.
 *
 *   node scripts/mermaid.mjs render
 *   node scripts/mermaid.mjs replace [--base-url URL]
 *
 * Markdown fences stay the source of truth. Each unique fence is rendered
 * twice with mermaid-cli (light + dark, transparent background) into hashed
 * SVGs under static/mermaid/. After `zola build`, HTML pages and RSS/Atom
 * bodies swap the highlighted code blocks for <figure class="mermaid-diagram">.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT_DIR = join(ROOT, "content");
const STATIC_MERMAID_DIR = join(ROOT, "static", "mermaid");
const PUBLIC_DIR = join(ROOT, "public");
const MANIFEST_PATH = join(STATIC_MERMAID_DIR, "manifest.json");
const LIGHT_THEME = "neutral";
const DARK_THEME = "dark";

async function renderAll() {
  const diagrams = collectDiagrams();
  rmSync(STATIC_MERMAID_DIR, { recursive: true, force: true });
  mkdirSync(STATIC_MERMAID_DIR, { recursive: true });

  if (diagrams.size === 0) {
    writeManifest({ diagrams: {} });
    console.log("mermaid: no fences in content/");
    return;
  }

  const puppeteerConfig = writePuppeteerConfig();
  const mmdc = resolveMmdc();
  const workDir = join(tmpdir(), `zola-mermaid-${process.pid}`);
  mkdirSync(workDir, { recursive: true });

  try {
    for (const diagram of diagrams.values()) {
      const input = join(workDir, `${diagram.hash}.mmd`);
      writeFileSync(input, `${diagram.source}\n`, "utf8");
      renderOne(mmdc, puppeteerConfig, input, diagram, "light", LIGHT_THEME);
      renderOne(mmdc, puppeteerConfig, input, diagram, "dark", DARK_THEME);
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
    rmSync(puppeteerConfig, { force: true });
  }

  const manifest = { diagrams: {} };
  for (const diagram of diagrams.values()) {
    manifest.diagrams[diagram.hash] = {
      alt: diagram.alt,
      light: `${diagram.hash}-light.svg`,
      dark: `${diagram.hash}-dark.svg`,
      sources: diagram.sources,
    };
  }
  writeManifest(manifest);
  console.log(`mermaid: rendered ${diagrams.size} diagram(s) to static/mermaid/`);
}

function renderOne(mmdc, puppeteerConfig, input, diagram, variant, theme) {
  const output = join(STATIC_MERMAID_DIR, `${diagram.hash}-${variant}.svg`);
  const result = spawnSync(
    mmdc,
    [
      "-i",
      input,
      "-o",
      output,
      "-t",
      theme,
      "-b",
      "transparent",
      "-p",
      puppeteerConfig,
    ],
    { cwd: ROOT, encoding: "utf8" },
  );
  if (result.status !== 0 || !existsSync(output)) {
    const detail = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
    const where = diagram.sources.join(", ");
    console.error(`mermaid: failed to render ${variant} SVG for ${where}`);
    if (detail) console.error(detail);
    process.exit(result.status || 1);
  }
}

function replaceAll(args) {
  const manifest = readManifest();
  const diagrams = manifest.diagrams || {};
  const baseUrl = resolveBaseUrl(args);
  const previewPrefix = previewPathPrefix(args, baseUrl);

  if (!existsSync(PUBLIC_DIR)) {
    console.error("mermaid: public/ is missing; run zola build first");
    process.exit(1);
  }

  let replacements = 0;
  for (const file of walkFiles(PUBLIC_DIR)) {
    if (file.endsWith(".html")) {
      replacements += replaceInFile(file, diagrams, htmlAssetUrl(previewPrefix), false);
    } else if (file.endsWith("rss.xml") || file.endsWith("atom.xml")) {
      replacements += replaceInFile(file, diagrams, feedAssetUrl(baseUrl), true);
    }
  }

  const leftover = findLeftoverMermaid();
  if (leftover.length > 0) {
    console.error("mermaid: highlighted Mermaid blocks remain after replacement:");
    for (const file of leftover) console.error(`  ${relative(ROOT, file)}`);
    process.exit(1);
  }

  console.log(`mermaid: replaced ${replacements} code block(s) in public/`);
}

function replaceInFile(file, diagrams, assetUrl, escaped) {
  const original = readFileSync(file, "utf8");
  const pattern = escaped ? ESCAPED_MERMAID_BLOCK : HTML_MERMAID_BLOCK;
  let count = 0;
  const updated = original.replace(pattern, (block) => {
    const html = escaped ? unescapeXml(block) : block;
    const source = sourceFromHighlightedBlock(html);
    const hash = hashSource(source);
    const diagram = diagrams[hash];
    if (!diagram) {
      console.error(
        `mermaid: no rendered SVG for a diagram in ${relative(ROOT, file)} (hash ${hash})`,
      );
      process.exit(1);
    }
    assertSvgExists(diagram.light);
    assertSvgExists(diagram.dark);
    count += 1;
    const figure = figureHtml(diagram, assetUrl);
    return escaped ? escapeXml(figure) : figure;
  });
  if (count > 0) writeFileSync(file, updated, "utf8");
  return count;
}

const HTML_MERMAID_BLOCK =
  /<pre\b[^>]*>\s*<code\b[^>]*\bdata-lang=(["'])mermaid\1[^>]*>[\s\S]*?<\/code>\s*<\/pre>/gi;
// Stay inside one escaped <pre>…</pre>. A bare [\s\S]*? can start at an earlier
// non-Mermaid block and swallow a later Mermaid fence in the same feed item.
const ESCAPED_MERMAID_BLOCK =
  /&lt;pre\b(?:(?!&lt;\/pre&gt;)[\s\S])*?&lt;code\b(?:(?!&lt;\/code&gt;)[\s\S])*?data-lang=(?:&quot;|")mermaid(?:&quot;|")(?:(?!&lt;\/code&gt;)[\s\S])*?&lt;\/code&gt;\s*&lt;\/pre&gt;/gi;

function figureHtml(diagram, assetUrl) {
  const alt = escapeHtml(diagram.alt || "Diagram");
  const light = escapeHtml(assetUrl(diagram.light));
  const dark = escapeHtml(assetUrl(diagram.dark));
  return (
    `<figure class="mermaid-diagram">` +
    `<img class="mermaid-diagram-light" src="${light}" alt="${alt}">` +
    `<img class="mermaid-diagram-dark" src="${dark}" alt="" aria-hidden="true">` +
    `</figure>`
  );
}

function htmlAssetUrl(previewPrefix) {
  return (filename) => `${previewPrefix}/mermaid/${filename}`;
}

function feedAssetUrl(baseUrl) {
  const base = baseUrl.replace(/\/$/, "");
  return (filename) => `${base}/mermaid/${filename}`;
}

function collectDiagrams() {
  const diagrams = new Map();
  for (const file of walkFiles(CONTENT_DIR)) {
    if (!file.endsWith(".md")) continue;
    const markdown = readFileSync(file, "utf8");
    const rel = relative(ROOT, file);
    for (const source of extractMermaidFences(markdown)) {
      const hash = hashSource(source);
      const existing = diagrams.get(hash);
      if (existing) {
        existing.sources.push(rel);
        continue;
      }
      diagrams.set(hash, {
        hash,
        source,
        alt: diagramAlt(source),
        sources: [rel],
      });
    }
  }
  return diagrams;
}

function extractMermaidFences(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const fences = [];
  let i = 0;
  while (i < lines.length) {
    const open = lines[i].match(/^( {0,3})(`{3,}|~{3,})(.*)$/);
    if (!open) {
      i += 1;
      continue;
    }
    const marker = open[2];
    const lang = open[3].trim().split(/\s+/)[0] || "";
    i += 1;
    const body = [];
    while (i < lines.length) {
      const close = lines[i].match(/^( {0,3})(`{3,}|~{3,})[ \t]*$/);
      if (
        close &&
        close[2][0] === marker[0] &&
        close[2].length >= marker.length
      ) {
        i += 1;
        break;
      }
      body.push(lines[i]);
      i += 1;
    }
    if (lang === "mermaid") {
      fences.push(normalizeSource(body.join("\n")));
    }
  }
  return fences;
}

function sourceFromHighlightedBlock(block) {
  const inner = block.match(/<code\b[^>]*>([\s\S]*?)<\/code>/i);
  if (!inner) {
    console.error("mermaid: could not read source from a highlighted block");
    process.exit(1);
  }
  const text = decodeHtml(inner[1].replace(/<[^>]+>/g, ""));
  return normalizeSource(text);
}

function diagramAlt(source) {
  const title = source.match(/^\s*accTitle\s*:\s*(.+)$/m);
  if (title) return title[1].trim();
  const descr = source.match(/^\s*accDescr\s*:\s*(.+)$/m);
  if (descr) return descr[1].trim();
  return "Diagram";
}

function hashSource(source) {
  return createHash("sha256").update(source, "utf8").digest("hex").slice(0, 16);
}

function normalizeSource(source) {
  return source.replace(/\r\n/g, "\n").replace(/^\n+/, "").replace(/\n+$/, "");
}

function resolveMmdc() {
  const local = join(ROOT, "node_modules", ".bin", "mmdc");
  if (existsSync(local)) return local;
  console.error("mermaid: mmdc not found; run npm ci");
  process.exit(1);
}

function writePuppeteerConfig() {
  const config = {
    args: ["--disable-gpu"],
  };
  const executablePath = findChrome();
  if (executablePath) config.executablePath = executablePath;
  if (needsNoSandbox()) {
    config.args.push("--no-sandbox", "--disable-setuid-sandbox");
  }
  const path = join(tmpdir(), `mermaid-puppeteer-${process.pid}.json`);
  writeFileSync(path, JSON.stringify(config), "utf8");
  return path;
}

function findChrome() {
  const fromEnv =
    process.env.PUPPETEER_EXECUTABLE_PATH ||
    process.env.CHROME_PATH ||
    process.env.CHROME_BIN;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  const named = [
    "/usr/bin/google-chrome",
    "/usr/local/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/local/bin/chrome",
    "/usr/local/bin/chromium",
  ];
  for (const candidate of named) {
    if (existsSync(candidate)) return candidate;
  }

  const caches = [
    join(process.env.HOME || "", ".cache", "puppeteer"),
    join(process.env.HOME || "", ".cache", "ms-playwright"),
  ];
  for (const cache of caches) {
    const found = findChromeInCache(cache);
    if (found) return found;
  }
  return null;
}

function findChromeInCache(dir) {
  if (!dir || !existsSync(dir)) return null;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(path);
      } else if (entry.name === "chrome" || entry.name === "chromium") {
        return path;
      }
    }
  }
  return null;
}

function needsNoSandbox() {
  if (process.env.CI) return true;
  if (typeof process.getuid === "function" && process.getuid() === 0) return true;
  return false;
}

function resolveBaseUrl(args) {
  const flagIndex = args.indexOf("--base-url");
  if (flagIndex >= 0 && args[flagIndex + 1]) {
    return args[flagIndex + 1].replace(/\/$/, "");
  }
  const config = readFileSync(join(ROOT, "config.toml"), "utf8");
  const match = config.match(/^\s*base_url\s*=\s*"([^"]+)"/m);
  if (!match) {
    console.error("mermaid: could not read base_url from config.toml");
    process.exit(1);
  }
  return match[1].replace(/\/$/, "");
}

function previewPathPrefix(args, baseUrl) {
  const flagIndex = args.indexOf("--base-url");
  if (flagIndex < 0) return "";
  try {
    const path = new URL(baseUrl).pathname.replace(/\/$/, "");
    return path === "/" ? "" : path;
  } catch {
    return "";
  }
}

function readManifest() {
  if (!existsSync(MANIFEST_PATH)) {
    return { diagrams: {} };
  }
  return JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
}

function writeManifest(manifest) {
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

function assertSvgExists(filename) {
  const published = join(PUBLIC_DIR, "mermaid", filename);
  const source = join(STATIC_MERMAID_DIR, filename);
  if (!existsSync(published) && !existsSync(source)) {
    console.error(`mermaid: missing SVG ${filename}`);
    process.exit(1);
  }
}

function findLeftoverMermaid() {
  const leftover = [];
  for (const file of walkFiles(PUBLIC_DIR)) {
    if (!file.endsWith(".html") && !file.endsWith("rss.xml") && !file.endsWith("atom.xml")) {
      continue;
    }
    const text = readFileSync(file, "utf8");
    if (text.includes('data-lang="mermaid"') || text.includes("data-lang=&quot;mermaid&quot;")) {
      leftover.push(file);
    }
  }
  return leftover;
}

function walkFiles(dir) {
  const files = [];
  if (!existsSync(dir)) return files;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.isFile() || statSync(path).isFile()) files.push(path);
    }
  }
  return files;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function decodeHtml(value) {
  return String(value)
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function unescapeXml(value) {
  return decodeHtml(value);
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const command = process.argv[2];
const cliArgs = process.argv.slice(3);

if (command === "render") {
  await renderAll();
} else if (command === "replace") {
  replaceAll(cliArgs);
} else {
  console.error("Usage: node scripts/mermaid.mjs <render|replace> [--base-url URL]");
  process.exit(1);
}
