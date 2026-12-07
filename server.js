const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const API_BASE_URL = "https://apis.data.go.kr/B551011/KorService2";
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp"
};
const ALLOWED_PARAMETERS = [
  "keyword",
  "areaCode",
  "sigunguCode",
  "contentTypeId",
  "pageNo",
  "arrange"
];

function loadEnvFile() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;

  const contents = fs.readFileSync(envPath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1] in process.env) continue;

    const value = match[2].replace(/^(['"])(.*)\1$/, "$2");
    process.env[match[1]] = value;
  }
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

async function handleTourRequest(requestUrl, response) {
  const serviceKey = process.env.TOUR_API_KEY;
  if (!serviceKey) {
    sendJson(response, 503, {
      message: "서버의 .env 파일에 TOUR_API_KEY를 설정한 뒤 서버를 다시 시작해주세요."
    });
    return;
  }

  const params = requestUrl.searchParams;
  const pageNo = Number(params.get("pageNo") || "1");
  if (!Number.isInteger(pageNo) || pageNo < 1) {
    sendJson(response, 400, { message: "pageNo는 1 이상의 정수여야 합니다." });
    return;
  }
  if (params.get("sigunguCode") && !params.get("areaCode")) {
    sendJson(response, 400, { message: "시·군·구를 검색하려면 지역도 선택해야 합니다." });
    return;
  }

  const keyword = (params.get("keyword") || "").trim();
  const endpoint = keyword ? "searchKeyword2" : "areaBasedList2";
  const upstreamUrl = new URL(`${API_BASE_URL}/${endpoint}`);
  const upstreamParams = {
    serviceKey,
    numOfRows: "9",
    pageNo: String(pageNo),
    MobileOS: "ETC",
    MobileApp: "TravelInKorea",
    _type: "json",
    ...(keyword ? {} : { arrange: "C" })
  };

  for (const name of ALLOWED_PARAMETERS) {
    const value = params.get(name);
    if (value && name !== "pageNo" && name !== "keyword") upstreamParams[name] = value;
  }
  if (keyword) upstreamParams.keyword = keyword;

  for (const [name, value] of Object.entries(upstreamParams)) {
    upstreamUrl.searchParams.set(name, value);
  }

  try {
    const upstreamResponse = await fetch(upstreamUrl);
    const body = await upstreamResponse.text();
    response.writeHead(upstreamResponse.status, {
      "Content-Type": upstreamResponse.headers.get("content-type") || "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    response.end(body);
  } catch (error) {
    console.error("Tour API request failed:", error);
    sendJson(response, 502, { message: "한국관광공사 API에 연결하지 못했습니다. 잠시 후 다시 시도해주세요." });
  }
}

async function handleAreaRequest(requestUrl, response) {
  const serviceKey = process.env.TOUR_API_KEY;
  if (!serviceKey) {
    sendJson(response, 503, {
      message: "서버의 .env 파일에 TOUR_API_KEY를 설정한 뒤 서버를 다시 시작해주세요."
    });
    return;
  }

  const areaCode = requestUrl.searchParams.get("areaCode");
  if (!/^(1|2|3|4|5|6|7|8|31|32|33|34|35|36|37|38|39)$/.test(areaCode || "")) {
    sendJson(response, 400, { message: "올바른 지역 코드를 선택해주세요." });
    return;
  }

  const upstreamUrl = new URL(`${API_BASE_URL}/areaCode2`);
  const upstreamParams = {
    serviceKey,
    areaCode,
    numOfRows: "100",
    pageNo: "1",
    MobileOS: "ETC",
    MobileApp: "TravelInKorea",
    _type: "json"
  };
  for (const [name, value] of Object.entries(upstreamParams)) {
    upstreamUrl.searchParams.set(name, value);
  }

  try {
    const upstreamResponse = await fetch(upstreamUrl);
    const payload = await upstreamResponse.json();
    const apiResponse = payload?.response;
    if (!upstreamResponse.ok || apiResponse?.header?.resultCode !== "0000") {
      sendJson(response, 502, {
        message: apiResponse?.header?.resultMsg || "한국관광공사 세부 지역 정보를 가져오지 못했습니다."
      });
      return;
    }

    const items = apiResponse.body?.items?.item;
    const areas = items ? (Array.isArray(items) ? items : [items]) : [];
    sendJson(response, 200, areas.map(({ code, name }) => ({ code, name })));
  } catch (error) {
    console.error("Tour area lookup failed:", error);
    sendJson(response, 502, { message: "한국관광공사 세부 지역 정보에 연결하지 못했습니다." });
  }
}

function serveStaticFile(requestUrl, request, response) {
  let pathname;
  try {
    pathname = decodeURIComponent(requestUrl.pathname);
  } catch {
    sendJson(response, 400, { message: "잘못된 경로입니다." });
    return;
  }

  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  if (relativePath.split(/[\\/]/).some((segment) => segment.startsWith("."))) {
    sendJson(response, 404, { message: "페이지를 찾을 수 없습니다." });
    return;
  }

  const filePath = path.resolve(ROOT, relativePath);
  if (filePath !== ROOT && !filePath.startsWith(`${ROOT}${path.sep}`)) {
    sendJson(response, 403, { message: "요청한 파일에 접근할 수 없습니다." });
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      sendJson(response, 404, { message: "페이지를 찾을 수 없습니다." });
      return;
    }

    response.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    fs.createReadStream(filePath).pipe(response);
  });
}

loadEnvFile();

http.createServer((request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, { message: "지원하지 않는 요청 방식입니다." });
    return;
  }

  if (requestUrl.pathname === "/api/tour") {
    if (request.method !== "GET") {
      sendJson(response, 405, { message: "지원하지 않는 요청 방식입니다." });
      return;
    }
    handleTourRequest(requestUrl, response);
    return;
  }
  if (requestUrl.pathname === "/api/areas") {
    if (request.method !== "GET") {
      sendJson(response, 405, { message: "지원하지 않는 요청 방식입니다." });
      return;
    }
    handleAreaRequest(requestUrl, response);
    return;
  }

  serveStaticFile(requestUrl, request, response);
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Travel in Korea is available at http://127.0.0.1:${PORT}`);
});
