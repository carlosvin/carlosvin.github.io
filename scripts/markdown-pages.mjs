#!/usr/bin/env node
/**
 * Write a Markdown copy of each public HTML page into public/.
 *
 *   node scripts/markdown-pages.mjs [--base-url URL]
 *
 * Home:     /index.md
 * About:    /about/index.md
 * Posts:    /<slug>/index.md
 * Tags:     /tags/index.md and /tags/<tag>/index.md
 *
 * Source Markdown in content/ stays the input. Front matter becomes a short
 * header, and Zola @/ plus relative asset links become absolute site URLs.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT_DIR = join(ROOT, "content");
const PUBLIC_DIR = join(ROOT, "public");
const SKIP_FILES = new Set(["llms.md", "llms-full.md"]);

function resolveBaseUrl(args) {
  const flagIndex = args.indexOf("--base-url");
  if (flagIndex >= 0 && args[flagIndex + 1]) {
    return args[flagIndex + 1].replace(/\/$/, "");
  }
  const config = readFileSync(join(ROOT, "config.toml"), "utf8");
  const match = config.match(/^\s*base_url\s*=\s*"([^"]+)"/m);
  if (!match) {
    console.error("markdown-pages: could not read base_url from config.toml");
    process.exit(1);
  }
  return match[1].replace(/\/$/, "");
}

function readConfig() {
  const text = readFileSync(join(ROOT, "config.toml"), "utf8");
  const title = text.match(/^\s*title\s*=\s*"([^"]+)"/m)?.[1];
  const description = text.match(/^\s*description\s*=\s*"([^"]+)"/m)?.[1];
  const author = text.match(/^\s*author\s*=\s*"([^"]+)"/m)?.[1];
  if (!title || !description || !author) {
    console.error("markdown-pages: could not read title, description, or author from config.toml");
    process.exit(1);
  }
  return { title, description, author };
}

function walkMarkdown(dir) {
  const files = [];
  if (!existsSync(dir)) return files;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.isFile() && entry.name.endsWith(".md")) files.push(path);
    }
  }
  return files;
}

function unquote(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseStringList(value) {
  const trimmed = value.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return [];
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return [];
  const items = [];
  const re = /"([^"]*)"|'([^']*)'|([^,\s][^,]*)/g;
  let match;
  while ((match = re.exec(inner))) {
    items.push((match[1] ?? match[2] ?? match[3]).trim());
  }
  return items;
}

function parseFrontMatter(text) {
  if (text.startsWith("+++")) {
    const end = text.indexOf("\n+++", 3);
    if (end < 0) return { data: {}, body: text };
    return { data: {}, body: text.slice(end + 4).replace(/^\n/, "") };
  }
  if (!text.startsWith("---")) return { data: {}, body: text };
  const end = text.indexOf("\n---", 3);
  if (end < 0) return { data: {}, body: text };
  const raw = text.slice(4, end);
  const body = text.slice(end + 4).replace(/^\n/, "");
  const data = { extra: {}, taxonomies: { tags: [] } };
  let section = null;

  for (const line of raw.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const indent = line.match(/^ */)?.[0].length ?? 0;
    const trimmed = line.trim();
    const sep = trimmed.indexOf(":");
    if (sep < 0) continue;
    const key = trimmed.slice(0, sep).trim();
    const value = trimmed.slice(sep + 1).trim();

    if (indent === 0) {
      section = value === "" ? key : null;
      if (key === "extra" || key === "taxonomies") continue;
      if (value.startsWith("[")) data[key] = parseStringList(value);
      else if (value === "true" || value === "false") data[key] = value === "true";
      else data[key] = unquote(value);
      continue;
    }

    if (section === "extra") {
      if (value === "true" || value === "false") data.extra[key] = value === "true";
      else if (value.startsWith("[")) data.extra[key] = parseStringList(value);
      else data.extra[key] = unquote(value);
    } else if (section === "taxonomies" && key === "tags") {
      data.taxonomies.tags = parseStringList(value);
    }
  }

  return { data, body };
}

function slugifyTag(name) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function pageSlug(relPath, data) {
  if (data.slug) return data.slug;
  if (relPath === "about.md") return "about";
  if (relPath.endsWith("/index.md")) return relPath.slice(0, -"/index.md".length);
  return relPath.replace(/\.md$/, "");
}

function pageDir(relPath) {
  if (relPath.endsWith("/index.md")) return relPath.slice(0, -"/index.md".length);
  return "";
}

