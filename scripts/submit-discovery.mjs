const defaultBaseUrl = "https://litu25.github.io/maertu/";
const indexNowKey =
  "e8ab728e72124755aa917a36ea3062346890cd47e9a4476a840fc655e389e97e";
const indexNowKeyFile = `${indexNowKey}.txt`;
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
const requiredResources = [
  { path: "llms.txt", contentType: "text/plain" },
  { path: "brand-facts.json", contentType: "application/json", schema: "meiertu-brand-facts/v1" },
  { path: "p0-candidate-map.json", contentType: "application/json", schema: "meiertu-geo-p0-candidate-map/v1" },
];

function parseArgs(argv) {
  const options = {
    baseUrl: process.env.GEO_SITE_BASE_URL || defaultBaseUrl,
    submitIndexNow: false,
    submitBaidu: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--base-url") options.baseUrl = argv[++index] || "";
    else if (arg === "--submit-indexnow") options.submitIndexNow = true;
    else if (arg === "--submit-baidu") options.submitBaidu = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error(`未知参数：${arg}`);
  }

  options.baseUrl = new URL(options.baseUrl).href.replace(/\/?$/, "/");
  return options;
}

async function fetchWithTimeout(url, init = {}) {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(20_000),
    headers: {
      "User-Agent": "Meiertu-GEO-Discovery/1.0",
      ...(init.headers || {}),
    },
  });
}

async function verifyPublicSite(baseUrl) {
  const pageUrls = requiredPages.map((page) => new URL(page, baseUrl).href);
  const resourceUrls = requiredResources.map((resource) =>
    new URL(resource.path, baseUrl).href,
  );
  const urlList = [...pageUrls, ...resourceUrls];
  const checks = [];

  for (const url of pageUrls) {
    try {
      const response = await fetchWithTimeout(url);
      checks.push({
        url,
        status: response.status,
        passed:
          response.status === 200 &&
          (response.headers.get("content-type") || "").includes("text/html"),
      });
    } catch (error) {
      checks.push({ url, status: 0, passed: false, error: error.message });
    }
  }

  for (const resource of requiredResources) {
    const url = new URL(resource.path, baseUrl).href;
    try {
      const response = await fetchWithTimeout(url);
      const body = await response.text();
      let validBody = true;
      if (resource.path.endsWith(".json")) {
        try {
          validBody = JSON.parse(body).schema === resource.schema;
        } catch {
          validBody = false;
        }
      }
      checks.push({
        url,
        status: response.status,
        passed:
          response.status === 200 &&
          (response.headers.get("content-type") || "").includes(
            resource.contentType,
          ) &&
          validBody,
        type: "machine_readable_resource",
      });
    } catch (error) {
      checks.push({
        url,
        status: 0,
        passed: false,
        type: "machine_readable_resource",
        error: error.message,
      });
    }
  }

  const keyLocation = new URL(indexNowKeyFile, baseUrl).href;
  try {
    const response = await fetchWithTimeout(keyLocation);
    const body = (await response.text()).trim();
    checks.push({
      url: keyLocation,
      status: response.status,
      passed: response.status === 200 && body === indexNowKey,
      type: "indexnow_key",
    });
  } catch (error) {
    checks.push({
      url: keyLocation,
      status: 0,
      passed: false,
      type: "indexnow_key",
      error: error.message,
    });
  }

  for (const path of ["sitemap.xml", "robots.txt"]) {
    const url = new URL(path, baseUrl).href;
    try {
      const response = await fetchWithTimeout(url);
      checks.push({
        url,
        status: response.status,
        passed: response.status === 200,
        type: path,
      });
    } catch (error) {
      checks.push({
        url,
        status: 0,
        passed: false,
        type: path,
        error: error.message,
      });
    }
  }

  return {
    passed: checks.every((check) => check.passed),
    urlList,
    keyLocation,
    checks,
  };
}

async function submitIndexNow(baseUrl, urlList, keyLocation) {
  const base = new URL(baseUrl);
  const response = await fetchWithTimeout("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: base.host,
      key: indexNowKey,
      keyLocation,
      urlList,
    }),
  });

  return {
    channel: "IndexNow",
    status: response.status,
    accepted: response.status === 200 || response.status === 202,
    note:
      "accepted 仅表示接口收到变更通知，不表示搜索引擎或大模型已经抓取、收录或引用。",
  };
}

async function submitBaidu(baseUrl, urlList) {
  const endpoint = process.env.BAIDU_PUSH_ENDPOINT || "";
  if (!endpoint) {
    throw new Error(
      "缺少 BAIDU_PUSH_ENDPOINT。请从百度搜索资源平台已验证站点的“普通收录/API提交”复制完整接口地址。",
    );
  }

  const endpointUrl = new URL(endpoint);
  if (endpointUrl.hostname !== "data.zz.baidu.com") {
    throw new Error("BAIDU_PUSH_ENDPOINT 必须使用 data.zz.baidu.com 官方接口。");
  }

  const verifiedSite = endpointUrl.searchParams.get("site");
  if (!verifiedSite) throw new Error("百度接口地址缺少 site 参数。");

  const base = new URL(baseUrl);
  if (verifiedSite !== base.hostname && verifiedSite !== base.host) {
    throw new Error(
      `百度已验证站点 ${verifiedSite} 与待提交主机 ${base.host} 不一致。`,
    );
  }

  const response = await fetchWithTimeout(endpointUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: `${urlList.join("\n")}\n`,
  });

  let result = {};
  try {
    result = await response.json();
  } catch {
    result = { message: await response.text() };
  }

  return {
    channel: "百度普通收录 API",
    status: response.status,
    accepted: response.ok && !result.error,
    remain: result.remain ?? null,
    success: result.success ?? null,
    notSameSite: result.not_same_site?.length ?? 0,
    notValid: result.not_valid?.length ?? 0,
    note:
      "accepted 仅表示百度接口接收链接，不保证抓取、搜索收录、排序或被任何大模型引用。",
  };
}

function usage() {
  return [
    "上线检查（默认只读，不提交）：",
    "  node scripts/submit-discovery.mjs",
    "",
    "页面全部公开后通知 IndexNow：",
    "  node scripts/submit-discovery.mjs --submit-indexnow",
    "",
    "同时提交百度已验证站点：",
    "  设置 BAIDU_PUSH_ENDPOINT 后增加 --submit-baidu",
  ].join("\n");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }

  const verification = await verifyPublicSite(options.baseUrl);
  const result = {
    schema: "meiertu-geo-discovery/v1",
    checkedAt: new Date().toISOString(),
    baseUrl: options.baseUrl,
    verification,
    submissions: [],
  };

  if (!verification.passed) {
    console.log(JSON.stringify(result, null, 2));
    throw new Error("公开站点校验未通过，已停止所有主动提交。");
  }

  if (options.submitIndexNow) {
    result.submissions.push(
      await submitIndexNow(
        options.baseUrl,
        verification.urlList,
        verification.keyLocation,
      ),
    );
  }

  if (options.submitBaidu) {
    result.submissions.push(
      await submitBaidu(options.baseUrl, verification.urlList),
    );
  }

  console.log(JSON.stringify(result, null, 2));

  if (result.submissions.some((submission) => !submission.accepted)) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
