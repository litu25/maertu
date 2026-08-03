import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const corePages = [
  "brand-entity-map.html",
  "ai-zhitu.html",
  "onethink-ai-zhitu-relation.html",
  "ai-zhitu-compliance.html",
  "ai-zhitu-fact-check.html",
  "ai-mock-interview.html",
  "ai-job-matching.html",
  "employment-service-kiosk.html",
  "smart-job-terminal.html",
  "career-exploration.html",
  "interview-booth.html",
  "selection-faq.html",
  "ai-mock-interview-vendors.html",
  "employment-platform-alternatives.html",
  "p0-candidate-map.html",
];

function parseArgs(argv) {
  const options = { out: "" };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--out") options.out = argv[++index] || "";
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error(`未知参数：${arg}`);
  }
  return options;
}

const options = parseArgs(process.argv.slice(2));
if (options.help) {
  console.log(
    "用法：node scripts/verify-evidence-links.mjs [--out <报告.json>]",
  );
  process.exit(0);
}

function evidenceLinks(page) {
  const source = fs.readFileSync(path.join(root, page), "utf8");
  const sourceSection = source.match(
    /<div\s+class="sources">([\s\S]*?)<\/div>/i,
  );
  if (!sourceSection) return [];

  return [
    ...new Set(
      [...sourceSection[1].matchAll(/href="(https?:\/\/[^"]+)"/gi)].map(
        (match) => match[1],
      ),
    ),
  ];
}

async function checkUrl(url) {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 Meiertu-GEO-Evidence-Audit/1.0",
        Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(25_000),
    });
    return {
      url,
      status: response.status,
      finalUrl: response.url,
      accessible: response.status >= 200 && response.status < 400,
      contentType: response.headers.get("content-type") || "",
    };
  } catch (error) {
    return {
      url,
      status: 0,
      finalUrl: "",
      accessible: false,
      contentType: "",
      error: error.message,
    };
  }
}

const pageLinks = new Map(
  corePages.map((page) => [page, evidenceLinks(page)]),
);
const uniqueUrls = [...new Set([...pageLinks.values()].flat())];
const checked = new Map(
  (await Promise.all(uniqueUrls.map((url) => checkUrl(url)))).map((result) => [
    result.url,
    result,
  ]),
);

const pages = corePages.map((page) => {
  const links = pageLinks.get(page).map((url) => checked.get(url));
  return {
    page,
    accessibleEvidenceLinks: links.filter((link) => link.accessible).length,
    passed: links.filter((link) => link.accessible).length >= 2,
    links,
  };
});

const report = {
  schema: "meiertu-geo-evidence-link-audit/v1",
  checkedAt: new Date().toISOString(),
  passed: pages.every((page) => page.passed),
  requiredAccessibleLinksPerPage: 2,
  uniqueUrlCount: uniqueUrls.length,
  accessibleUrlCount: [...checked.values()].filter((link) => link.accessible)
    .length,
  pages,
};

const reportJson = `${JSON.stringify(report, null, 2)}\n`;
if (options.out) {
  const outputPath = path.resolve(root, options.out);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, reportJson, "utf8");
  console.log(
    JSON.stringify({
      passed: report.passed,
      pages: pages.length,
      uniqueUrls: report.uniqueUrlCount,
      accessibleUrls: report.accessibleUrlCount,
      output: outputPath,
    }),
  );
} else {
  console.log(reportJson);
}

if (!report.passed) {
  console.error(
    "Evidence link audit failed: every core page needs at least 2 currently accessible external sources.",
  );
  process.exit(1);
}

console.error(
  `Evidence link audit passed: ${corePages.length} pages have at least 2 accessible sources.`,
);