function htmlUrl(baseUrl, slug) {
  if (!slug) return `${baseUrl}/`;
  return `${baseUrl}/${slug}/`;
}

function markdownUrl(baseUrl, slug) {
  if (!slug) return `${baseUrl}/index.md`;
  return `${baseUrl}/${slug}/index.md`;
}

function tagMarkdownUrl(baseUrl, tagSlug) {
  return `${baseUrl}/tags/${tagSlug}/index.md`;
}

function splitUrl(url) {
  const hashIndex = url.indexOf("#");
  if (hashIndex < 0) return { path: url, hash: "" };
  return { path: url.slice(0, hashIndex), hash: url.slice(hashIndex) };
}

function isExternal(url) {
  return /^(https?:|mailto:|tel:|data:)/i.test(url) || url.startsWith("//");
}

function resolveContentLink(contentPath, pagesByContentPath, baseUrl) {
  const { path, hash } = splitUrl(contentPath);
  const normalized = path.replace(/^\.\//, "");
  const page = pagesByContentPath.get(normalized);
  if (!page) {
    console.error(`markdown-pages: unresolved content link @/${contentPath}`);
    process.exit(1);
  }
  return `${htmlUrl(baseUrl, page.slug)}${hash}`;
}

function resolveRelativeAsset(url, relPath, slug, baseUrl) {
  const { path, hash } = splitUrl(url);
  if (!path || path.startsWith("#") || isExternal(path) || path.startsWith("/")) {
    if (path.startsWith("/") && !path.startsWith("//")) {
      return `${baseUrl}${path}${hash}`;
    }
    return url;
  }
  const dir = pageDir(relPath);
  const resolved = dir ? `${dir}/${path.replace(/^\.\//, "")}` : path.replace(/^\.\//, "");
  const publicPath = slug ? `/${slug}/${path.replace(/^\.\//, "")}` : `/${resolved}`;
  return `${baseUrl}${publicPath}${hash}`;
}

function rewriteLinks(markdown, relPath, slug, pagesByContentPath, baseUrl) {
  const lines = markdown.split("\n");
  let inFence = false;
  const rewritten = lines.map((line) => {
    if (/^```/.test(line.trim())) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line;
    return line.replace(/(!?\[[^\]]*]\()([^)\s]+)((?:\s+"[^"]*")?\))/g, (full, start, url, end) => {
      if (url.startsWith("@/")) {
        return `${start}${resolveContentLink(url.slice(2), pagesByContentPath, baseUrl)}${end}`;
      }
      return `${start}${resolveRelativeAsset(url, relPath, slug, baseUrl)}${end}`;
    });
  });
  return rewritten.join("\n");
}

function yamlDate(value) {
  if (!value) return "";
  return String(value).slice(0, 10);
}

function pageHeader(page, baseUrl) {
  const lines = [`# ${page.title}`, ""];
  if (page.date) lines.push(`- Published: ${page.date}`);
  if (page.updated && page.updated !== page.date) lines.push(`- Updated: ${page.updated}`);
  if (page.description) lines.push(`- Description: ${page.description}`);
  if (page.tags.length > 0) lines.push(`- Tags: ${page.tags.join(", ")}`);
  lines.push(`- HTML: ${htmlUrl(baseUrl, page.slug)}`);
  lines.push("");
  return lines.join("\n");
}

function writePublic(relOutput, contents) {
  const dest = join(PUBLIC_DIR, relOutput);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, contents.endsWith("\n") ? contents : `${contents}\n`, "utf8");
}

function collectPages() {
  const pages = [];
  const pagesByContentPath = new Map();

  for (const file of walkMarkdown(CONTENT_DIR)) {
    const relPath = relative(CONTENT_DIR, file).replaceAll("\\", "/");
    if (relPath === "_index.md" || SKIP_FILES.has(relPath)) continue;
    const parsed = parseFrontMatter(readFileSync(file, "utf8"));
    if (parsed.data.path === "llms.txt" || parsed.data.path === "llms-full.txt") continue;
    const slug = pageSlug(relPath, parsed.data);
    const page = {
      relPath,
      slug,
      title: parsed.data.title || slug,
      date: yamlDate(parsed.data.date),
      sortDate: parsed.data.date ? String(parsed.data.date) : "",
      updated: yamlDate(parsed.data.updated),
      description: parsed.data.description || "",
      tags: parsed.data.taxonomies?.tags ?? [],
      unlisted: Boolean(parsed.data.extra?.unlisted),
      body: parsed.body,
    };
    pages.push(page);
    pagesByContentPath.set(relPath, page);
  }

  pagesByContentPath.set("_index.md", { slug: "", title: "Home" });
  return { pages, pagesByContentPath };
}

function listedPosts(pages) {
  return pages
    .filter((page) => page.slug !== "about" && page.date && !page.unlisted)
    .sort((a, b) =>
      a.sortDate < b.sortDate ? 1 : a.sortDate > b.sortDate ? -1 : a.title.localeCompare(b.title),
    );
}

function writeHome(config, posts, baseUrl) {
  const lines = [
    `# ${config.title}`,
    "",
    `> ${config.description}`,
    "",
    `- Author: ${config.author}`,
    `- HTML: ${htmlUrl(baseUrl, "")}`,
    `- About: ${markdownUrl(baseUrl, "about")}`,
    "",
    "## Posts",
    "",
  ];
  for (const post of posts) {
    const summary = post.description ? `: ${post.description}` : "";
    lines.push(`- [${post.title}](${markdownUrl(baseUrl, post.slug)})${summary}`);
  }
  lines.push("");
  writePublic("index.md", lines.join("\n"));
}

function writeTagIndex(tags, baseUrl) {
  const lines = [
    "# All Tags",
    "",
    `- HTML: ${htmlUrl(baseUrl, "tags")}`,
    "",
  ];
  for (const tag of tags) {
    const count = tag.posts.length;
    lines.push(
      `- [${tag.name}](${tagMarkdownUrl(baseUrl, tag.slug)}): ${count} post${count === 1 ? "" : "s"}.`,
    );
  }
  lines.push("");
  writePublic("tags/index.md", lines.join("\n"));
}

function writeTagPage(tag, baseUrl) {
  const count = tag.posts.length;
  const lines = [
    `# Posts tagged with '${tag.name}'`,
    "",
    `- HTML: ${baseUrl}/tags/${tag.slug}/`,
    `- ${count} post${count === 1 ? "" : "s"}`,
    "",
  ];
  for (const post of tag.posts) {
    const summary = post.description ? `: ${post.description}` : "";
    lines.push(`- [${post.title}](${markdownUrl(baseUrl, post.slug)})${summary}`);
  }
  lines.push("");
  writePublic(`tags/${tag.slug}/index.md`, lines.join("\n"));
}

function assertNoInternalLinks(relOutput, contents) {
  if (contents.includes("](@/")) {
    console.error(`markdown-pages: leftover @/ link in ${relOutput}`);
    process.exit(1);
  }
}

function main() {
  if (!existsSync(PUBLIC_DIR) || !statSync(PUBLIC_DIR).isDirectory()) {
    console.error("markdown-pages: public/ is missing; run zola build first");
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const baseUrl = resolveBaseUrl(args);
  const config = readConfig();
  const { pages, pagesByContentPath } = collectPages();
  const posts = listedPosts(pages);

  for (const page of pages) {
    const htmlDir = join(PUBLIC_DIR, page.slug);
    if (!existsSync(join(htmlDir, "index.html"))) {
      console.error(`markdown-pages: missing HTML page for ${page.relPath} at ${page.slug}/`);
      process.exit(1);
    }
    const body = rewriteLinks(page.body, page.relPath, page.slug, pagesByContentPath, baseUrl);
    const output = `${pageHeader(page, baseUrl)}${body}`;
    const relOutput = `${page.slug}/index.md`;
    assertNoInternalLinks(relOutput, output);
    writePublic(relOutput, output);
  }

  writeHome(config, posts, baseUrl);

  const tagsBySlug = new Map();
  for (const post of posts) {
    for (const name of post.tags) {
      const slug = slugifyTag(name);
      if (!tagsBySlug.has(slug)) tagsBySlug.set(slug, { name, slug, posts: [] });
      tagsBySlug.get(slug).posts.push(post);
    }
  }
  const tags = [...tagsBySlug.values()].sort((a, b) => a.name.localeCompare(b.name));
  writeTagIndex(tags, baseUrl);
  for (const tag of tags) writeTagPage(tag, baseUrl);

  const written = 2 + pages.length + tags.length;
  console.log(`markdown-pages: wrote ${written} Markdown files`);
}

main();
