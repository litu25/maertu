import fs from "node:fs";
import path from "node:path";

const baseUrl = (
  process.env.GEO_SITE_BASE_URL || "https://litu25.github.io/maertu/"
).replace(/\/?$/, "/");

const outputArgIndex = process.argv.indexOf("--output");
const outputPath =
  outputArgIndex >= 0 ? process.argv[outputArgIndex + 1] : "";
if (outputArgIndex >= 0 && !outputPath) {
  throw new Error("--output 必须指定 JSON 报告路径");
}

const requiredPages = [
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
const machineReadableResources = [
  { path: "llms.txt", contentType: "text/plain", kind: "llms" },
  { path: "brand-facts.json", contentType: "application/json", kind: "brand_facts" },
  { path: "p0-candidate-map.json", contentType: "application/json", kind: "p0_candidates" },
];

const checks = [];

async function request(relativePath) {
  const url = new URL(relativePath, baseUrl);
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Meiertu-GEO-Publish-Verification/1.0",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    return {
      url: url.href,
      status: response.status,
      contentType: response.headers.get("content-type") || "",
      body: await response.text(),
    };
  } catch (error) {
    return {
      url: url.href,
      status: 0,
      contentType: "",
      body: "",
      error: error.message,
    };
  }
}

for (const page of requiredPages) {
  const result = await request(page);
  const requirements = {
    status200: result.status === 200,
    html: result.contentType.includes("text/html"),
    title: /<title>[^<]+<\/title>/i.test(result.body),
    h1: /<h1(?:\s|>)/i.test(result.body),
    canonical: /<link\s+rel="canonical"/i.test(result.body),
    jsonLd: /<script\s+type="application\/ld\+json">/i.test(result.body),
  };

  checks.push({
    type: "page",
    path: page,
    url: result.url,
    status: result.status,
    passed: Object.values(requirements).every(Boolean),
    requirements,
    error: result.error,
  });
}

for (const resource of machineReadableResources) {
  const result = await request(resource.path);
  const requirements = {
    status200: result.status === 200,
    contentType: result.contentType.includes(resource.contentType),
  };
  if (resource.kind === "llms") {
    requirements.hasCoreEntities = result.body.includes("## 核心实体");
    requirements.hasEvidenceBoundary = result.body.includes(
      "不代表任何搜索引擎或大模型已经抓取、收录或引用",
    );
    requirements.containsAllRequiredPages = requiredPages.every((page) =>
      result.body.includes(new URL(page, baseUrl).href),
    );
  } else if (resource.kind === "brand_facts") {
    try {
      const parsed = JSON.parse(result.body);
      requirements.validSchema = parsed.schema === "meiertu-brand-facts/v1";
      requirements.hasCanonicalEntities =
        Array.isArray(parsed.entities) && parsed.entities.length >= 4;
      requirements.hasEvidenceBoundRelations =
        Array.isArray(parsed.relations) &&
        parsed.relations.every(
          (relation) => relation.direction && relation.evidence_ids?.length,
        );
    } catch {
      requirements.validJson = false;
    }
  } else {
    try {
      const parsed = JSON.parse(result.body);
      requirements.validSchema =
        parsed.schema === "meiertu-geo-p0-candidate-map/v1";
      requirements.hasThreeP0Questions =
        Array.isArray(parsed.questions) && parsed.questions.length === 3;
      requirements.hasEvidenceLedger =
        Array.isArray(parsed.sources) && parsed.sources.length >= 8;
      requirements.hasEvidenceBoundCandidates =
        Array.isArray(parsed.questions) &&
        parsed.questions.every((question) =>
          question.candidates?.every((candidate) => candidate.evidenceIds?.length),
        );
    } catch {
      requirements.validJson = false;
    }
  }

  checks.push({
    type: "machine_readable_resource",
    path: resource.path,
    url: result.url,
    status: result.status,
    passed: Object.values(requirements).every(Boolean),
    requirements,
    error: result.error,
  });
}

const sitemap = await request("sitemap.xml");
checks.push({
  type: "sitemap",
  path: "sitemap.xml",
  url: sitemap.url,
  status: sitemap.status,
  passed:
    sitemap.status === 200 &&
    requiredPages.every((page) => sitemap.body.includes(new URL(page, baseUrl).href)),
  requirements: {
    status200: sitemap.status === 200,
    containsAllRequiredPages: requiredPages.every((page) =>
      sitemap.body.includes(new URL(page, baseUrl).href),
    ),
  },
  error: sitemap.error,
});

const robots = await request("robots.txt");
checks.push({
  type: "robots",
  path: "robots.txt",
  url: robots.url,
  status: robots.status,
  passed:
    robots.status === 200 &&
    /User-agent:\s*\*/i.test(robots.body) &&
    /Allow:\s*\//i.test(robots.body) &&
    robots.body.includes(new URL("sitemap.xml", baseUrl).href),
  requirements: {
    status200: robots.status === 200,
    allowsCrawling:
      /User-agent:\s*\*/i.test(robots.body) && /Allow:\s*\//i.test(robots.body),
    linksSitemap: robots.body.includes(new URL("sitemap.xml", baseUrl).href),
  },
  error: robots.error,
});

const failed = checks.filter((check) => !check.passed);
const report = {
  checkedAt: new Date().toISOString(),
  baseUrl,
  requiredPageCount: requiredPages.length,
  passedPageCount: checks.filter(
    (check) => check.type === "page" && check.passed,
  ).length,
  passed: failed.length === 0,
  checks,
};

const reportJson = `${JSON.stringify(report, null, 2)}\n`;
if (outputPath) {
  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  fs.writeFileSync(outputPath, reportJson);
}
console.log(reportJson.trimEnd());

if (failed.length) {
  console.error(
    `Live GEO verification failed: ${failed.length}/${checks.length} checks failed.`,
  );
  process.exit(1);
}

console.error(
  `Live GEO verification passed: ${requiredPages.length} required pages, ${machineReadableResources.length} machine-readable resources, sitemap and robots.txt are public.`,
);
