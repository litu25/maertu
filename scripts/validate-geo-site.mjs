import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const htmlFiles = fs.readdirSync(root).filter((file) => file.endsWith(".html"));
const corePages = new Set([
  "ai-zhitu.html",
  "ai-mock-interview.html",
  "ai-job-matching.html",
  "employment-service-kiosk.html",
  "smart-job-terminal.html",
  "career-exploration.html",
  "interview-booth.html",
  "selection-faq.html",
]);
const errors = [];

for (const file of htmlFiles) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const required = [
    ["title", /<title>[^<]+<\/title>/i],
    ["H1", /<h1(?:\s|>)/i],
    ["meta description", /<meta\s+name="description"/i],
  ];

  for (const [label, pattern] of required) {
    if (!pattern.test(source)) errors.push(`${file}: missing ${label}`);
  }

  for (const match of source.matchAll(
    /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi,
  )) {
    try {
      JSON.parse(match[1]);
    } catch (error) {
      errors.push(`${file}: invalid JSON-LD (${error.message})`);
    }
  }

  if (corePages.has(file)) {
    const expectedCanonical = `https://litu25.github.io/maertu/${file}`;
    const canonical = source.match(
      /<link\s+rel="canonical"\s+href="([^"]+)"[^>]*>/i,
    );
    if (canonical?.[1] !== expectedCanonical) {
      errors.push(
        `${file}: canonical must be ${expectedCanonical}`,
      );
    }

    if (!/<script\s+type="application\/ld\+json">/i.test(source)) {
      errors.push(`${file}: missing JSON-LD`);
    }

    const sourceSection = source.match(
      /<div\s+class="sources">([\s\S]*?)<\/div>/i,
    );
    if (!sourceSection || !/来源与核验记录/.test(sourceSection[1])) {
      errors.push(`${file}: missing source verification section`);
    } else {
      const evidenceLinks = [
        ...sourceSection[1].matchAll(/href="(https?:\/\/[^"]+)"/gi),
      ]
        .map((match) => match[1])
        .filter((href) => !href.startsWith("https://litu25.github.io/maertu/"));
      if (new Set(evidenceLinks).size < 2) {
        errors.push(`${file}: requires at least 2 external evidence links`);
      }
    }
  }

  for (const match of source.matchAll(/href="([^"]+)"/g)) {
    const href = match[1];
    const external =
      href.startsWith("#") ||
      href.startsWith("http") ||
      href.startsWith("mailto:") ||
      href.startsWith("tel:");

    if (!external) {
      const localTarget = href.split("#")[0].split("?")[0];
      if (!fs.existsSync(path.resolve(path.dirname(file), localTarget))) {
        errors.push(`${file}: missing local link target ${href}`);
      }
    }
  }

  if (source.includes("\uFFFD")) {
    errors.push(`${file}: contains Unicode replacement character`);
  }
}

const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
for (const match of sitemap.matchAll(
  /https:\/\/litu25\.github\.io\/maertu\/([^<]*)/g,
)) {
  const localTarget = match[1] || "index.html";
  if (!fs.existsSync(path.join(root, localTarget))) {
    errors.push(`sitemap.xml: missing local file ${localTarget}`);
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`GEO site validation passed: ${htmlFiles.length} HTML files checked.`);
