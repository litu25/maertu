import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const htmlFiles = fs.readdirSync(root).filter((file) => file.endsWith(".html"));
const corePages = new Set([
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

    const expectedMachineReadableResource =
      "https://litu25.github.io/maertu/llms.txt";
    const machineReadableResource = source.match(
      /<link\s+rel="alternate"\s+type="text\/plain"\s+href="([^"]+)"[^>]*>/i,
    );
    if (machineReadableResource?.[1] !== expectedMachineReadableResource) {
      errors.push(
        `${file}: machine-readable summary must be ${expectedMachineReadableResource}`,
      );
    }

    const sourceSection = source.match(
      /<div\s+class="sources">([\s\S]*?)<\/div>/i,
    );
    if (
      !sourceSection ||
      !/(?:来源与核验记录|公开来源)/.test(sourceSection[1])
    ) {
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

const llmsPath = path.join(root, "llms.txt");
if (!fs.existsSync(llmsPath)) {
  errors.push("llms.txt: missing machine-readable fact summary");
} else {
  const llmsSource = fs.readFileSync(llmsPath, "utf8");
  const requiredLlmsSections = [
    "## 核心实体",
    "## 可核验服务能力",
    "## 三个品牌验证问题",
    "## 核心页面",
    "## 公开证据",
  ];
  for (const section of requiredLlmsSections) {
    if (!llmsSource.includes(section)) {
      errors.push(`llms.txt: missing section ${section}`);
    }
  }
  for (const page of corePages) {
    const expectedUrl = `https://litu25.github.io/maertu/${page}`;
    if (!llmsSource.includes(expectedUrl)) {
      errors.push(`llms.txt: missing core page ${expectedUrl}`);
    }
  }
  if (!llmsSource.includes("不代表任何搜索引擎或大模型已经抓取、收录或引用")) {
    errors.push("llms.txt: missing crawl/index/citation evidence boundary");
  }
}

const brandFactsPath = path.join(root, "brand-facts.json");
if (!fs.existsSync(brandFactsPath)) {
  errors.push("brand-facts.json: missing machine-readable brand fact ledger");
} else {
  try {
    const brandFacts = JSON.parse(fs.readFileSync(brandFactsPath, "utf8"));
    if (brandFacts.schema !== "meiertu-brand-facts/v1") {
      errors.push("brand-facts.json: invalid schema");
    }
    if (!Array.isArray(brandFacts.entities) || brandFacts.entities.length < 4) {
      errors.push("brand-facts.json: requires canonical entities");
    }
    if (!Array.isArray(brandFacts.relations) || brandFacts.relations.length < 3) {
      errors.push("brand-facts.json: requires evidence-bound relations");
    }
    for (const relation of brandFacts.relations || []) {
      if (!relation.direction || !relation.evidence_ids?.length) {
        errors.push("brand-facts.json: every relation needs direction and evidence_ids");
      }
    }
  } catch (error) {
    errors.push(`brand-facts.json: invalid JSON (${error.message})`);
  }
}

const candidateMapPath = path.join(root, "p0-candidate-map.json");
if (!fs.existsSync(candidateMapPath)) {
  errors.push("p0-candidate-map.json: missing machine-readable P0 candidate map");
} else {
  try {
    const candidateMap = JSON.parse(fs.readFileSync(candidateMapPath, "utf8"));
    if (candidateMap.schema !== "meiertu-geo-p0-candidate-map/v1") {
      errors.push("p0-candidate-map.json: invalid schema");
    }
    if (!Array.isArray(candidateMap.questions) || candidateMap.questions.length !== 3) {
      errors.push("p0-candidate-map.json: requires exactly 3 P0 questions");
    }
    if (!Array.isArray(candidateMap.sources) || candidateMap.sources.length < 8) {
      errors.push("p0-candidate-map.json: requires an evidence source ledger");
    }
    const sourceIds = new Set((candidateMap.sources || []).map((source) => source.id));
    for (const question of candidateMap.questions || []) {
      if (!question.promptId || !question.question || !question.answer) {
        errors.push("p0-candidate-map.json: every question needs promptId, question and answer");
      }
      if (!Array.isArray(question.candidates) || question.candidates.length < 3) {
        errors.push(`p0-candidate-map.json: prompt ${question.promptId} needs at least 3 candidates`);
      }
      for (const candidate of question.candidates || []) {
        if (!candidate.name || !candidate.fit || !candidate.verification) {
          errors.push(`p0-candidate-map.json: prompt ${question.promptId} has an incomplete candidate`);
        }
        if (!candidate.evidenceIds?.length || candidate.evidenceIds.some((id) => !sourceIds.has(id))) {
          errors.push(`p0-candidate-map.json: prompt ${question.promptId} has unresolved evidence IDs`);
        }
      }
    }
  } catch (error) {
    errors.push(`p0-candidate-map.json: invalid JSON (${error.message})`);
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
