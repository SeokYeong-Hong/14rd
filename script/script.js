const API_URL = "/api/tour";
const PAGE_SIZE = 9;
const CATEGORY_NAMES = {
  "12": "관광지",
  "14": "문화시설",
  "15": "축제·공연",
  "25": "여행코스",
  "28": "레포츠",
  "32": "숙박",
  "38": "쇼핑",
  "39": "음식점"
};

const form = document.querySelector("#search-form");
const keywordInput = document.querySelector("#keyword");
const areaSelect = document.querySelector("#area");
const sigunguSelect = document.querySelector("#sigungu");
const areaStatus = document.querySelector("#area-status");
const categorySelect = document.querySelector("#category");
const placeGrid = document.querySelector("#place-grid");
const statusMessage = document.querySelector("#status-message");
const resultCount = document.querySelector("#result-count");
const moreButton = document.querySelector("#more-button");

let currentPage = 1;
let totalCount = 0;
let isLoading = false;

function showStatus(message, state) {
  placeGrid.replaceChildren();
  statusMessage.hidden = false;
  statusMessage.className = `status-message${state ? ` is-${state}` : ""}`;
  statusMessage.replaceChildren();

  const icon = document.createElement("span");
  icon.className = "status-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = state === "error" ? "!" : state === "loading" ? "✳" : "✳";

  const text = document.createElement("p");
  text.textContent = message;
  statusMessage.append(icon, text);
  resultCount.textContent = "";
  moreButton.hidden = true;
}

async function fetchPlaces(append) {
  if (isLoading) return;

  isLoading = true;
  moreButton.disabled = true;
  if (!append) showStatus("관광정보를 불러오고 있어요.", "loading");

  const keyword = keywordInput.value.trim();
  const areaCode = areaSelect.value;
  const sigunguCode = sigunguSelect.value;
  const contentTypeId = categorySelect.value;
  const query = new URLSearchParams({
    pageNo: String(currentPage),
    ...(keyword ? { keyword } : {}),
    ...(areaCode ? { areaCode } : {}),
    ...(sigunguCode ? { sigunguCode } : {}),
    ...(contentTypeId ? { contentTypeId } : {})
  });

  if (!keyword) query.set("arrange", "C");

  try {
    const response = await fetch(`${API_URL}?${query}`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || `관광정보 API 요청에 실패했습니다. (HTTP ${response.status})`);
    }
    const apiResponse = data?.response;
    const resultCode = apiResponse?.header?.resultCode || data?.resultCode;
    if (resultCode !== "0000") {
      throw new Error(apiResponse?.header?.resultMsg || data?.resultMsg || "API 응답을 확인할 수 없습니다. 인증키와 API 활용 신청 상태를 확인해주세요.");
    }

    const body = apiResponse.body;
    const items = body?.items?.item;
    const places = items ? (Array.isArray(items) ? items : [items]) : [];
    totalCount = Number(body?.totalCount || 0);

    if (!append) placeGrid.replaceChildren();
    places.forEach((place, index) => placeGrid.append(createPlaceCard(place, index)));
    statusMessage.hidden = places.length > 0;
    if (places.length === 0 && currentPage === 1) {
      showStatus("검색 결과가 없어요. 다른 키워드로 다시 찾아보세요.", "");
    } else if (places.length === 0 && currentPage > 1) {
      moreButton.hidden = true;
    }

    resultCount.textContent = totalCount > 0 ? `여행지 ${totalCount.toLocaleString("ko-KR")}곳` : "";
    moreButton.hidden = placeGrid.children.length >= totalCount || places.length === 0;
  } catch (error) {
    showStatus(error.message || "여행지 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.", "error");
  } finally {
    isLoading = false;
    moreButton.disabled = false;
  }
}

async function loadSigunguOptions(areaCode) {
  sigunguSelect.replaceChildren(new Option(areaCode ? "불러오는 중..." : "지역을 먼저 선택하세요", ""));
  sigunguSelect.disabled = true;
  areaStatus.textContent = "";
  if (!areaCode) return;

  try {
    const response = await fetch(`/api/areas?areaCode=${encodeURIComponent(areaCode)}`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || `세부 지역을 불러오지 못했습니다. (HTTP ${response.status})`);
    }

    sigunguSelect.replaceChildren(new Option("시·군·구 전체", ""));
    data.forEach((area) => {
      sigunguSelect.add(new Option(area.name, area.code));
    });
    sigunguSelect.disabled = data.length === 0;
    if (data.length === 0) {
      sigunguSelect.replaceChildren(new Option("세부 지역 정보 없음", ""));
    }
  } catch (error) {
    sigunguSelect.replaceChildren(new Option("세부 지역을 불러오지 못했습니다", ""));
    areaStatus.textContent = error.message || "세부 지역 목록을 불러오지 못했습니다.";
  }
}

function createPlaceCard(place, index) {
  const card = document.createElement("article");
  card.className = "place-card";
  card.style.animationDelay = `${Math.min(index, 8) * 35}ms`;

  const image = document.createElement("img");
  image.className = "place-image";
  image.alt = place.title ? `${place.title} 사진` : "여행지 사진";
  image.loading = "lazy";
  if (place.firstimage) {
    image.src = place.firstimage;
    image.addEventListener("error", () => {
      image.replaceWith(createImagePlaceholder());
    }, { once: true });
  } else {
    image.replaceWith(createImagePlaceholder());
  }

  const info = document.createElement("div");
  info.className = "place-info";

  const meta = document.createElement("div");
  meta.className = "place-meta";
  const type = document.createElement("span");
  type.className = "place-type";
  type.textContent = CATEGORY_NAMES[place.contenttypeid] || "여행 정보";
  const region = document.createElement("span");
  region.textContent = place.addr1 ? place.addr1.split(" ")[0] : "대한민국";
  meta.append(type, region);

  const name = document.createElement("h3");
  name.className = "place-name";
  name.textContent = place.title || "이름 없는 여행지";
  const address = document.createElement("p");
  address.className = "place-address";
  address.textContent = place.addr1 || "상세 주소 정보가 없습니다.";

  info.append(meta, name, address);
  const contentId = place.contentid;
  if (contentId) {
    const link = document.createElement("a");
    link.className = "place-link";
    link.href = `https://korean.visitkorea.or.kr/detail/ms_detail.do?cotid=${encodeURIComponent(contentId)}`;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = "여행지 자세히 보기 ↗";
    info.append(link);
  }

  card.append(image, info);
  return card;
}

function createImagePlaceholder() {
  const placeholder = document.createElement("div");
  placeholder.className = "place-image place-image-placeholder";
  placeholder.setAttribute("aria-label", "이미지가 없는 여행지");
  placeholder.textContent = "✳";
  return placeholder;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  currentPage = 1;
  fetchPlaces(false);
});

areaSelect.addEventListener("change", () => loadSigunguOptions(areaSelect.value));

document.querySelectorAll("[data-keyword]").forEach((button) => {
  button.addEventListener("click", () => {
    keywordInput.value = button.dataset.keyword;
    currentPage = 1;
    fetchPlaces(false);
  });
});

moreButton.addEventListener("click", () => {
  currentPage += 1;
  fetchPlaces(true);
});
