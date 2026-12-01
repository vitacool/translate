(() => {
  "use strict";

  // Embedded mode: the host shell already draws the top nav and the page heading,
  // so this page drops its own chrome when opened with ?embed=1 (or when the host
  // sets window.__NEXAD_EMBED__ before loading the script).
  const EMBED = new URLSearchParams(window.location.search).get("embed") === "1"
    || window.__NEXAD_EMBED__ === true;
  if (EMBED) document.body.classList.add("embed-mode");

  // Screenshot / documentation mode: drop the product nav bar but keep the heading.
  const params = new URLSearchParams(window.location.search);
  if (params.get("nobar") === "1") {
    document.body.classList.add("nobar-mode");
  }
  // Freeze the entrance animations so a headless capture always shows the final state.
  if (params.get("still") === "1") {
    document.body.classList.add("no-anim");
  }

  // When the server runs with --token, every /api call needs the header. The host can
  // inject window.__NEXAD_TOKEN__, or the page can be opened with ?token=...
  const ACCESS_TOKEN = window.__NEXAD_TOKEN__
    || new URLSearchParams(window.location.search).get("token")
    || "";
  if (ACCESS_TOKEN) {
    const rawFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const options = { ...(init || {}) };
      const url = typeof input === "string" ? input : (input && input.url) || "";
      if (url.indexOf("/api/") >= 0) {
        const headers = new Headers(options.headers || undefined);
        headers.set("X-NexAD-Token", ACCESS_TOKEN);
        options.headers = headers;
      }
      return rawFetch(input, options);
    };
  }

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  const ratios = {
    "16:9": 16 / 9,
    "9:16": 9 / 16,
    "4:3": 4 / 3,
    "3:4": 3 / 4,
    "1:1": 1,
  };

  const ratioDetails = {
    "16:9": { label: "横屏 · 官网 / TVC", resolution: "3840 × 2160", alt: "横屏" },
    "9:16": { label: "竖屏 · 抖音 / Reels", resolution: "2160 × 3840", alt: "竖屏" },
    "4:3": { label: "经典 · 官网 / 展示屏", resolution: "2880 × 2160", alt: "经典画幅" },
    "3:4": { label: "图文 · 小红书 / 杂志", resolution: "2160 × 2880", alt: "图文画幅" },
    "1:1": { label: "方屏 · 信息流 / 电商", resolution: "2160 × 2160", alt: "方形画幅" },
  };

  const ratioOrder = Object.keys(ratioDetails);

  const languageData = {
    en: {
      name: "英语",
      code: "EN",
      tab: "EN",
      locale: "EN-US",
      kicker: "FOUR WORLDS / ONE NIGHT",
      headline: "AFTER<br><em>LANDING.</em>",
      tagline: "Four worlds. Four dilemmas.",
      subtitle: "After landing, the whole city is waiting for me to host.",
      line: "After landing, the whole city is waiting for me to host.",
      direction: "ltr",
    },
    ja: {
      name: "日语",
      code: "JA",
      tab: "日",
      locale: "JA-JP",
      kicker: "四つの世界 / 一夜",
      headline: "着陸後、<br><em>四つの世界。</em>",
      tagline: "四つの世界、四つの難題。",
      subtitle: "着陸後、街中が私のもてなしを待つ。",
      line: "着陸後、街中が私のもてなしを待つ。",
      direction: "ltr",
    },
    ko: {
      name: "韩语",
      code: "KO",
      tab: "한",
      locale: "KO-KR",
      kicker: "네 개의 세계 / 단 하룻밤",
      headline: "착륙 후,<br><em>네 개의 세계.</em>",
      tagline: "네 개의 세계, 네 개의 난제.",
      subtitle: "착륙 후, 온 도시가 내 접대를 기다린다.",
      line: "착륙 후, 온 도시가 내 접대를 기다린다.",
      direction: "ltr",
    },
    es: {
      name: "西班牙语",
      code: "ES",
      tab: "ES",
      locale: "ES-ES",
      kicker: "CUATRO MUNDOS / UNA NOCHE",
      headline: "AL ATERRIZAR,<br><em>CUATRO MUNDOS.</em>",
      tagline: "Cuatro mundos. Cuatro dilemas.",
      subtitle: "Al aterrizar, toda la ciudad espera que yo sea el anfitrión.",
      line: "Al aterrizar, toda la ciudad espera que yo sea el anfitrión.",
      direction: "ltr",
    },
    fr: {
      name: "法语",
      code: "FR",
      tab: "FR",
      locale: "FR-FR",
      kicker: "QUATRE MONDES / UNE NUIT",
      headline: "APRÈS L'ATTERRISSAGE,<br><em>QUATRE MONDES.</em>",
      tagline: "Quatre mondes. Quatre dilemmes.",
      subtitle: "Après l'atterrissage, toute la ville attend que je reçoive.",
      line: "Après l'atterrissage, toute la ville attend que je reçoive.",
      direction: "ltr",
    },
    de: {
      name: "德语",
      code: "DE",
      tab: "DE",
      locale: "DE-DE",
      kicker: "VIER WELTEN / EINE NACHT",
      headline: "NACH DER LANDUNG<br><em>VIER WELTEN.</em>",
      tagline: "Vier Welten. Vier Dilemmata.",
      subtitle: "Nach der Landung wartet die ganze Stadt auf meine Bewirtung.",
      line: "Nach der Landung wartet die ganze Stadt auf meine Bewirtung.",
      direction: "ltr",
    },
    ar: {
      name: "阿拉伯语",
      code: "AR",
      tab: "AR",
      locale: "AR-SA",
      kicker: "أربعة عوالم / ليلة واحدة",
      headline: "بعد الهبوط،<br><em>أربعة عوالم.</em>",
      tagline: "أربعة عوالم. أربعة معضلات.",
      subtitle: "بعد الهبوط، المدينة كلها تنتظرني لأستضيف.",
      line: "بعد الهبوط، المدينة كلها تنتظرني لأستضيف.",
      direction: "rtl",
    },
    th: {
      name: "泰语",
      code: "TH",
      tab: "TH",
      locale: "TH-TH",
      kicker: "สี่โลก / หนึ่งคืน",
      headline: "หลังลงจอด<br><em>สี่โลก.</em>",
      tagline: "สี่โลก สี่ปัญหา",
      subtitle: "หลังลงจอด ทั้งเมืองรอให้ฉันเป็นเจ้าภาพ",
      line: "หลังลงจอด ทั้งเมืองรอให้ฉันเป็นเจ้าภาพ",
      direction: "ltr",
    },
  };

  // ---- 48-language catalogue: the 8 above carry hand-written card copy, the rest is generated ----
  const NATIVE_NAMES = {
    en: "English", ja: "日本語", ko: "한국어", es: "Español",
    fr: "Français", de: "Deutsch", ar: "العربية", th: "ภาษาไทย",
  };

  const EXTRA_LANGUAGES = [
    ["sw", "斯瓦希里语", "Kiswahili", "SW-KE", "ltr"],
    ["pt", "葡萄牙语", "Português", "PT-BR", "ltr"],
    ["it", "意大利语", "Italiano", "IT-IT", "ltr"],
    ["ru", "俄语", "Русский", "RU-RU", "ltr"],
    ["fa", "波斯语", "فارسی", "FA-IR", "rtl"],
    ["ur", "乌尔都语", "اردو", "UR-PK", "rtl"],
    ["lo", "老挝语", "ລາວ", "LO-LA", "ltr"],
    ["vi", "越南语", "Tiếng Việt", "VI-VN", "ltr"],
    ["id", "印尼语", "Bahasa Indonesia", "ID-ID", "ltr"],
    ["ms", "马来语", "Bahasa Melayu", "MS-MY", "ltr"],
    ["tl", "菲律宾语", "Filipino", "TL-PH", "ltr"],
    ["hi", "印地语", "हिन्दी", "HI-IN", "ltr"],
    ["bn", "孟加拉语", "বাংলা", "BN-BD", "ltr"],
    ["ta", "泰米尔语", "தமிழ்", "TA-IN", "ltr"],
    ["te", "泰卢固语", "తెలుగు", "TE-IN", "ltr"],
    ["kn", "卡纳达语", "ಕನ್ನಡ", "KN-IN", "ltr"],
    ["ml", "马拉雅拉姆语", "മലയാളം", "ML-IN", "ltr"],
    ["gu", "古吉拉特语", "ગુજરાતી", "GU-IN", "ltr"],
    ["pa", "旁遮普语", "ਪੰਜਾਬੀ", "PA-IN", "ltr"],
    ["ne", "尼泊尔语", "नेपाली", "NE-NP", "ltr"],
    ["si", "僧伽罗语", "සිංහල", "SI-LK", "ltr"],
    ["my", "缅甸语", "မြန်မာ", "MY-MM", "ltr"],
    ["km", "高棉语", "ខ្មែរ", "KM-KH", "ltr"],
    ["tr", "土耳其语", "Türkçe", "TR-TR", "ltr"],
    ["pl", "波兰语", "Polski", "PL-PL", "ltr"],
    ["nl", "荷兰语", "Nederlands", "NL-NL", "ltr"],
    ["sv", "瑞典语", "Svenska", "SV-SE", "ltr"],
    ["da", "丹麦语", "Dansk", "DA-DK", "ltr"],
    ["nb", "挪威语", "Norsk", "NB-NO", "ltr"],
    ["fi", "芬兰语", "Suomi", "FI-FI", "ltr"],
    ["cs", "捷克语", "Čeština", "CS-CZ", "ltr"],
    ["sk", "斯洛伐克语", "Slovenčina", "SK-SK", "ltr"],
    ["hu", "匈牙利语", "Magyar", "HU-HU", "ltr"],
    ["ro", "罗马尼亚语", "Română", "RO-RO", "ltr"],
    ["el", "希腊语", "Ελληνικά", "EL-GR", "ltr"],
    ["he", "希伯来语", "עברית", "HE-IL", "rtl"],
    ["uk", "乌克兰语", "Українська", "UK-UA", "ltr"],
    ["ka", "格鲁吉亚语", "ქართული", "KA-GE", "ltr"],
    ["kk", "哈萨克语", "Қазақша", "KK-KZ", "ltr"],
    ["az", "阿塞拜疆语", "Azərbaycan", "AZ-AZ", "ltr"],
  ];

  EXTRA_LANGUAGES.forEach(([id, name, native, locale, direction]) => {
    NATIVE_NAMES[id] = native;
    if (languageData[id]) return;
    languageData[id] = {
      name,
      code: id.toUpperCase(),
      tab: native,
      locale,
      kicker: locale,
      headline: `<em>${native}</em>`,
      tagline: name,
      subtitle: native,
      line: native,
      direction,
    };
  });

  // the target grid is generated from the catalogue so the two lists cannot drift;
  // it keeps the original eight tiles until "更多语言" is pressed
  const PRIMARY_LANGUAGES = ["en", "ja", "ko", "es", "fr", "de", "ar", "th"];
  let languageGridExpanded = false;

  const CHECK_SVG = '<svg viewBox="0 0 10 10" fill="none"><path d="m2 5.1 1.9 1.9 4.1-4.1" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function languageTile(id, data) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "language-card";
    button.dataset.lang = id;
    button.setAttribute("aria-pressed", "false");
    button.innerHTML =
      `<span class="lang-glyph">${data.code}</span>`
      + `<span class="lang-card__copy"><strong></strong><small></small></span>`
      + `<span class="lang-check" aria-hidden="true">${CHECK_SVG}</span>`;
    $(".lang-card__copy strong", button).textContent = data.name;
    $(".lang-card__copy small", button).textContent = NATIVE_NAMES[id] || data.code;
    return button;
  }

  function buildLanguageGrid() {
    const grid = $(".language-grid");
    if (!grid) return;

    const all = Object.keys(languageData);
    // a language picked from the full list must stay visible once it is collapsed
    const pickedExtras = all.filter(
      (id) => !PRIMARY_LANGUAGES.includes(id) && state.selectedLanguages.has(id)
    );
    const shown = languageGridExpanded ? all : PRIMARY_LANGUAGES.concat(pickedExtras);

    grid.replaceChildren();
    grid.classList.toggle("is-expanded", languageGridExpanded);
    shown.forEach((id) => {
      const data = languageData[id];
      if (data) grid.appendChild(languageTile(id, data));
    });

    const toggle = $("#languageMoreButton");
    if (toggle) {
      toggle.textContent = languageGridExpanded ? "收起列表" : "全部 48 种";
      toggle.setAttribute("aria-expanded", String(languageGridExpanded));
    }
  }

  const state = {
    selectedRatios: new Set(["16:9", "9:16", "4:3", "3:4", "1:1"]),
    translatePlaying: true,
    translateElapsed: 8.4,
    translateDuration: 30,
    selectedLanguages: new Set(["en", "ja", "ko"]),
    activeLanguage: "en",
    montageSeconds: 30,
    montageElapsed: 8.4,
    montagePlaying: true,
    extendBusy: false,
    translateBusy: false,
    montageBusy: false,
    currentRoute: "extend",
  };

  buildLanguageGrid();

  // real render pipeline state (declared early: renderExtendGallery() touches it)
  const realState = {
    available: false,
    jobId: null,
    job: null,
    outputs: {},
    pollTimer: 0,
    uploadToken: 0,
    track: true,
    quality: "preview",
    previews: {},
    library: [],
    cache: {},
    i18n: { status: "idle", progress: 0, stage: "", langs: {} },
  };

  const languageGallery = $("#languageGallery");
  const languageTemplate = $("#languagePreviewTemplate");
  const montageStage = $("#montageStage");
  const montageFrame = $("#montageFrame");

  const formatGallery = $("#formatGallery");
  const formatTemplate = $("#formatPreviewTemplate");
  const formatEmpty = $("#formatEmpty");
  const formatEmptyTitle = $("#formatEmptyTitle");
  const formatEmptyText = $("#formatEmptyText");
  const previewVisibleCount = $("#previewVisibleCount");
  const previewFootCount = $("#previewFootCount");
  const extendReadyCount = $("#extendReadyCount");
  const extendDownloadLabel = $("#extendDownloadLabel");
  const downloadAllButton = $("#downloadAllButton");
  const multiPreviewModeLabel = $("#multiPreviewModeLabel");
  const multiPreviewModeEn = $("#multiPreviewModeEn");

  const ratioOptions = $$(".ratio-option");
  const ratioCount = $("#selectedRatioCount");
  const dockRatioCount = $("#dockRatioCount");
  const extendGenerateButton = $("#extendGenerateButton") || $("#translateGenerateButton");
  // this project has no ratio workbench: reuse the translate button as the
  // progress surface so the shared upload/render helpers keep working
  const extendGenerateLabel = $("#extendGenerateLabel") || $("#translateGenerateLabel");
  const toggleAllRatios = $("#toggleAllRatios");

  const languageCardNodes = () => $$(".language-card");
  const targetLanguageCount = $("#targetLanguageCount");
  const dockLanguageCount = $("#dockLanguageCount");
  const translateGenerateButton = $("#translateGenerateButton");
  const translateGenerateLabel = $("#translateGenerateLabel");
  const translationReadyCount = $("#translationReadyCount");
  const previewLanguagePill = $("#previewLanguagePill");
  const previewLanguageCount = $("#previewLanguageCount");
  const translateDownloadLabel = $("#translateDownloadLabel");
  const voiceMeta = $("#voiceMeta");
  const subtitleLineTarget = $("#subtitleLineTarget");
  const timelineLabel = $("#timelineLabel");

  const montageDurationInput = $("#montageDurationInput");
  const durationSlider = $("#durationSlider");
  const durationBubble = $("#durationBubble");
  const durationBubbleValue = $("#durationBubbleValue");
  const durationFill = $("#durationFill");
  const montageDurationValue = $("#montageDurationValue");
  const montageClipCount = $("#montageClipCount");
  const montageDurationBadge = $("#montageDurationBadge");
  const montageDockClips = $("#montageDockClips");
  const montageDockDuration = $("#montageDockDuration");
  const montageGenerateButton = $("#montageGenerateButton");
  const montageGenerateLabel = $("#montageGenerateLabel");
  const montageStageMeta = $("#montageStageMeta");
  const montageTime = $("#montageTime");
  const montageTotalTime = $("#montageTotalTime");
  const montageProgress = $("#montageProgress");
  const montagePlayButton = $("#montagePlayButton");
  const montageMuteButton = $("#montageMuteButton");
  const montageFullscreenButton = $("#montageFullscreenButton");
  const montageSpecDuration = $("#montageSpecDuration");
  const montageSpecClips = $("#montageSpecClips");
  const previewMontageDuration = $("#previewMontageDuration");
  const previewMontageClips = $("#previewMontageClips");
  const montageFloatingDuration = $("#montageFloatingDuration");
  const montageClipCounter = $("#montageClipCounter");
  const montageReelMore = $("#montageReelMore");
  const montageReadyLabel = $("#montageReadyLabel");

  const toast = $("#toast");
  const toastMessage = $("#toastMessage");
  let toastTimer = null;

  /* ========================================================================
     Layout
     ======================================================================== */

  function fitFrame(stage, frame, options = {}) {
    if (!stage || !frame || !stage.offsetParent) return;

    const ratio = ratios[frame.dataset.ratio] || 16 / 9;
    const stageWidth = stage.clientWidth;
    const stageHeight = stage.clientHeight;
    if (!stageWidth || !stageHeight) return;

    const gutterX = options.gutterX ?? (stageWidth < 400 ? 18 : 26);
    const gutterY = options.gutterY ?? (stageHeight < 300 ? 22 : 28);
    const availableWidth = Math.max(40, stageWidth - gutterX);
    const availableHeight = Math.max(40, stageHeight - gutterY);

    let width = availableWidth;
    let height = width / ratio;

    if (height > availableHeight) {
      height = availableHeight;
      width = height * ratio;
    }

    frame.style.width = `${width.toFixed(1)}px`;
    frame.style.height = `${height.toFixed(1)}px`;
  }

  function fitTileFrames(gallery) {
    if (!gallery) return;

    $$(".format-preview", gallery).forEach((tile) => {
      const stage = $(".format-preview__stage", tile);
      const frame = $(".format-frame", tile);
      fitFrame(stage, frame, { gutterX: 10, gutterY: 10 });
    });
  }

  function fitGalleryFrames() {
    fitTileFrames(formatGallery);
  }

  function fitLanguageFrames() {
    fitTileFrames(languageGallery);
  }

  function fitVisibleFrames() {
    fitGalleryFrames();
    fitLanguageFrames();
  }

  function scheduleFit() {
    window.requestAnimationFrame(fitVisibleFrames);
  }

  /* ========================================================================
     Route switching
     ======================================================================== */

  const views = {
    extend: $("#view-extend"),
    translate: $("#view-translate"),
  };

  function routeFromHash() {
    const hash = window.location.hash.replace(/^#\/?/, "").split("?")[0];
    return views[hash] ? hash : "translate";
  }

  function setRoute(route, options = {}) {
    if (!views[route]) route = "translate";
    state.currentRoute = route;

    Object.entries(views).forEach(([key, view]) => {
      if (!view) return;                    // this project may not contain the view
      const active = key === route;
      view.hidden = !active;
      view.classList.toggle("is-active", active);
    });

    $$("[data-workspace]").forEach((link) => {
      const active = link.dataset.workspace === route;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    document.title = route === "translate"
      ? "多语翻译 · NexAD AI 广告视频工作台"
      : route === "montage"
        ? "高光混剪 · NexAD AI 广告视频工作台"
        : "NexAD · AI 广告视频工作台";

    if (options.scroll !== false) {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }

    window.requestAnimationFrame(() => {
      fitVisibleFrames();
      window.setTimeout(fitVisibleFrames, 80);
    });
  }

  function navigate(route) {
    if (!views[route]) return;
    if (routeFromHash() === route) {
      setRoute(route);
      return;
    }
    window.location.hash = route;
  }

  $$("[data-route]").forEach((element) => {
    element.addEventListener("click", (event) => {
      event.preventDefault();
      navigate(element.dataset.route);
    });
  });

  window.addEventListener("hashchange", () => setRoute(routeFromHash()));

  /* ========================================================================
     Extension ratios & preview
     ======================================================================== */

  function syncRatioCopy() {
    const count = state.selectedRatios.size;
    if (ratioCount) ratioCount.textContent = String(count);
    if (dockRatioCount) dockRatioCount.textContent = String(count);
    if (previewVisibleCount) previewVisibleCount.textContent = String(count);
    if (previewFootCount) previewFootCount.textContent = String(count);

    if (extendGenerateButton && !state.extendBusy) {
      extendGenerateButton.disabled = count === 0;
      extendGenerateLabel.textContent = count > 0
        ? `生成 ${count} 个高清版本`
        : "请至少选择 1 个画幅";
    }

    if (extendReadyCount) {
      extendReadyCount.textContent = count > 0
        ? `${count} / 5 画幅已生成`
        : "等待选择画幅";
    }

    if (extendDownloadLabel) {
      extendDownloadLabel.textContent = count > 0
        ? `下载全部 ${count} 个版本`
        : "下载全部版本";
    }

    if (downloadAllButton) {
      downloadAllButton.disabled = count === 0;
    }

    if (multiPreviewModeLabel) {
      multiPreviewModeLabel.textContent = count > 1 ? "同屏对比" : count === 1 ? "单画幅预览" : "等待选择";
    }

    if (multiPreviewModeEn) {
      multiPreviewModeEn.textContent = count > 1 ? "ALL SELECTED" : count === 1 ? "SINGLE PREVIEW" : "NO FORMAT";
    }

    if (toggleAllRatios) {
      toggleAllRatios.textContent = count === ratioOptions.length ? "取消全选" : "全选画幅";
    }
  }

  function renderExtendGallery() {
    if (!formatGallery || !formatTemplate) return;

    const selected = ratioOrder.filter((ratio) => state.selectedRatios.has(ratio));
    const heroLayouts = selected.length === 1 || selected.length === 3 || selected.length === 5;

    const hasMaterial = Boolean(realState.jobId);
    const ratioOptions = $("#view-extend .ratio-options");
    if (ratioOptions) ratioOptions.classList.toggle("is-empty", !hasMaterial);

    formatGallery.replaceChildren();
    formatGallery.dataset.count = String(selected.length);
    formatGallery.hidden = selected.length === 0 || !hasMaterial;
    formatGallery.setAttribute("aria-label", `已选择 ${selected.length} 个画幅，展示 ${selected.length} 个生成预览`);

    if (formatEmpty) {
      formatEmpty.hidden = selected.length !== 0 && hasMaterial;
      if (!hasMaterial) {
        if (formatEmptyTitle) formatEmptyTitle.textContent = "还没有上传素材";
        if (formatEmptyText) formatEmptyText.textContent = "上传或拖入一条视频后，这里会先显示素材封面，渲染完成再替换成成片。";
      } else {
        if (formatEmptyTitle) formatEmptyTitle.textContent = "还没有选择输出画幅";
        if (formatEmptyText) formatEmptyText.textContent = "勾选左侧画幅后，这里会按选择数量同屏展示所有生成版本。";
      }
    }

    if (!hasMaterial) {
      if (extendReadyCount) extendReadyCount.textContent = "等待上传素材";
      if (extendDownloadLabel) extendDownloadLabel.textContent = "下载全部版本";
      const chip = document.querySelector("#downloadAllButton span:last-child");
      if (chip) chip.textContent = "MP4";
      return;
    }

    selected.forEach((ratio, index) => {
      const meta = ratioDetails[ratio];
      const tile = formatTemplate.content.firstElementChild.cloneNode(true);

      tile.dataset.ratio = ratio;
      tile.classList.toggle("is-hero", heroLayouts && index === 0);

      $(".format-preview__ratio strong", tile).textContent = ratio;
      $(".format-preview__ratio em", tile).textContent = meta.label;
      $(".format-preview__res", tile).textContent = meta.resolution;

      const frame = $(".format-frame", tile);
      frame.dataset.ratio = ratio;
      frame.setAttribute("aria-label", `广告视频预览，${meta.alt} ${ratio} 画幅`);

      const image = $("img", frame);
      if (image) image.alt = `《落地后》品牌短片 ${ratio} 画幅预览`;

      decorateRealTile(tile, ratio);

      formatGallery.appendChild(tile);
    });

    syncRatioCopy();
    window.requestAnimationFrame(fitGalleryFrames);
    window.setTimeout(fitGalleryFrames, 80);
  }

  ratioOptions.forEach((option) => {
    option.addEventListener("click", () => {
      const ratio = option.dataset.ratio;
      const wasSelected = state.selectedRatios.has(ratio);

      if (wasSelected) {
        state.selectedRatios.delete(ratio);
      } else {
        state.selectedRatios.add(ratio);
      }

      option.classList.toggle("is-selected", !wasSelected);
      option.setAttribute("aria-pressed", String(!wasSelected));

      syncRatioCopy();
      renderExtendGallery();
    });
  });

  if (toggleAllRatios) {
    toggleAllRatios.addEventListener("click", () => {
      const selectAll = state.selectedRatios.size !== ratioOptions.length;

      state.selectedRatios.clear();
      ratioOptions.forEach((option) => {
        if (selectAll) state.selectedRatios.add(option.dataset.ratio);
        option.classList.toggle("is-selected", selectAll);
        option.setAttribute("aria-pressed", String(selectAll));
      });

      syncRatioCopy();
      renderExtendGallery();
    });
  }

  /* ========================================================================
     Montage duration control
     ======================================================================== */

  function formatClock(seconds) {
    const safe = Math.max(0, Math.floor(seconds));
    return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
  }

  /* ========================================================================
     Playback
     ======================================================================== */

  function setPlayback(frame, button, playing, labels) {
    frame.classList.toggle("is-playing", playing);
    if (button) {
      button.setAttribute("aria-pressed", String(playing));
      button.setAttribute("aria-label", playing ? labels.pause : labels.play);
    }
  }

  if (montagePlayButton) {
    montagePlayButton.addEventListener("click", () => {
      state.montagePlaying = !state.montagePlaying;
      setPlayback(montageFrame, montagePlayButton, state.montagePlaying, {
        pause: "暂停混剪预览",
        play: "播放混剪预览",
      });
    });
  }

  if (montageMuteButton) {
    montageMuteButton.addEventListener("click", () => {
      const muted = montageMuteButton.classList.toggle("is-muted");
      montageMuteButton.setAttribute("aria-pressed", String(muted));
      montageMuteButton.setAttribute("aria-label", muted ? "打开声音" : "关闭声音");
      showToast(muted ? "混剪预览已静音" : "混剪预览声音已开启");
    });
  }

  function formatTime(seconds) {
    return `00:${String(Math.floor(seconds)).padStart(2, "0")}`;
  }

  function updateLanguagePlayback() {
    if (!languageGallery) return;

    const percent = (state.translateElapsed / state.translateDuration) * 100;
    const label = formatTime(state.translateElapsed);

    $$(".language-frame", languageGallery).forEach((frame) => {
      const track = $(".format-frame__track i", frame);
      if (track) track.style.width = `${percent}%`;
      const time = $(".format-frame__time", frame);
      if (time) time.innerHTML = `${label}<em> / 00:30</em>`;
    });
  }

  function updatePlayback() {
    updateLanguagePlayback();
    if (montageTime) montageTime.textContent = formatClock(state.montageElapsed);

    if (montageProgress) {
      montageProgress.style.width = `${(state.montageElapsed / state.montageSeconds) * 100}%`;
    }
  }

  let lastTick = performance.now();
  let lastPaint = 0;

  function tick(now) {
    const delta = Math.min(0.2, (now - lastTick) / 1000);
    lastTick = now;

    if (state.translatePlaying) {
      state.translateElapsed += delta;
      if (state.translateElapsed >= state.translateDuration) state.translateElapsed = 0;
    }

    if (state.montagePlaying) {
      state.montageElapsed += delta;
      if (state.montageElapsed >= state.montageSeconds) state.montageElapsed = 0;
    }

    if (now - lastPaint > 90) {
      updatePlayback();
      lastPaint = now;
    }

    window.requestAnimationFrame(tick);
  }

  /* ========================================================================
     Fullscreen
     ======================================================================== */

  async function enterFullscreen(stage) {
    if (!stage) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await stage.requestFullscreen();
        window.setTimeout(fitVisibleFrames, 120);
      }
    } catch (error) {
      showToast("当前浏览器暂不支持全屏预览");
    }
  }

  const fullscreenButton = $("#fullscreenButton");
  const translateFullscreenButton = $("#translateFullscreenButton");

  if (fullscreenButton) {
    fullscreenButton.addEventListener("click", () => {
      if (!state.selectedRatios.size) {
        showToast("请先选择至少一个画幅");
        return;
      }
      enterFullscreen(formatGallery);
    });
  }

  if (translateFullscreenButton) {
    translateFullscreenButton.addEventListener("click", () => {
      if (!state.selectedLanguages.size) {
        showToast("请先选择至少一种目标语言");
        return;
      }
      enterFullscreen(languageGallery);
    });
  }

  if (montageFullscreenButton) {
    montageFullscreenButton.addEventListener("click", () => enterFullscreen(montageStage));
  }

  document.addEventListener("fullscreenchange", () => {
    window.setTimeout(fitVisibleFrames, 80);
  });

  /* ========================================================================
     Multilingual translation
     ======================================================================== */

  function updateLanguageCounts() {
    const count = state.selectedLanguages.size;
    if (targetLanguageCount) targetLanguageCount.textContent = String(count);
    if (dockLanguageCount) dockLanguageCount.textContent = String(count);
    if (translationReadyCount) translationReadyCount.textContent = String(count);
    if (previewLanguageCount) previewLanguageCount.textContent = String(count);

    if (translateGenerateButton && !state.translateBusy) {
      translateGenerateButton.disabled = count === 0;
      translateGenerateLabel.textContent = count > 0
        ? `生成 ${count} 种语言版本`
        : "请选择目标语言";
    }
  }

  const languageOrder = Object.keys(languageData);

  function selectedLanguageList() {
    return languageOrder.filter((lang) => state.selectedLanguages.has(lang));
  }

  function focusLanguage(lang) {
    const data = languageData[lang];
    if (!data) return;

    state.activeLanguage = lang;

    if (languageGallery) {
      $$(".language-preview", languageGallery).forEach((card) => {
        const active = card.dataset.lang === lang;
        card.classList.toggle("is-focus", active);
        card.setAttribute("aria-pressed", String(active));
      });
    }

    if (previewLanguagePill) {
      previewLanguagePill.innerHTML = `<i>${data.code}</i> ${data.name}`;
    }
    if (timelineLabel) timelineLabel.textContent = `${data.name} · ${data.locale}`;
    if (voiceMeta) voiceMeta.textContent = `${data.name} · 母语级自然女声`;
    if (translateDownloadLabel) translateDownloadLabel.textContent = `下载${data.name}版本`;
    if (subtitleLineTarget) {
      subtitleLineTarget.textContent = data.line;
      subtitleLineTarget.dir = data.direction;
    }
  }

  function renderLanguageGallery() {
    if (!languageGallery || !languageTemplate) return;

    const selected = selectedLanguageList();
    const heroLayouts = selected.length === 1 || selected.length === 3 || selected.length === 5;

    const hasMaterial = Boolean(realState.jobId);
    languageGallery.replaceChildren();
    languageGallery.dataset.count = String(selected.length);
    languageGallery.hidden = selected.length === 0 || !hasMaterial;
    if (translateEmpty) translateEmpty.hidden = hasMaterial;

    selected.forEach((lang, index) => {
      const data = languageData[lang];
      const card = languageTemplate.content.firstElementChild.cloneNode(true);

      card.dataset.lang = lang;
      card.classList.toggle("is-hero", heroLayouts && index === 0);
      card.setAttribute("aria-label", `${data.name}翻译预览`);

      $(".language-code", card).textContent = data.code;
      $(".language-name", card).textContent = `${data.name} · ${data.locale}`;

      const frame = $(".language-frame", card);
      if (frame) frame.dataset.lang = lang;

      const kickerEl = $(".translated-kicker", card);
      if (kickerEl) kickerEl.textContent = data.kicker;

      const headlineEl = $(".translated-headline", card);
      if (headlineEl) headlineEl.innerHTML = data.headline;

      const taglineEl = $(".translated-tagline", card);
      if (taglineEl) taglineEl.textContent = data.tagline;
      $(".subtitle-code", card).textContent = data.code;
      $(".subtitle-text", card).textContent = data.subtitle;

      const burn = $(".subtitle-burn", card);
      if (burn) burn.dir = data.direction;

      const copy = $(".translated-copy", card);
      if (copy && data.direction === "rtl") {
        copy.style.textAlign = "right";
        copy.style.left = "auto";
        copy.style.right = "8.4%";
      }

      decorateLanguageCard(card, lang);

      languageGallery.appendChild(card);
    });

    focusLanguage(state.activeLanguage);
    updateLanguagePlayback();
    window.requestAnimationFrame(fitLanguageFrames);
    window.setTimeout(fitLanguageFrames, 80);
  }

  function syncLanguageVisibility() {
    languageCardNodes().forEach((card) => {
      const lang = card.dataset.lang;
      const selected = state.selectedLanguages.has(lang);
      card.classList.toggle("is-selected", selected);
      card.setAttribute("aria-pressed", String(selected));
    });

    if (!state.selectedLanguages.has(state.activeLanguage)) {
      const first = selectedLanguageList()[0];
      if (first) state.activeLanguage = first;
    }

    updateLanguageCounts();
    renderLanguageGallery();
  }

  const languageGridEl = $(".language-grid");
  const languageMoreButton = $("#languageMoreButton");

  if (languageMoreButton) {
    languageMoreButton.addEventListener("click", () => {
      languageGridExpanded = !languageGridExpanded;
      buildLanguageGrid();
      syncLanguageVisibility();
    });
  }

  if (languageGridEl) {
    languageGridEl.addEventListener("click", (event) => {
      const card = event.target.closest(".language-card");
      if (!card) return;
      const lang = card.dataset.lang;
      if (!lang || !languageData[lang]) return;

      if (state.selectedLanguages.has(lang)) {
        if (state.selectedLanguages.size === 1) {
          showToast("至少保留一种目标语言");
          return;
        }
        state.selectedLanguages.delete(lang);
      } else {
        state.selectedLanguages.add(lang);
        state.activeLanguage = lang;
      }

      buildLanguageGrid();          // a language picked from the full list stays visible
      syncLanguageVisibility();
    });
  }

  if (languageGallery) {
    languageGallery.addEventListener("click", (event) => {
      const card = event.target.closest(".language-preview");
      if (!card || !languageGallery.contains(card)) return;
      focusLanguage(card.dataset.lang);
    });

    languageGallery.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest(".language-preview");
      if (!card) return;
      event.preventDefault();
      focusLanguage(card.dataset.lang);
    });
  }

  const translateEmpty = $("#translateEmpty");
  const translationStatusText = $("#translationStatusText");
  const translateStatusTail = $("#translateStatusTail");
  const translateDownloadButton = $("#translateDownloadButton");
  const i18nProgress = $("#i18nProgress");
  const i18nProgressBar = $("#i18nProgressBar");

  const translateSource = $("#view-translate .translate-source");
  const translateThumbImg = $("#translateThumbImg");
  const translateDuration = $("#translateDuration");
  const translateFileName = $("#translateFileName");
  const translateMasterChip = $("#translateMasterChip");
  const translateFileMeta = $("#translateFileMeta");

  function translateBasePoster(job) {
    const main = (job.previews || []).find((item) => item.ratio === "16:9");
    return main ? main.poster : job.thumb || null;
  }

  function syncTranslateSource(job) {
    if (!translateSource) return;

    if (!job) {
      translateSource.dataset.empty = "1";
      if (translateThumbImg) {
        translateThumbImg.removeAttribute("src");
        translateThumbImg.alt = "";
      }
      if (translateDuration) translateDuration.textContent = "--:--";
      if (translateFileName) translateFileName.textContent = "还没有选择素材";
      if (translateMasterChip) translateMasterChip.hidden = true;
      if (translateFileMeta) translateFileMeta.textContent = "点右上「上传视频」，或把文件直接拖进来";
      return;
    }

    translateSource.dataset.empty = "0";

    if (translateThumbImg && job.thumb) {
      translateThumbImg.onerror = handleMediaError;
      translateThumbImg.src = `${job.thumb}?t=${Date.now()}`;
      translateThumbImg.alt = `${job.filename} 素材封面`;
    }
    if (translateDuration) translateDuration.textContent = fmtDuration(job.probe && job.probe.duration);

    if (translateFileName) translateFileName.textContent = job.filename;

    const outputs = job.outputs || [];
    const main = outputs.find((item) => item.ratio === "16:9") || outputs[0];
    if (translateMasterChip) {
      translateMasterChip.hidden = false;
      translateMasterChip.textContent = main
        ? `MASTER · ${main.label || ""}`.trim()
        : `${qualityLabel(job.probe && job.probe.height)} · 源素材`;
    }

    if (translateFileMeta) {
      const seconds = Math.round((job.probe && job.probe.duration) || 0);
      const rendered = outputs.length;
      translateFileMeta.textContent = rendered
        ? `${job.filename} · ${seconds} 秒 · 已渲染 ${rendered} 个画幅`
        : `${job.filename} · ${seconds} 秒 · 还没有渲染画幅`;
    }
  }

  function translateReadyCount() {
    return Object.values(realState.i18n.langs).filter((item) => item.status === "done").length;
  }

  function syncTranslateStatus() {
    const done = translateReadyCount();
    if (translationStatusText) {
      if (!realState.jobId) {
        translationStatusText.textContent = "等待素材";
      } else if (realState.i18n.status === "running") {
        translationStatusText.textContent = `生成中 ${realState.i18n.progress || 0}%`;
      } else if (done > 0) {
        translationStatusText.textContent = `${done} 种语言已就绪`;
      } else {
        translationStatusText.textContent = "等待生成";
      }
    }
    if (translateStatusTail) translateStatusTail.textContent = "SUBTITLE ONLY";
  }

  function syncTranslateDownloadLabel() {
    const label = $("#translateDownloadLabel");
    if (!label) return;
    const done = translateReadyCount();
    label.textContent = done > 1 ? `下载全部 ${done} 个版本` : "下载全部版本";
  }

  if (translateDownloadButton) {
    translateDownloadButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const done = translateReadyCount();
      if (!realState.jobId || !done) {
        showToast("还没有可下载的多语版本");
        return;
      }

      if (done === 1) {
        const info = Object.values(realState.i18n.langs).find((item) => item.status === "done");
        window.location.href = `${info.url}?download=1`;
        showToast(`正在下载 ${info.label || ""} 版本（只有 1 个语言已就绪）`);
        return;
      }

      window.location.href = `/api/jobs/${realState.jobId}/i18n.zip`;
      showToast(`正在打包全部 ${done} 个语言的成片与字幕…`);
    }, true);
  }

  const subtitleLines = $("#view-translate .subtitle-lines");

  function subtitleStamp(seconds) {
    const value = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(value / 60);
    const rest = value % 60;
    return `${String(minutes).padStart(2, "0")}:${rest.toFixed(2).padStart(5, "0")}`;
  }

  function syncSubtitlePanel() {
    if (!subtitleLines) return;
    const lang = state.activeLanguage;
    const info = realState.i18n.langs[lang];
    const lines = (info && info.status === "done" && info.lines) || [];

    if (timelineLabel) {
      const data = languageData[lang];
      const total = lines.length;
      timelineLabel.textContent = data
        ? `${data.name} · ${data.locale}${total ? ` · 共 ${total} 条` : ""}`
        : "—";
    }

    if (!lines.length) {
      subtitleLines.innerHTML =
        '<div class="subtitle-line"><span class="line-time">--:--</span>'
        + '<span class="line-speaker">—</span>'
        + '<p>这个语言还没有生成字幕，点下方「生成」后会出现真实译文。</p>'
        + '<span class="line-status">EMPTY</span></div>';
      return;
    }

    subtitleLines.innerHTML = lines
      .map((line, index) => {
        const source = line.src || "";
        const target = line.tgt || "";
        const code = (languageData[lang] || {}).code || lang.toUpperCase();
        return `
          <div class="subtitle-line is-editable" data-cue="${index}" title="点这条改时间或译文">
            <span class="line-time">${subtitleStamp(line.start)}</span>
            <span class="line-speaker">ZH</span>
            <p>${source.replace(/</g, "&lt;")}</p>
            <span class="line-status">SOURCE</span>
          </div>
          <div class="subtitle-line is-target is-editable" data-cue="${index}" title="点这条改时间或译文">
            <span class="line-time">${subtitleStamp(line.start)}</span>
            <span class="line-speaker">${code}</span>
            <p>${target.replace(/</g, "&lt;")}</p>
            <span class="line-status">AI</span>
          </div>`;
      })
      .join("");
  }

  function syncTranslateUi() {
    const running = realState.i18n.status === "running";
    if (i18nProgress) i18nProgress.hidden = !running;
    if (i18nProgressBar) {
      i18nProgressBar.style.width = running ? `${Math.max(2, realState.i18n.progress || 0)}%` : "0%";
    }
    if (running) {
      translateGenerateButton.classList.add("is-loading");
      translateGenerateButton.disabled = true;
    }
  }

  function i18nDoneCount() {
    return Object.values(realState.i18n.langs).filter((item) => item.status === "done").length;
  }

  function decorateLanguageCard(card, lang) {
    const info = realState.i18n.langs[lang];

    // no translation yet: at least show the material we are translating
    if (!info || info.status !== "done" || !info.poster) {
      const base = realState.job ? translateBasePoster(realState.job) : null;
      if (base) {
        const baseImg = $(".language-frame img", card);
        if (baseImg) {
          baseImg.onerror = handleMediaError;
          baseImg.src = `${base}?t=${Date.now()}`;
        }
        card.classList.add("has-material");

        // show the material's real size, not the demo 4K placeholder
        const main = ((realState.job || {}).previews || []).find((item) => item.ratio === "16:9");
        if (main) {
          const res = $(".format-preview__res", card);
          if (res) res.textContent = `${main.width} × ${main.height}`;
          const badge = $(".format-preview__badge", card);
          if (badge && main.label) badge.textContent = main.label;
        }
      }
      return;
    }

    const img = $(".language-frame img", card);
    if (img) {
      img.onerror = handleMediaError;
      img.src = `${info.poster}?t=${Date.now()}`;
    }

    const media = $(".frame-media", card);
    if (media && info.url && !media.querySelector("video")) {
      const video = document.createElement("video");
      video.src = `${info.url}?t=${Date.now()}`;
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.setAttribute("muted", "");
      video.setAttribute("playsinline", "");
      media.insertBefore(video, $(".frame-grade", media) || null);

      card.classList.add("has-video");
      const start = () => {
        video.classList.add("is-live");
        card.classList.add("is-live");
        // start where the subtitles start, so hovering always shows the translation
        const first = (info.lines || [])[0];
        if (first && Number.isFinite(Number(first.start))) {
          try {
            video.currentTime = Math.max(0, Number(first.start) - 0.1);
          } catch (error) {
            /* metadata not ready */
          }
        }
        const started = video.play();
        if (started && typeof started.catch === "function") started.catch(() => {});
      };
      const stop = () => {
        video.pause();
        video.classList.remove("is-live");
        card.classList.remove("is-live");
        try {
          video.currentTime = 0;
        } catch (error) {
          /* not ready */
        }
      };
      card.addEventListener("mouseenter", start);
      card.addEventListener("mouseleave", stop);
    }

    const stage = $(".format-preview__stage", card);
    if (stage && info.url) {
      stage.dataset.video = info.url;
      stage.style.cursor = "pointer";
      stage.addEventListener("click", () => window.open(info.url, "_blank"));
    }

    // the real clip already carries burned subtitles: hide the mock overlay bits
    card.classList.add("has-i18n");

    const stageBox = $(".format-preview__stage", card);
    if (stageBox && info.url && !stageBox.querySelector(".tile-download")) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tile-download tile-download--corner";
      button.title = `下载 ${info.label || lang} 成片`;
      button.textContent = "↓";
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        window.location.href = `${info.url}?download=1`;
      });
      stageBox.appendChild(button);
    }
    const res = $(".format-preview__res", card);
    if (res && info.width && info.height) res.textContent = `${info.width} × ${info.height}`;
    const badge = $(".format-preview__badge", card);
    if (badge && info.res_label) badge.textContent = info.res_label;
  }

  function pollTranslation(jobId) {
    fetch(`/api/jobs/${jobId}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((job) => {
        if (jobId !== realState.jobId) return;

        const before = i18nDoneCount();
        realState.i18n.status = job.i18n_status || "idle";
        realState.i18n.progress = job.i18n_progress || 0;
        realState.i18n.stage = job.i18n_stage || "";
        realState.i18n.langs = {};
        (job.translations || []).forEach((item) => {
          realState.i18n.langs[item.lang] = item;
        });
        const after = i18nDoneCount();

        syncTranslateUi();
        syncSubtitlePanel();
    if (realState.i18n.status === "running") {
          translateGenerateLabel.textContent = `${realState.i18n.stage || "翻译中"} · ${realState.i18n.progress}%`;
          if (after !== before) renderLanguageGallery();
          window.setTimeout(() => pollTranslation(jobId), 1500);
          return;
        }

        state.translateBusy = false;
        translateGenerateButton.classList.remove("is-loading");
        translateGenerateButton.disabled = false;
        updateLanguageCounts();
        renderLanguageGallery();
        syncSubtitlePanel();
        syncTranslateStatus();
        syncTranslateDownloadLabel();

        if (realState.i18n.status === "done") {
          showToast(`已生成 ${after} 种语言版本，悬停画幅可播放，可导出 SRT`);
        } else {
          showToast(job.i18n_error ? `翻译失败：${job.i18n_error}` : "翻译未完成");
        }
      })
      .catch(() => {
        state.translateBusy = false;
        translateGenerateButton.classList.remove("is-loading");
        translateGenerateButton.disabled = false;
        showToast("无法获取翻译进度");
      });
  }

  function startTranslation() {
    const jobId = realState.jobId;
    if (!jobId) {
      showToast("请先在「视频延展」上传素材");
      return;
    }
    const languages = Array.from(state.selectedLanguages);
    if (!languages.length) return;

    state.translateBusy = true;
    realState.i18n.status = "running";
    realState.i18n.progress = 0;
    realState.i18n.langs = {};
    syncTranslateUi();
    translateGenerateLabel.textContent = "准备中…";

    fetch(`/api/jobs/${jobId}/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        languages: languages,
        script: (($("#scriptHint") || {}).value || "").trim(),
        glossary: (($("#glossaryHint") || {}).value || "").trim(),
      }),
    })
      .then((response) => response.json().then((data) => ({ ok: response.ok, data: data })))
      .then((result) => {
        if (!result.ok) {
          state.translateBusy = false;
          syncTranslateUi();
          translateGenerateButton.classList.remove("is-loading");
          updateLanguageCounts();
          showToast(result.data.detail || "无法开始翻译");
          return;
        }
        pollTranslation(jobId);
      })
      .catch(() => {
        state.translateBusy = false;
        translateGenerateButton.classList.remove("is-loading");
        updateLanguageCounts();
        showToast("无法连接本地渲染服务");
      });
  }

  const exportSrtButton = $("#exportSrtButton");

  if (exportSrtButton) {
    exportSrtButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const lang = state.activeLanguage;
      const info = realState.i18n.langs[lang];
      if (!info || info.status !== "done" || !info.srt) {
        showToast("该语言还没有可导出的字幕");
        return;
      }
      window.location.href = `${info.srt}?download=1`;
      showToast(`正在下载 ${info.label || lang} 的 SRT`);
    }, true);
  }

  if (translateGenerateButton) {
    translateGenerateButton.addEventListener("click", () => {
      const count = state.selectedLanguages.size;
      if (!count || state.translateBusy) return;

      if (realState.available) {
        startTranslation();
        return;
      }

      state.translateBusy = true;
      translateGenerateButton.disabled = true;
      translateGenerateButton.classList.add("is-loading");
      translateGenerateLabel.textContent = "正在翻译…";

      window.setTimeout(() => {
        state.translateBusy = false;
        translateGenerateButton.classList.remove("is-loading");
        translateGenerateButton.disabled = false;
        translateGenerateLabel.textContent = `生成 ${state.selectedLanguages.size} 种语言版本`;
        updateLanguageCounts();
        showToast(`已生成 ${count} 种语言版本（已烧录字幕）`);
      }, 1900);
    });
  }

  /* ========================================================================
     Small interface controls
     ======================================================================== */

  $$(".mini-switch").forEach((control) => {
    control.addEventListener("click", () => {
      const on = !control.classList.contains("is-on");
      control.classList.toggle("is-on", on);
      control.setAttribute("aria-checked", String(on));

      const label = control.getAttribute("aria-label") || "设置";
      showToast(`${label}已${on ? "开启" : "关闭"}`);
    });
  });

  $$(".segmented-control").forEach((group) => {
    $$("button", group).forEach((button) => {
      button.addEventListener("click", () => {
        $$("button", group).forEach((item) => item.classList.remove("is-active"));
        button.classList.add("is-active");
      });
    });
  });

  $$("[data-toast]").forEach((element) => {
    element.addEventListener("click", () => showToast(element.dataset.toast));
  });

  const toastClose = $("#toastClose");
  if (toastClose) {
    toastClose.addEventListener("click", hideToast);
  }

  function showToast(message) {
    if (!toast || !toastMessage || !message) return;

    window.clearTimeout(toastTimer);
    toastMessage.textContent = message;
    toast.classList.add("is-visible");
    toastTimer = window.setTimeout(hideToast, 3600);
  }

  function hideToast() {
    if (!toast) return;
    window.clearTimeout(toastTimer);
    toast.classList.remove("is-visible");
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideToast();
  });

  /* ========================================================================
     Responsive fitting & bootstrap
     ======================================================================== */

  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(scheduleFit);
    [languageGallery, montageStage, formatGallery].forEach((stage) => {
      if (stage) observer.observe(stage);
    });
  }

  window.addEventListener("resize", scheduleFit);

  const montageImage = $("#montageFrame img");
  if (montageImage) montageImage.addEventListener("load", scheduleFit);

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(scheduleFit);
  }

  syncRatioCopy();
  renderExtendGallery();
  updateLanguageCounts();
  syncLanguageVisibility();
  updatePlayback();
  setRoute(routeFromHash(), { scroll: false });
  window.requestAnimationFrame(tick);
/* ========================================================================
     Real render pipeline (local FFmpeg backend, server/app.py)
     ======================================================================== */

  const uploadButton = $("#uploadButton");
  const uploadTile = $("#uploadTile");
  const videoFileInput = $("#videoFileInput");
  const trackingSwitch = $("#trackingSwitch");
  const trackingNote = $("#trackingNote");

  function syncTrackingUi() {
    if (trackingSwitch) {
      trackingSwitch.classList.toggle("is-on", realState.track);
      trackingSwitch.setAttribute("aria-checked", String(realState.track));
      trackingSwitch.setAttribute("aria-label", realState.track ? "关闭智能主体追踪" : "开启智能主体追踪");
    }
    if (trackingNote) {
      trackingNote.textContent = realState.track
        ? "智能主体追踪已开启，重构时优先保留人物、产品与画面焦点。"
        : "已关闭主体追踪，所有画幅按画面中心裁切。";
    }
  }

  if (trackingSwitch) {
    trackingSwitch.addEventListener("click", () => {
      realState.track = !realState.track;
      syncTrackingUi();
      showToast(realState.track ? "已开启主体跟随：裁切会跟着人物移动" : "已关闭主体跟随：改为画面中心裁切");
    });
  }

  syncTrackingUi();

  const qualityButtons = $$(".segmented-control--quality button");
  const qualityHint = $("#qualityHint");
  const QUALITY_LABELS = {
    preview: { chip: "1080p", hint: "长边 1920 · 渲染快" },
    master: { chip: "4K", hint: "长边 3840 · 更慢、体积更大" },
  };

  function syncQualityUi() {
    const current = QUALITY_LABELS[realState.quality] || QUALITY_LABELS.preview;
    qualityButtons.forEach((button) => {
      const active = button.dataset.quality === realState.quality;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (qualityHint) qualityHint.textContent = current.hint;
    if (!Object.keys(realState.outputs).length) {
      const chip = $("#view-extend .hd-chip");
      if (chip) chip.innerHTML = `${current.chip} <em>ULTRA HD</em>`;
      const statusTail = $$("#view-extend .render-status span").pop();
      if (statusTail) statusTail.textContent = `${current.chip} · H.264`;
    }
  }

  qualityButtons.forEach((button) => {
    button.addEventListener("click", () => {
      realState.quality = button.dataset.quality;
      syncQualityUi();
      showToast(realState.quality === "master" ? "输出画质：4K（渲染更慢）" : "输出画质：1080p");
    });
  });

  syncQualityUi();

  const dockProgress = $("#dockProgress");
  const dockProgressBar = $("#dockProgressBar");
  const cancelRenderButton = $("#cancelRenderButton");
  const LAST_JOB_KEY = "nexad:lastJob";
  const LIBRARY_KEY = "nexad:library";
  const MAX_LIBRARY = 10;

  function syncRenderUi(job) {
    const rendering = Boolean(job) && (job.status === "rendering" || job.status === "queued");
    if (dockProgress) dockProgress.hidden = !rendering;
    if (dockProgressBar) dockProgressBar.style.width = rendering ? `${Math.max(2, job.progress || 0)}%` : "0%";
    if (cancelRenderButton) cancelRenderButton.hidden = !rendering;
    if (rendering && extendGenerateButton) {
      extendGenerateButton.classList.add("is-loading");
      extendGenerateButton.disabled = true;
    }
  }

  if (cancelRenderButton) {
    cancelRenderButton.addEventListener("click", () => {
      if (!realState.jobId) return;
      cancelRenderButton.disabled = true;
      fetch(`/api/jobs/${realState.jobId}/cancel`, { method: "POST" })
        .then((res) => res.json())
        .then((job) => {
          syncRenderUi(job);
          pollJob(realState.jobId);
          showToast("已请求取消，正在收尾当前画幅");
        })
        .catch(() => showToast("取消失败：无法连接本地渲染服务"))
        .finally(() => {
          cancelRenderButton.disabled = false;
        });
    });
  }

  const shareExtendButton = $("#shareExtendButton");

  function shareLink() {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?job=${realState.jobId}#extend`;
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {
        /* fall through to the legacy path */
      }
    }
    const holder = document.createElement("textarea");
    holder.value = text;
    holder.setAttribute("readonly", "");
    holder.style.position = "fixed";
    holder.style.top = "-1000px";
    holder.style.opacity = "0";
    document.body.appendChild(holder);
    holder.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (error) {
      ok = false;
    }
    holder.remove();
    return ok;
  }

  if (shareExtendButton) {
    shareExtendButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!realState.jobId) {
        showToast("先上传素材，才能生成预览链接");
        return;
      }
      const link = shareLink();
      const ok = await copyText(link);
      showToast(ok ? "预览链接已复制到剪贴板" : `复制失败，请手动复制：${link}`);
    }, true);
  }

  function rememberJob(jobId) {
    try {
      if (jobId) window.localStorage.setItem(LAST_JOB_KEY, jobId);
    } catch (error) {
      /* private mode: ignore */
    }
  }

  function readLibrary() {
    try {
      const raw = window.localStorage.getItem(LIBRARY_KEY);
      const ids = raw ? JSON.parse(raw) : [];
      return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
    } catch (error) {
      return [];
    }
  }

  function persistLibrary() {
    try {
      window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(realState.library));
    } catch (error) {
      /* ignore */
    }
  }

  function jobFromUrl() {
    try {
      return new URLSearchParams(window.location.search).get("job");
    } catch (error) {
      return null;
    }
  }

  function restoreLibrary() {
    let ids = readLibrary();
    const urlJob = jobFromUrl();
    if (urlJob) ids = [urlJob].concat(ids.filter((id) => id !== urlJob));
    ids = ids.slice(0, MAX_LIBRARY);
    if (!ids.length) return;

    Promise.all(ids.map((id) => fetch(`/api/jobs/${id}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)))
      .then((jobs) => {
        const valid = [];
        jobs.forEach((job) => {
          if (!job || !job.id) return;
          valid.push(job.id);
          cacheJob(job);
        });
        realState.library = valid;
        persistLibrary();
        renderLibrary();

        let target = urlJob && valid.includes(urlJob) ? urlJob : null;
        if (!target) {
          let rememberedId = null;
          try {
            rememberedId = window.localStorage.getItem(LAST_JOB_KEY);
          } catch (error) {
            rememberedId = null;
          }
          target = rememberedId && valid.includes(rememberedId) ? rememberedId : valid[0] || null;
        }

        if (target && realState.cache[target]) {
          applyJob(realState.cache[target]);
        } else {
          resetPreviewArea();
          renderExtendGallery();
        }
      });
  }

  const sourceGrid = $("#view-extend .source-grid");
  const sourceCardTemplate = $("#sourceCardTemplate");
  const sourceCountChip = $("#sourceCountChip");
  const ratioThumbSources = $$("#view-extend .ratio-option .ratio-frame img")
    .map((img) => img.getAttribute("src"));

  function qualityLabel(height) {
    if (!height) return "—";
    return height >= 2000 ? "4K" : height >= 1000 ? "1080p" : `${height}p`;
  }

  function cacheJob(job) {
    realState.cache[job.id] = job;
  }

  function renderLibrary() {
    if (!sourceGrid || !sourceCardTemplate) return;
    $$(".source-card", sourceGrid).forEach((card) => card.remove());
    const uploadTile = $(".upload-tile", sourceGrid);

    realState.library.forEach((id) => {
      const job = realState.cache[id];
      if (!job) return;
      const card = sourceCardTemplate.content.firstElementChild.cloneNode(true);
      card.dataset.job = id;
      card.classList.toggle("is-selected", id === realState.jobId);

      const img = $("img", card);
      if (img && job.thumb) img.src = `${job.thumb}?t=${Date.now()}`;

      const duration = $(".source-duration", card);
      if (duration && job.probe) duration.textContent = fmtDuration(job.probe.duration);

      const name = $(".source-file strong", card);
      if (name) name.textContent = job.filename;

      const meta = $(".source-file div span", card);
      if (meta && job.probe) {
        meta.textContent = `${qualityLabel(job.probe.height)} · ${fmtBytes(job.probe.bytes)}`;
      }

      const removeButton = $(".source-remove", card);
      if (removeButton) removeButton.setAttribute("aria-label", `移除素材 ${job.filename}`);

      sourceGrid.insertBefore(card, uploadTile || null);
    });

    if (sourceCountChip) {
      sourceCountChip.innerHTML = `<em>${realState.library.length}</em> <em>/</em> ${MAX_LIBRARY}`;
    }
  }

  function applyJob(job) {
    realState.jobId = job.id;
    realState.job = job;
    syncStyleFromJob(job);

    // the script and the glossary live on the job: show them back to the user
    const scriptBox = $("#scriptHint");
    if (scriptBox) scriptBox.value = job.script_hint || "";
    const glossaryBox = $("#glossaryHint");
    if (glossaryBox) glossaryBox.value = job.glossary || "";
    if (typeof syncGlossaryStatus === "function") syncGlossaryStatus();
    realState.outputs = {};
    realState.previews = {};
    (job.previews || []).forEach((item) => {
      realState.previews[item.ratio] = item;
    });
    (job.outputs || []).forEach((item) => {
      realState.outputs[item.ratio] = item;
    });

    realState.i18n = { status: "idle", progress: 0, stage: "", langs: {} };
    (job.translations || []).forEach((item) => {
      realState.i18n.langs[item.lang] = item;
    });
    if (Object.values(realState.i18n.langs).some((item) => item.status === "done")) {
      realState.i18n.status = job.i18n_status || "done";
    }

    renderLibrary();
    renderExtendGallery();
    syncRealThumbnails();
    syncRenderUi(job);
    syncTranslateUi();
    syncTranslateSource(job);
    renderLanguageGallery();
    syncSubtitlePanel();
    syncTranslateStatus();
    syncTranslateDownloadLabel();
    rememberJob(job.id);

    if ((job.outputs || []).length) {
      updateRealReadyStatus(job);
      syncRealQualityChips();
    }
    if (job.status === "rendering" || job.status === "queued") {
      extendGenerateLabel.textContent = `${job.stage || "渲染中"} · ${job.progress || 0}%`;
      pollJob(job.id);
    }
  }

  function selectJobById(id) {
    if (!id || id === realState.jobId) return;
    const cached = realState.cache[id];
    if (cached) {
      applyJob(cached);
      return;
    }
    fetch(`/api/jobs/${id}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((job) => {
        if (!job) {
          removeFromLibrary(id, { keepServer: true });
          return;
        }
        cacheJob(job);
        applyJob(job);
      })
      .catch(() => showToast("无法读取该素材"));
  }

  function resetPreviewArea() {
    realState.jobId = null;
    realState.job = null;
    realState.outputs = {};
    realState.previews = {};
    window.clearTimeout(realState.pollTimer);
    $$("#view-extend .ratio-option .ratio-frame img").forEach((img, index) => {
      if (ratioThumbSources[index]) img.setAttribute("src", ratioThumbSources[index]);
    });
    setBusy(false, defaultGenerateLabel());
    syncRenderUi(null);
    syncTranslateSource(null);
    if (extendReadyCount) extendReadyCount.textContent = "等待上传素材";
    if (extendDownloadLabel) extendDownloadLabel.textContent = "下载全部版本";
    const chip = document.querySelector("#downloadAllButton span:last-child");
    if (chip) chip.textContent = "MP4";
    syncQualityUi();
    renderExtendGallery();
  }

  function resetSourceUi() {
    realState.library = [];
    realState.cache = {};
    persistLibrary();
    renderLibrary();
    resetPreviewArea();
  }

  async function removeFromLibrary(id, options) {
    const keepServer = Boolean(options && options.keepServer);
    realState.library = realState.library.filter((entry) => entry !== id);
    delete realState.cache[id];
    persistLibrary();

    if (realState.jobId === id) {
      const nextId = realState.library[0];
      if (nextId && realState.cache[nextId]) applyJob(realState.cache[nextId]);
      else resetPreviewArea();
    }
    renderLibrary();
    showToast("已移除素材");

    if (keepServer) return;
    try {
      await fetch(`/api/jobs/${id}`, { method: "DELETE" });
    } catch (error) {
      /* the file may already be gone */
    }
  }

  if (sourceGrid) {
    sourceGrid.addEventListener("click", (event) => {
      const removeButton = event.target.closest(".source-remove");
      if (removeButton) {
        event.preventDefault();
        const card = removeButton.closest(".source-card");
        if (card && card.dataset.job) removeFromLibrary(card.dataset.job);
        return;
      }
      const card = event.target.closest(".source-card");
      if (card && card.dataset.job && card.dataset.job !== realState.jobId) {
        event.preventDefault();
        selectJobById(card.dataset.job);
      }
    });
  }

  function fmtBytes(bytes) {
    if (!bytes) return "";
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    const mb = bytes / 1024 / 1024;
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
  }

  function fmtDuration(seconds) {
    const total = Math.max(0, Math.round(seconds || 0));
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }

  async function probeBackend() {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const data = await res.json();
      realState.available = Boolean(data && data.ffmpeg && data.ffmpeg.ok);
      document.body.dataset.renderApi = realState.available ? "ready" : "no-ffmpeg";
      const readyChip = $("#renderReadyChip");
      if (readyChip) {
        readyChip.hidden = !realState.available;
        if (realState.available) {
          readyChip.title = "本地渲染服务已就绪（FFmpeg 本地渲染，无需联网）";
        }
      }
      if (!realState.available) {
        showToast("渲染服务已连接，但未找到 ffmpeg");
      }
    } catch (error) {
      realState.available = false;
      document.body.dataset.renderApi = "offline";
    }
  }

  function pickVideo() {
    if (!videoFileInput) return;
    videoFileInput.value = "";
    videoFileInput.click();
  }

  if (uploadButton) uploadButton.addEventListener("click", pickVideo);

  if (uploadTile) {
    uploadTile.addEventListener("click", pickVideo);
    uploadTile.addEventListener("dragover", (event) => {
      event.preventDefault();
      uploadTile.classList.add("is-dragover");
    });
    uploadTile.addEventListener("dragleave", () => uploadTile.classList.remove("is-dragover"));
    uploadTile.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopPropagation();                     // the window handler would upload twice
      uploadTile.classList.remove("is-dragover");
      const dropped = event.dataTransfer && event.dataTransfer.files;
      if (dropped && dropped.length) uploadFiles(dropped);
    });
  }

  if (videoFileInput) {
    videoFileInput.addEventListener("change", () => {
      const files = videoFileInput.files;
      if (files && files.length) uploadFiles(files);
    });
  }

  /* Dropping a video anywhere on the page uploads it. Without this the browser
     would simply open the file and the workbench would appear to do nothing. */
  const dropOverlay = $("#dropOverlay");
  let dragDepth = 0;

  function hasFiles(event) {
    const types = event.dataTransfer && event.dataTransfer.types;
    return Boolean(types && Array.prototype.includes.call(types, "Files"));
  }

  function showDropOverlay(show) {
    if (dropOverlay) dropOverlay.hidden = !show;
  }

  window.addEventListener("dragenter", (event) => {
    if (!hasFiles(event)) return;
    dragDepth += 1;
    showDropOverlay(true);
  });

  window.addEventListener("dragover", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  });

  window.addEventListener("dragleave", (event) => {
    if (!hasFiles(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) showDropOverlay(false);
  });

  window.addEventListener("drop", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    showDropOverlay(false);
    uploadTile.classList.remove("is-dragover");

    const dropped = event.dataTransfer && event.dataTransfer.files;
    if (!dropped || !dropped.length) return;
    uploadFiles(dropped);
  });

  function setBusy(busy, label) {
    state.extendBusy = busy;
    if (!extendGenerateButton) return;
    extendGenerateButton.disabled = busy;
    extendGenerateButton.classList.toggle("is-loading", busy);
    if (label) extendGenerateLabel.textContent = label;
  }

  function defaultGenerateLabel() {
    const count = state.selectedRatios.size;
    return count ? `生成 ${count} 个高清版本` : "请至少选择 1 个画幅";
  }

  function isVideoFile(file) {
    return /^video\//.test(file.type) || /\.(mp4|mov|m4v|mkv|webm)$/i.test(file.name);
  }

  function uploadOne(file) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/jobs/upload");
      xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
      xhr.upload.addEventListener("progress", (event) => {
        if (!event.lengthComputable) return;
        const pct = Math.round((event.loaded / event.total) * 100);
        extendGenerateLabel.textContent = `上传中… ${pct}%`;
      });
      xhr.addEventListener("load", () => {
        let payload = null;
        try {
          payload = JSON.parse(xhr.responseText || "{}");
        } catch (error) {
          payload = null;
        }
        if (xhr.status >= 200 && xhr.status < 300 && payload && payload.id) resolve(payload);
        else reject(new Error((payload && (payload.detail || payload.error)) || "上传失败"));
      });
      xhr.addEventListener("error", () => reject(new Error("无法连接本地渲染服务")));
      xhr.send(file);
    });
  }

  async function uploadFiles(files) {
    if (!realState.available) {
      showToast("本地渲染服务未连接，先运行 server 里的启动脚本");
      return;
    }
    const list = Array.from(files || []).filter(isVideoFile);
    if (!list.length) {
      showToast("只能上传视频文件（MP4 / MOV / MKV / WebM）");
      return;
    }

    const room = MAX_LIBRARY - realState.library.length;
    if (room <= 0) {
      showToast(`素材库已满（最多 ${MAX_LIBRARY} 条）`);
      return;
    }
    const incoming = list.slice(0, room);
    if (list.length > room) showToast(`素材库最多 ${MAX_LIBRARY} 条，已忽略 ${list.length - room} 个文件`);

    let failed = 0;
    for (let index = 0; index < incoming.length; index += 1) {
      const file = incoming[index];
      setBusy(true, `上传 ${index + 1}/${incoming.length} · ${file.name}`);
      try {
        const job = await uploadOne(file);
        cacheJob(job);
        if (!realState.library.includes(job.id)) realState.library.push(job.id);
        persistLibrary();
        applyJob(job);
      } catch (error) {
        failed += 1;
        showToast(`${file.name}：${error.message || "上传失败"}`);
      }
    }

    setBusy(false, defaultGenerateLabel());
    const added = incoming.length - failed;
    if (added > 0) showToast(`已加入 ${added} 条素材（库内 ${realState.library.length}/${MAX_LIBRARY}），点卡片可切换`);
  }

  let mediaGuardBusy = false;

  function handleMediaError() {
    if (mediaGuardBusy || !realState.jobId) return;
    mediaGuardBusy = true;
    const jobId = realState.jobId;
    fetch(`/api/jobs/${jobId}`, { cache: "no-store" })
      .then((response) => {
        if (response.ok) return null;              // poster hiccup only: keep going
        removeFromLibrary(jobId, { keepServer: true });
        showToast("素材文件已失效，已从素材库移除");
        return null;
      })
      .catch(() => {
        /* offline: leave the UI alone */
      })
      .finally(() => {
        mediaGuardBusy = false;
      });
  }

  function decorateRealTile(tile, ratio) {
    const output = realState.outputs[ratio];

    if (!output) {
      // no render yet: show the uploaded clip's first frame, cropped to this ratio
      const preview = realState.previews[ratio];
      if (!preview) return;
      const previewImg = $("img", tile);
      if (previewImg && preview.poster) {
        previewImg.onerror = handleMediaError;
        previewImg.src = `${preview.poster}?t=${Date.now()}`;
        previewImg.alt = `${ratio} 画幅素材封面预览`;
      }
      const previewRes = $(".format-preview__res", tile);
      if (previewRes) previewRes.textContent = `${preview.width} × ${preview.height}`;
      const previewBadge = $(".format-preview__badge", tile);
      if (previewBadge && preview.label) previewBadge.textContent = preview.label;
      const previewFrame = $(".format-preview__stage", tile);
      if (previewFrame) previewFrame.dataset.preview = "1";
      return;
    }

    const img = $("img", tile);
    if (img && output.poster) {
      img.onerror = handleMediaError;
      img.src = `${output.poster}?t=${Date.now()}`;
      img.alt = `${ratio} 画幅成片预览`;
    }

    const res = $(".format-preview__res", tile);
    if (res) res.textContent = `${output.width} × ${output.height}`;

    const badge = $(".format-preview__badge", tile);
    if (badge && output.label) badge.textContent = output.label;

    const stage = $(".format-preview__stage", tile);
    if (stage && output.url) {
      stage.dataset.video = output.url;
      stage.style.cursor = "pointer";
      stage.addEventListener("click", () => window.open(output.url, "_blank"));
    }

    const media = $(".frame-media", tile);
    if (media && output.url && !media.querySelector("video")) {
      const video = document.createElement("video");
      video.src = output.url;
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.setAttribute("muted", "");
      video.setAttribute("playsinline", "");
      // inserted before the grading layers so the look stays consistent
      media.insertBefore(video, $(".frame-grade", media) || null);

      tile.classList.add("has-video");

      const start = () => {
        video.classList.add("is-live");
        tile.classList.add("is-live");
        const started = video.play();
        if (started && typeof started.catch === "function") {
          started.catch(() => video.classList.remove("is-live"));
        }
      };
      const stop = () => {
        video.pause();
        video.classList.remove("is-live");
        tile.classList.remove("is-live");
        try {
          video.currentTime = 0;
        } catch (error) {
          /* media not ready yet */
        }
      };

      tile.addEventListener("mouseenter", start);
      tile.addEventListener("mouseleave", stop);
      tile.addEventListener("focusin", start);
      tile.addEventListener("focusout", stop);
    }

    const head = $(".format-preview__head", tile);
    if (head && output.url && !head.querySelector(".tile-download")) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tile-download";
      button.title = `下载 ${ratio} 成片`;
      button.textContent = "↓";
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        window.location.href = `${output.url}?download=1`;
      });
      head.appendChild(button);
    }
  }

  function startRealGeneration(ratios) {
    if (!realState.jobId) {
      showToast("请先上传一个视频文件");
      return;
    }
    if (!ratios.length) return;

    const jobId = realState.jobId;
    setBusy(true, "排队中…");
    fetch(`/api/jobs/${jobId}/render`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ratios: ratios, quality: realState.quality, track: realState.track }),
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data: data })))
      .then((result) => {
        if (!result.ok) {
          setBusy(false, defaultGenerateLabel());
          showToast(result.data.detail || "无法开始渲染");
          return;
        }
        if (jobId !== realState.jobId) return;
        realState.job = result.data;
        realState.outputs = {};
        pollJob(jobId);
      })
      .catch(() => {
        setBusy(false, defaultGenerateLabel());
        showToast("无法连接本地渲染服务");
      });
  }

  function pollJob(jobId) {
    window.clearTimeout(realState.pollTimer);
    if (!jobId || jobId !== realState.jobId) return;

    fetch(`/api/jobs/${jobId}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((job) => {
        if (jobId !== realState.jobId) return;      // a newer upload took over
        realState.job = job;
        (job.outputs || []).forEach((item) => {
          realState.outputs[item.ratio] = item;
        });

        const pct = Math.max(0, Math.min(100, job.progress || 0));
        syncRenderUi(job);

        if (job.status === "rendering" || job.status === "queued" || job.status === "uploaded") {
          extendGenerateLabel.textContent = job.status === "uploaded"
            ? "等待开始…"
            : `${job.stage || "渲染中"} · ${pct}%`;
          if (Object.keys(realState.outputs).length) renderExtendGallery();
          realState.pollTimer = window.setTimeout(() => pollJob(jobId), 900);
          return;
        }

        if (job.status === "done") {
          setBusy(false, defaultGenerateLabel());
          syncRenderUi(job);
          rememberJob(job.id);
          renderExtendGallery();
          syncRealThumbnails();
          updateRealReadyStatus(job);
          syncRealQualityChips();
          const count = (job.outputs || []).length;
          const coverage = typeof job.track_coverage === "number" ? job.track_coverage : null;
          if (job.track && coverage !== null && coverage > 0 && coverage < 0.6) {
            showToast(`已生成 ${count} 个画幅；主体识别覆盖率仅 ${Math.round(coverage * 100)}%，部分片段按中心裁切`);
          } else if (job.track && coverage !== null && coverage >= 0.6) {
            showToast(`已生成 ${count} 个画幅，主体跟随已生效（覆盖率 ${Math.round(coverage * 100)}%）`);
          } else {
            showToast(`已生成 ${count} 个画幅版本，点击预览画面可播放，底部可下载`);
          }
          return;
        }

        setBusy(false, defaultGenerateLabel());
        syncRenderUi(job);
        showToast(job.error ? `渲染失败：${job.error}` : (job.status === "cancelled" ? "已取消渲染" : "渲染已停止"));
      })
      .catch(() => {
        setBusy(false, defaultGenerateLabel());
        showToast("无法获取渲染进度");
      });
  }

  function syncRealThumbnails() {
    Object.keys(realState.outputs).concat(Object.keys(realState.previews)).forEach((ratio) => {
      if (!realState.outputs[ratio] && !realState.previews[ratio]) return;
      const entry = realState.outputs[ratio] || realState.previews[ratio];
      const option = $(`#view-extend .ratio-option[data-ratio="${ratio}"]`);
      if (!option) return;
      const img = $(".ratio-frame img", option);
      if (img && entry.poster) img.src = `${entry.poster}?t=${Date.now()}`;
    });
  }

  function syncRealQualityChips() {
    const values = Object.values(realState.outputs);
    if (!values.length) return;
    const main = realState.outputs["16:9"] || values[0];

    const chip = $("#view-extend .hd-chip");
    if (chip && main.label) chip.innerHTML = `${main.label} <em>ULTRA HD</em>`;

    const status = $$("#view-extend .render-status span");
    const tail = status[status.length - 1];
    if (tail && main.label) tail.textContent = `${main.label} · H.264`;
  }

  function updateRealReadyStatus(job) {
    const count = (job.outputs || []).length;
    if (extendReadyCount) extendReadyCount.textContent = `${count} / 5 画幅已生成`;
    if (extendDownloadLabel) extendDownloadLabel.textContent = `下载全部 ${count} 个版本`;
    const chip = document.querySelector("#downloadAllButton span:last-child");
    if (chip) chip.textContent = "ZIP";
  }

  if (downloadAllButton) {
    downloadAllButton.addEventListener("click", (event) => {
      const outputs = Object.values(realState.outputs);
      if (!outputs.length || !realState.jobId) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.location.href = `/api/jobs/${realState.jobId}/zip`;
      showToast(`正在打包 ${outputs.length} 个画幅（含封面与源素材）…`);
    }, true);
  }

  syncTranslateSource(null);
  syncSubtitlePanel();
  syncTranslateStatus();
  syncTranslateDownloadLabel();

  probeBackend().then(() => {
    if (realState.available) restoreLibrary();
  });
/* ------------------------------------------------------------- timeline editor */
  const tleEl = $("#timelineEditor");
  const tleVideo = $("#tleVideo");
  const tleRuler = $("#tleRuler");
  const tleTrack = $("#tleTrack");
  const tlePlayhead = $("#tlePlayhead");
  const tlePlaytime = $("#tlePlaytime");
  const tleInspector = $("#tleInspector");
  const tleStart = $("#tleStart");
  const tleEnd = $("#tleEnd");
  const tleLength = $("#tleLength");
  const tleMeta = $("#tleMeta");
  const tleCount = $("#tleCount");
  const tleStatus = $("#tleStatus");
  const tleApply = $("#tleApply");
  const tleEmpty = $("#tleEmpty");
  const tleDelete = $("#tleDelete");
  const tleReset = $("#tleReset");
  const tleCancel = $("#tleCancel");
  const tleShiftValue = $("#tleShiftValue");
  const tleAlignSource = $("#tleAlignSource");
  const tleSrcText = $("#tleSrcText");
  const tleTgtText = $("#tleTgtText");
  const tlePreviewCaption = $("#tlePreviewCaption");
  const tlePopover = $("#tlePopover");
  const tlePopoverTitle = $("#tlePopoverTitle");
  const tlePopoverClose = $("#tlePopoverClose");
  const timelineEditButton = $("#timelineEditButton");

  const TLE_MIN_LENGTH = 0.3;

  let tleCues = [];
  let tleOriginal = [];
  let tleSelected = -1;
  let tleDuration = 0;
  let tleLang = "en";
  let tleDrag = null;
  let tleBusy = false;
  let tleChanged = false;
  let tlePendingChanges = 0;
  let tleShift = 0;
  let tlePollTimer = 0;

  function tleMarkChanged(changed) {
    tleChanged = changed;
    if (tleApply) tleApply.classList.toggle("is-dirty", changed);
    if (!tleStatus) return;
    if (changed) {
      tleStatus.textContent = "有改动还没写进成片 —— 点右下角「保存并应用」才会写进成片";
    } else if (tleStatus.textContent.startsWith("有改动")) {
      tleStatus.textContent = "";
    }
  }

  const tleClamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const tleRound = (value) => Math.round(value * 100) / 100;

  function tleClock(seconds) {
    const value = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(value / 60);
    const rest = value - minutes * 60;
    return `${String(minutes).padStart(2, "0")}:${rest.toFixed(2).padStart(5, "0")}`;
  }

  function tleParse(raw) {
    const text = String(raw || "").trim().replace(",", ".");
    if (!text) return NaN;
    const parts = text.split(":");
    if (parts.length > 3) return NaN;
    let total = 0;
    for (const part of parts) {
      const value = Number(part);
      if (!Number.isFinite(value) || value < 0) return NaN;
      total = total * 60 + value;
    }
    return total;
  }

  function tleClockShort(seconds) {
    const value = Math.max(0, Math.round(Number(seconds) || 0));
    const minutes = Math.floor(value / 60);
    const rest = value % 60;
    return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  }

  function tlePlaceBlock(block, cue) {
    const duration = tleDuration || 1;
    const left = tleClamp((cue.start / duration) * 100, 0, 100);
    const width = tleClamp(((cue.end - cue.start) / duration) * 100, 0.35, Math.max(0.35, 100 - left));
    block.style.left = `${left}%`;
    block.style.width = `${width}%`;
  }

  function tleRender() {
    if (!tleTrack) return;
    const duration = tleDuration || 1;

    // a tick for every second, a labelled one every few seconds, whole minutes stand out
    const labelStep = duration > 600 ? 60 : duration > 240 ? 30 : duration > 90 ? 15 : duration > 40 ? 10 : 5;
    const minorStep = duration > 600 ? 30 : duration > 240 ? 5 : 1;
    const marks = [];
    for (let time = 0; time <= duration + 0.0001; time += minorStep) {
      const ratio = (time / duration) * 100;
      const whole = Math.round(time);
      const isMajor = whole % labelStep === 0;
      if (isMajor) {
        const minute = whole > 0 && whole % 60 === 0;
        marks.push(
          `<span class="tle__tick tle__tick--major${minute ? " is-minute" : ""}" style="left:${ratio}%">`
          + `<i></i><em>${tleClockShort(whole)}</em></span>`
        );
      } else {
        marks.push(`<span class="tle__tick tle__tick--minor" style="left:${ratio}%"><i></i></span>`);
      }
    }
    if (tleRuler) tleRuler.innerHTML = marks.join("");

    $$(".tle__cue", tleTrack).forEach((node) => node.remove());
    tleCues.forEach((cue, index) => {
      const block = document.createElement("div");
      block.className = "tle__cue" + (index === tleSelected ? " is-selected" : "");
      block.dataset.index = String(index);
      block.innerHTML = '<span class="tle__cue-time"></span><span class="tle__cue-text"></span>';
      const time = block.querySelector(".tle__cue-time");
      const text = block.querySelector(".tle__cue-text");
      if (time) time.textContent = tleClock(cue.start);
      if (text) text.textContent = cue.tgt || cue.src || "";
      tlePlaceBlock(block, cue);
      tleTrack.appendChild(block);
    });

    if (tleCount) tleCount.textContent = `${tleCues.length} 条`;
    if (tleEmpty) tleEmpty.hidden = tleCues.length > 0;
    tleSyncPlayhead();
    tleSyncPreview();
    if (tlePopover && !tlePopover.hidden) tlePlacePopover();
  }

  function tleSyncPlayhead() {
    if (!tlePlayhead) return;
    const duration = tleDuration || (tleVideo && tleVideo.duration) || 0;
    if (!duration) return;
    const seconds = tleVideo.currentTime || 0;
    const ratio = tleClamp(seconds / duration, 0, 1);
    tlePlayhead.style.left = `${ratio * 100}%`;

    if (tlePlaytime) {
      tlePlaytime.textContent = tleClock(seconds);
      const percent = ratio * 100;
      tlePlaytime.style.left = `${percent}%`;
      // keep the bubble inside the track at both ends
      tlePlaytime.style.transform = percent < 3 ? "translateX(0)"
        : percent > 97 ? "translateX(-100%)" : "translateX(-50%)";
    }
  }

  function tleCueAt(time) {
    for (const cue of tleCues) {
      if (time >= cue.start && time < cue.end) return cue;
    }
    return null;
  }

  /* the burned file still carries the old caption; this draws the edited one live */
  function tleSyncPreview() {
    if (!tlePreviewCaption || !tleVideo) return;
    const cue = tleCueAt(tleVideo.currentTime || 0);
    const text = cue ? (cue.tgt || "").trim() : "";
    if (!text) {
      tlePreviewCaption.hidden = true;
      return;
    }
    tlePreviewCaption.hidden = false;
    if (tlePreviewCaption.textContent !== text) tlePreviewCaption.textContent = text;
  }

  function tleOnTime() {
    tleSyncPlayhead();
    tleStylePreview();
    tleSyncPreview();
  }

  /* match the burn: size and margin are relative to a 1080-tall canvas */
  function tleStylePreview() {
    if (!tlePreviewCaption || !tleVideo) return;
    const height = tleVideo.clientHeight || 0;
    if (!height) return;
    const look = subtitleStyle || STYLE_DEFAULTS;
    const size = Math.max(10, Math.round(height * (Number(look.size) / 1080)));
    tlePreviewCaption.style.fontSize = `${size}px`;
    tlePreviewCaption.style.color = styleHex(look.color, "#FFFFFF");
    tlePreviewCaption.style.fontWeight = look.bold ? "800" : "700";
    tlePreviewCaption.style.maxWidth = "88%";

    const offset = Math.round(height * (Number(look.margin_v) / 1080));
    if (look.position === "top") {
      tlePreviewCaption.style.top = `${offset}px`;
      tlePreviewCaption.style.bottom = "";
      tlePreviewCaption.style.transform = "translateX(-50%)";
    } else if (look.position === "middle") {
      tlePreviewCaption.style.top = "50%";
      tlePreviewCaption.style.bottom = "";
      tlePreviewCaption.style.transform = "translate(-50%, -50%)";
    } else {
      tlePreviewCaption.style.top = "";
      tlePreviewCaption.style.bottom = `${offset}px`;
      tlePreviewCaption.style.transform = "translateX(-50%)";
    }

    const width = Math.max(0, Math.min(8, Number(look.outline) || 0));
    const outlineColor = styleHex(look.outline_color, "#101010");
    tlePreviewCaption.style.textShadow = width
      ? `${Array.from({ length: 8 }, (_, index) => {
          const angle = (Math.PI / 4) * index;
          return `${Math.round(Math.cos(angle) * width)}px ${Math.round(Math.sin(angle) * width)}px 0 ${outlineColor}`;
        }).join(", ")}, 0 3px 6px rgba(0,0,0,0.7)`
      : "0 2px 6px rgba(0,0,0,0.85)";
  }

  function tlePlacePopover() {
    if (!tlePopover || tlePopover.hidden) return;
    const block = tleTrack && tleTrack.querySelector(`.tle__cue[data-index="${tleSelected}"]`);
    if (!block) {
      tlePopover.hidden = true;
      return;
    }
    const rect = block.getBoundingClientRect();
    const width = tlePopover.offsetWidth || 340;
    const height = tlePopover.offsetHeight || 150;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));
    // sit under the cue first: that covers the inspector strip, never the video
    let top = rect.bottom + 10;
    if (top + height > window.innerHeight - 12) top = rect.top - height - 10;
    tlePopover.style.left = `${left}px`;
    tlePopover.style.top = `${Math.max(12, top)}px`;
  }

  function tleShowPopover() {
    if (!tlePopover) return;
    const cue = tleCues[tleSelected];
    if (!cue) {
      tlePopover.hidden = true;
      return;
    }
    if (tlePopoverTitle) tlePopoverTitle.textContent = `第 ${tleSelected + 1} 条 · ${tleClock(cue.start)}`;
    tlePopover.hidden = false;
    tlePlacePopover();
  }

  function tleSyncInspector() {
    const cue = tleCues[tleSelected];
    if (tleInspector) tleInspector.hidden = !cue;
    if (!cue) return;
    if (tleStart) tleStart.value = tleClock(cue.start);
    if (tleEnd) tleEnd.value = tleClock(cue.end);
    if (tleLength) tleLength.value = (cue.end - cue.start).toFixed(2);
    if (tlePopoverTitle) tlePopoverTitle.textContent = `第 ${tleSelected + 1} 条 · ${tleClock(cue.start)}`;
    // never overwrite the field that has focus: the user is typing in it
    if (tleSrcText && document.activeElement !== tleSrcText) tleSrcText.value = cue.src || "";
    if (tleTgtText && document.activeElement !== tleTgtText) tleTgtText.value = cue.tgt || "";
  }

  function tleSelect(index) {
    tleSelected = index;
    $$(".tle__cue", tleTrack).forEach((node) => {
      node.classList.toggle("is-selected", Number(node.dataset.index) === index);
    });
    const cue = tleCues[index];
    if (cue && tleVideo) {
      try {
        tleVideo.currentTime = cue.start;        // jump there so the live preview shows it
      } catch (error) {
        /* metadata not loaded yet */
      }
    }
    tleSyncInspector();
    tleShowPopover();
    tleSyncPreview();
  }

  function tleCommitInputs() {
    const cue = tleCues[tleSelected];
    if (!cue) return;
    const start = tleParse(tleStart && tleStart.value);
    const end = tleParse(tleEnd && tleEnd.value);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      showToast("时间要用 mm:ss.cc，且结束必须晚于开始");
      tleSyncInspector();
      return;
    }
    const limit = Math.max(TLE_MIN_LENGTH, tleDuration || end);
    cue.start = tleRound(tleClamp(start, 0, Math.max(0, limit - TLE_MIN_LENGTH)));
    cue.end = tleRound(tleClamp(end, cue.start + TLE_MIN_LENGTH, Math.max(cue.start + TLE_MIN_LENGTH, limit)));
    tleRender();
    tleSyncInspector();
    tleMarkChanged(true);
  }

  function tleEditText(field, value) {
    const cue = tleCues[tleSelected];
    if (!cue) return;
    cue[field] = value;
    if (tleTrack) {
      const block = tleTrack.querySelector(`.tle__cue[data-index="${tleSelected}"]`);
      const label = block && block.querySelector(".tle__cue-text");
      if (label) label.textContent = cue.tgt || cue.src || "";
    }
    tleSyncPreview();
    tleMarkChanged(true);
  }

  function tleCommitDuration() {
    const cue = tleCues[tleSelected];
    if (!cue || !tleLength) return;
    const value = Number(String(tleLength.value).replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(value) || value <= 0) {
      tleSyncInspector();
      return;
    }
    const ceiling = Math.max(TLE_MIN_LENGTH, (tleDuration || cue.end) - cue.start);
    cue.end = tleRound(cue.start + tleClamp(value, TLE_MIN_LENGTH, ceiling));
    tleRender();
    tleSyncInspector();
    tleSyncPreview();
    tleMarkChanged(true);
  }

  function tleNudge(delta) {
    const cue = tleCues[tleSelected];
    if (!cue) return;
    const length = cue.end - cue.start;
    const start = tleClamp(cue.start + delta, 0, Math.max(0, (tleDuration || 0) - length));
    cue.start = tleRound(start);
    cue.end = tleRound(start + length);
    tleRender();
    tleSyncInspector();
    if (tleVideo) tleVideo.currentTime = cue.start;
    tleMarkChanged(true);
  }

  /* move every cue together: the fastest way to fix a constant offset against
     subtitles that are already burned into the footage */
  function tleShiftAll(delta) {
    if (!tleCues.length || !delta) return;
    const earliest = Math.min(...tleCues.map((cue) => cue.start));
    const latest = Math.max(...tleCues.map((cue) => cue.end));
    let allowed = delta;
    if (delta < 0) allowed = Math.max(delta, -earliest);
    else if (tleDuration) allowed = Math.min(delta, Math.max(0, tleDuration - latest));
    if (!allowed) return;

    tleCues.forEach((cue) => {
      cue.start = tleRound(cue.start + allowed);
      cue.end = tleRound(cue.end + allowed);
    });
    tleShift = tleRound(tleShift + allowed);
    if (tleShiftValue) {
      tleShiftValue.textContent = `${tleShift > 0 ? "+" : ""}${tleShift.toFixed(2)}s`;
    }
    tleRender();
    tleSyncInspector();
    tleSyncPreview();
    tleMarkChanged(true);
  }

  function tleOpen(focusIndex) {
    if (!realState.jobId) {
      showToast("请先在「视频延展」上传素材");
      return;
    }
    const lang = state.activeLanguage;
    const info = realState.i18n.langs[lang];
    const lines = (info && info.status === "done" && info.lines) || [];
    if (!lines.length) {
      showToast("这个语言还没有字幕轨，先生成一次译本再来编辑");
      return;
    }

    tleLang = lang;
    const probe = (realState.job && realState.job.probe) || {};
    const fallback = lines.reduce((max, line) => Math.max(max, Number(line.end) || 0), 0);
    tleDuration = Math.max(0.5, Number(probe.duration) || fallback || 0);

    tleCues = lines.map((line, index) => ({
      index: index,
      start: Number(line.start) || 0,
      end: Number(line.end) || 0,
      src: line.src || "",
      tgt: line.tgt || "",
    }));
    tleOriginal = tleCues.map((cue) => ({ ...cue }));
    tleSelected = tleCues.length ? 0 : -1;
    tleShift = 0;
    if (tleShiftValue) tleShiftValue.textContent = "0.00s";
    if (typeof focusIndex === "number" && tleCues[focusIndex]) tleSelected = focusIndex;

    const data = languageData[lang] || {};
    if (tleMeta) tleMeta.textContent = `${data.name || lang} · 片长 ${tleClock(tleDuration)}`;
    if (tleStatus) tleStatus.textContent = "";
    tleMarkChanged(false);
    if (tleApply) {
      tleApply.disabled = false;
      tleApply.textContent = "保存并应用";
    }
    if (tleAlignSource) {
      tleAlignSource.disabled = false;
      tleAlignSource.textContent = "自动对齐原片";
    }

    if (tleVideo) {
      // preview the CLEAN upload, not the burned version: the old captions are
      // pixels in out.mp4 and would sit underneath the edited ones
      const previewSrc = (realState.job && realState.job.source) || `/media/${realState.jobId}/source.mp4`;
      tleVideo.src = `${previewSrc}?t=${Date.now()}`;
      try {
        tleVideo.currentTime = tleCues[0] ? tleCues[0].start : 0;
      } catch (error) {
        /* the seek is a nicety; metadata may not be loaded yet */
      }
    }

    if (tleEl) tleEl.hidden = false;
    tleRender();
    tleSyncInspector();
    tleShowPopover();
    if (typeof focusIndex === "number" && tleTgtText) {
      // opened from a subtitle line: put the cursor in the translation box
      window.setTimeout(() => {
        tleTgtText.focus();
        tleTgtText.select();
      }, 60);
    }
  }

  function tleClose(force) {
    if (tleBusy) return;
    if (!force && tleChanged
        && !window.confirm("还有改动没有保存，关闭后这些改动会丢失。确定关闭？")) return;
    tleMarkChanged(false);
    if (tleEl) tleEl.hidden = true;
    if (tlePopover) tlePopover.hidden = true;
    if (tlePreviewCaption) tlePreviewCaption.hidden = true;
    window.clearTimeout(tlePollTimer);
    if (tleVideo) {
      tleVideo.pause();
      tleVideo.removeAttribute("src");
      try {
        tleVideo.load();
      } catch (error) {
        /* nothing to release */
      }
    }
    // the edits lived only in memory: reopening reads the saved job again
    tleCues = [];
    tleOriginal = [];
    tleSelected = -1;
  }

  function tlePollRender(jobId) {
    fetch(`/api/jobs/${jobId}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((job) => {
        if (jobId !== realState.jobId) return;

        const status = job.i18n_status || "idle";
        realState.i18n.status = status;
        realState.i18n.progress = job.i18n_progress || 0;
        realState.i18n.stage = job.i18n_stage || "";
        realState.i18n.langs = {};
        (job.translations || []).forEach((item) => {
          realState.i18n.langs[item.lang] = item;
        });

        if (status === "running") {
          if (tleStatus) tleStatus.textContent = `${job.i18n_stage || "渲染中"} · ${job.i18n_progress || 0}%`;
          tlePollTimer = window.setTimeout(() => tlePollRender(jobId), 1500);
          return;
        }

        tleBusy = false;
        if (tleApply) {
          tleApply.disabled = false;
          tleApply.textContent = "保存并应用";
        }
        if (tleAlignSource) {
          tleAlignSource.disabled = false;
          tleAlignSource.textContent = "自动对齐原片";
        }

        const info = realState.i18n.langs[tleLang];
        if (status === "done" && info && info.status === "done") {
          const lines = info.lines || [];
          tleCues = lines.map((line, index) => ({
            index: index,
            start: Number(line.start) || 0,
            end: Number(line.end) || 0,
            src: line.src || "",
            tgt: line.tgt || "",
          }));
          tleOriginal = tleCues.map((cue) => ({ ...cue }));
          tleSelected = Math.min(tleSelected, tleCues.length - 1);

          if (tleVideo) {
            const at = tleVideo.currentTime || 0;
            const previewSrc = (realState.job && realState.job.source) || `/media/${realState.jobId}/source.mp4`;
            tleVideo.src = `${previewSrc}?t=${Date.now()}`;
            try {
              tleVideo.currentTime = at;
            } catch (error) {
              /* seek after metadata if it fails here */
            }
          }
          tleRender();
          tleSyncInspector();
          renderLanguageGallery();
          syncSubtitlePanel();
          tleMarkChanged(false);
          if (tleStatus) tleStatus.textContent = "已保存，成片与字幕都重新生成了";
          showToast(tlePendingChanges
            ? `已保存：${tlePendingChanges} 条改动已写进成片（可拖到对应时间核对）`
            : "已保存：没有改动，成片按原样保留");
          window.setTimeout(() => tleClose(true), 600);
        } else {
          if (tleStatus) tleStatus.textContent = job.i18n_error || "渲染失败";
          showToast(job.i18n_error ? `重新渲染失败：${job.i18n_error}` : "重新渲染未完成");
        }
      })
      .catch(() => {
        tleBusy = false;
        if (tleApply) {
          tleApply.disabled = false;
          tleApply.textContent = "保存并应用";
        }
        if (tleAlignSource) {
          tleAlignSource.disabled = false;
          tleAlignSource.textContent = "自动对齐原片";
        }
        showToast("无法获取渲染进度");
      });
  }

  function tleApplyNow() {
    if (tleBusy || !realState.jobId) return;
    if (!tleCues.length) {
      showToast("没有可应用的字幕");
      return;
    }
    const jobId = realState.jobId;
    // remember how much actually changed, so the saved toast can say it
    const changed = tleCues.filter((cue) => {
      const before = tleOriginal.find((item) => item.index === cue.index);
      if (!before) return true;
      return before.start !== cue.start || before.end !== cue.end
        || (before.src || "") !== (cue.src || "") || (before.tgt || "") !== (cue.tgt || "");
    }).length;
    tlePendingChanges = changed;
    tleBusy = true;
    if (tleApply) {
      tleApply.disabled = true;
      tleApply.textContent = "重新渲染中…";
    }
    if (tleStatus) tleStatus.textContent = "正在按新时间重排字幕并重烧视频…";

    fetch(`/api/jobs/${jobId}/timeline`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        // no "languages": the timeline is shared, so every finished language is
        // re-burned. "language" says whose wording the tgt fields replace.
        language: tleLang,
        cues: tleCues.map((cue) => ({
          index: cue.index,
          start: cue.start,
          end: cue.end,
          src: cue.src || "",
          tgt: cue.tgt || "",
        })),
      }),
    })
      .then((response) => response.json().then((data) => ({ ok: response.ok, data: data })))
      .then((result) => {
        if (!result.ok) {
          tleBusy = false;
          if (tleApply) {
            tleApply.disabled = false;
            tleApply.textContent = "保存并应用";
          }
          if (tleStatus) tleStatus.textContent = "";
          showToast(result.data.detail || "无法应用时间轴");
          return;
        }
        tlePollRender(jobId);
      })
      .catch(() => {
        tleBusy = false;
        if (tleApply) {
          tleApply.disabled = false;
          tleApply.textContent = "保存并应用";
        }
        if (tleAlignSource) {
          tleAlignSource.disabled = false;
          tleAlignSource.textContent = "自动对齐原片";
        }
        if (tleStatus) tleStatus.textContent = "";
        showToast("无法连接本地渲染服务");
      });
  }

  if (timelineEditButton) {
    timelineEditButton.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        tleOpen();
      },
      true
    );
  }

  if (tleEl) {
    $$("[data-tle-close]", tleEl).forEach((node) => {
      node.addEventListener("click", (event) => {
        event.preventDefault();
        tleClose();
      });
    });

    tleEl.addEventListener("pointerdown", (event) => event.stopPropagation());
  }

  // a subtitle line in the track opens the editor on that cue
  if (subtitleLines) {
    subtitleLines.addEventListener("click", (event) => {
      const row = event.target.closest(".subtitle-line[data-cue]");
      if (!row) return;
      event.preventDefault();
      const index = Number(row.dataset.cue);
      if (tleEl && !tleEl.hidden) {
        tleSelect(index);
        return;
      }
      tleOpen(index);
    });
  }

  if (tleStart) tleStart.addEventListener("change", tleCommitInputs);
  if (tleEnd) tleEnd.addEventListener("change", tleCommitInputs);
  if (tleSrcText) tleSrcText.addEventListener("input", () => tleEditText("src", tleSrcText.value));
  if (tleTgtText) tleTgtText.addEventListener("input", () => tleEditText("tgt", tleTgtText.value));
  if (tleLength) tleLength.addEventListener("change", tleCommitDuration);

  if (tleReset) {
    tleReset.addEventListener("click", () => {
      tleCues = tleOriginal.map((cue) => ({ ...cue }));
      tleSelected = Math.min(Math.max(tleSelected, 0), Math.max(0, tleCues.length - 1));
      tleRender();
      tleSyncInspector();
      tleMarkChanged(false);
      if (tleStatus) tleStatus.textContent = "已回到打开编辑器时的样子（还没保存）";
    });
  }

  if (tleCancel) {
    // cancel means exactly that: nothing is written, the saved version stays as it was
    tleCancel.addEventListener("click", () => tleClose(true));
  }

  if (tlePopoverClose) {
    tlePopoverClose.addEventListener("click", () => {
      if (tlePopover) tlePopover.hidden = true;
    });
  }

  if (tleDelete) {
    tleDelete.addEventListener("click", () => {
      if (tleSelected < 0) return;
      tleCues.splice(tleSelected, 1);
      tleSelected = Math.min(tleSelected, tleCues.length - 1);
      tleRender();
      tleSyncInspector();
      tleMarkChanged(true);
    });
  }

  if (tleEl) {
    $$("[data-nudge]", tleEl).forEach((button) => {
      button.addEventListener("click", () => {
        tleNudge(Number(button.dataset.nudge) || 0);
      });
    });
    $$("[data-shift]", tleEl).forEach((button) => {
      button.addEventListener("click", () => {
        tleShiftAll(Number(button.dataset.shift) || 0);
      });
    });
  }

  if (tleApply) tleApply.addEventListener("click", tleApplyNow);

  /* auto-align: ask the server to line the cues up with the footage's own captions */
  function alignToSource() {
    if (tleBusy) return;
    if (!realState.jobId) return;
    const job = realState.job || {};
    if (job.burned_subtitles !== true) {
      showToast("这条素材没有检测到自带字幕，自动对齐用不上");
      return;
    }
    tleBusy = true;
    if (tleAlignSource) {
      tleAlignSource.disabled = true;
      tleAlignSource.textContent = "采样中…";
    }
    if (tleStatus) tleStatus.textContent = "正在采样原片字幕并计算偏移（约 30 秒）…";
    fetch(`/api/jobs/${realState.jobId}/align-source`, { method: "POST" })
      .then((response) => response.json().then((data) => ({ ok: response.ok, data })))
      .then((result) => {
        if (!result.ok) {
          tleBusy = false;
          if (tleAlignSource) {
            tleAlignSource.disabled = false;
            tleAlignSource.textContent = "自动对齐原片";
          }
          if (tleStatus) tleStatus.textContent = "";
          showToast(result.data.detail || "无法自动对齐");
          return;
        }
        if (tleAlignSource) tleAlignSource.textContent = "对齐中…";
        tlePollRender(realState.jobId);
      })
      .catch(() => {
        tleBusy = false;
        if (tleAlignSource) {
          tleAlignSource.disabled = false;
          tleAlignSource.textContent = "自动对齐原片";
        }
        showToast("无法连接本地渲染服务");
      });
  }

  if (tleAlignSource) tleAlignSource.addEventListener("click", alignToSource);

  if (tleTrack) {
    tleTrack.addEventListener("pointerdown", (event) => {
      if (tleBusy) return;
      const block = event.target.closest(".tle__cue");
      const rect = tleTrack.getBoundingClientRect();
      if (!block) {
        const ratio = tleClamp((event.clientX - rect.left) / (rect.width || 1), 0, 1);
        if (tleVideo && tleDuration) tleVideo.currentTime = ratio * tleDuration;
        tleSyncPlayhead();
        return;
      }
      const index = Number(block.dataset.index);
      tleSelect(index);
      const own = block.getBoundingClientRect();
      const offset = event.clientX - own.left;
      const mode = offset <= 9 ? "left" : offset >= own.width - 9 ? "right" : "move";
      tleDrag = { index: index, mode: mode, startX: event.clientX, block: block, base: { ...tleCues[index] } };
      try {
        block.setPointerCapture(event.pointerId);
      } catch (error) {
        /* capture is a nicety; pointermove on the track still fires */
      }
      block.style.cursor = mode === "move" ? "grabbing" : "ew-resize";
      event.preventDefault();
    });

    tleTrack.addEventListener("pointermove", (event) => {
      if (!tleDrag) return;
      const width = tleTrack.clientWidth || 1;
      const delta = ((event.clientX - tleDrag.startX) / width) * (tleDuration || 0);
      const cue = tleCues[tleDrag.index];
      const base = tleDrag.base;
      if (!cue) return;

      if (tleDrag.mode === "move") {
        const length = base.end - base.start;
        const start = tleClamp(base.start + delta, 0, Math.max(0, (tleDuration || 0) - length));
        cue.start = tleRound(start);
        cue.end = tleRound(start + length);
      } else if (tleDrag.mode === "left") {
        cue.start = tleRound(tleClamp(base.start + delta, 0, base.end - TLE_MIN_LENGTH));
      } else {
        const ceiling = Math.max(base.start + TLE_MIN_LENGTH, tleDuration || base.end);
        cue.end = tleRound(tleClamp(base.end + delta, base.start + TLE_MIN_LENGTH, ceiling));
      }

      tlePlaceBlock(tleDrag.block, cue);
      const stamp = tleDrag.block.querySelector(".tle__cue-time");
      if (stamp) stamp.textContent = tleClock(cue.start);
      tleSyncInspector();
      tleSyncPreview();
    });
  }

  window.addEventListener("pointerup", () => {
    if (!tleDrag) return;
    if (tleDrag.block) tleDrag.block.style.cursor = "";
    tleDrag = null;
    tleRender();
    tleMarkChanged(true);
  });

  if (tleVideo) {
    tleVideo.addEventListener("timeupdate", tleOnTime);
    tleVideo.addEventListener("seeking", tleOnTime);
    tleVideo.addEventListener("seeked", tleOnTime);
    tleVideo.addEventListener("loadedmetadata", tleOnTime);
  }

  // a playhead you can grab and drag to scrub
  let tleScrub = false;

  function tleScrubTo(clientX) {
    if (!tleTrack) return;
    const rect = tleTrack.getBoundingClientRect();
    const ratio = tleClamp((clientX - rect.left) / (rect.width || 1), 0, 1);
    if (tleVideo && tleDuration) {
      try {
        tleVideo.currentTime = ratio * tleDuration;
      } catch (error) {
        /* metadata not loaded yet */
      }
    }
    tleOnTime();
  }

  if (tlePlayhead && tleTrack) {
    tlePlayhead.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      tleScrub = true;
      try {
        tlePlayhead.setPointerCapture(event.pointerId);
      } catch (error) {
        /* capture is a nicety */
      }
      tleScrubTo(event.clientX);
    });
    tlePlayhead.addEventListener("pointermove", (event) => {
      if (!tleScrub) return;
      event.preventDefault();
      tleScrubTo(event.clientX);
    });
    tlePlayhead.addEventListener("pointerup", () => {
      tleScrub = false;
    });
    tlePlayhead.addEventListener("pointercancel", () => {
      tleScrub = false;
    });
  }

  window.addEventListener("resize", () => tlePlacePopover());
  window.addEventListener("scroll", () => tlePlacePopover(), true);

  window.addEventListener("keydown", (event) => {
    if (!tleEl || tleEl.hidden || tleBusy) return;
    if (event.key === "Escape") {
      tleClose();
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const tag = (event.target && event.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "VIDEO") return;
    if (!tleCues[tleSelected]) return;
    event.preventDefault();
    tleNudge(event.key === "ArrowLeft" ? -(event.shiftKey ? 0.1 : 0.01) : event.shiftKey ? 0.1 : 0.01);
  });
/* ------------------------------------------------------------ subtitle style */
  const STYLE_DEFAULTS = {
    size: 54,
    bold: false,
    color: "#FFFFFF",
    outline_color: "#101010",
    outline: 3,
    position: "bottom",
    margin_v: 64,
  };

  let subtitleStyle = { ...STYLE_DEFAULTS };
  let styleDirty = false;
  let styleBusy = false;
  let stylePollTimer = 0;

  const styleSize = $("#styleSize");
  const styleSizeValue = $("#styleSizeValue");
  const styleOutline = $("#styleOutline");
  const styleOutlineValue = $("#styleOutlineValue");
  const styleColor = $("#styleColor");
  const styleOutlineColor = $("#styleOutlineColor");
  const styleBold = $("#styleBold");
  const stylePreviewText = $("#stylePreviewText");
  const styleStage = stylePreviewText ? stylePreviewText.parentElement : null;
  const styleApply = $("#styleApply");
  const styleReset = $("#styleReset");
  const styleHint = $("#styleHint");
  const stylePositionButtons = $$(".style-positions [data-position]");
  const stylePresets = $("#stylePresets");
  const styleBox = $("#styleBox");
  const styleBoxColor = $("#styleBoxColor");
  const styleBoxColorWrap = $("#styleBoxColorWrap");
  const styleScope = $("#styleScope");
  const styleBilingualButtons = $$(".style-controls [data-bilingual]");
  const styleDetect = $("#styleDetect");

  const STYLE_PRESETS = {
    default: {
      size: 54, bold: false, color: "#FFFFFF", outline_color: "#101010", outline: 3,
      position: "bottom", margin_v: 64, box: false,
    },
    brand: {
      size: 58, bold: true, color: "#A5EB38", outline_color: "#0B1A11", outline: 3,
      position: "bottom", margin_v: 72, box: false,
    },
    boxed: {
      size: 52, bold: false, color: "#FFFFFF", outline_color: "#101010", outline: 2,
      position: "bottom", margin_v: 72, box: true, box_color: "#000000", box_pad: 12, box_alpha: 28,
    },
    impact: {
      size: 88, bold: true, color: "#FFD400", outline_color: "#000000", outline: 6,
      position: "middle", margin_v: 0, box: false,
    },
  };

  const styleHex = (value, fallback) =>
    /^#[0-9a-fA-F]{6}$/.test(String(value || "").trim()) ? String(value).trim() : fallback;

  function hexToRgba(hex, alpha) {
    const text = styleHex(hex, "#000000").replace("#", "");
    const red = parseInt(text.slice(0, 2), 16);
    const green = parseInt(text.slice(2, 4), 16);
    const blue = parseInt(text.slice(4, 6), 16);
    return `rgba(${red}, ${green}, ${blue}, ${Math.max(0, Math.min(1, alpha)).toFixed(2)})`;
  }

  function currentStyleScope() {
    return styleScope ? styleScope.value : "";
  }

  /* the panel edits one scope at a time: all languages, or a single one */
  function styleForScope(scope) {
    const job = realState.job || {};
    const byLang = (job.subtitle_style_by_lang || {})[scope];
    return { ...STYLE_DEFAULTS, ...(scope && byLang ? byLang : job.subtitle_style || {}) };
  }

  function refreshStyleScope() {
    if (!styleScope) return;
    const keep = styleScope.value;
    styleScope.replaceChildren();
    const all = document.createElement("option");
    all.value = "";
    all.textContent = "全部语言";
    styleScope.appendChild(all);

    Object.keys(realState.i18n.langs || {}).forEach((lang) => {
      const info = realState.i18n.langs[lang];
      if (!info || info.status !== "done") return;
      const option = document.createElement("option");
      option.value = lang;
      option.textContent = info.label || (languageData[lang] || {}).name || lang;
      styleScope.appendChild(option);
    });

    if (Array.from(styleScope.options).some((option) => option.value === keep)) {
      styleScope.value = keep;
    }
  }

  function loadStyleForScope() {
    subtitleStyle = styleForScope(currentStyleScope());
    styleDirty = false;
    syncStyleControls();
  }

  function renderStylePreview() {
    if (!stylePreviewText) return;
    const look = subtitleStyle;

    stylePreviewText.style.fontSize = `${Math.max(9, Math.round(Number(look.size) * 0.38))}px`;
    stylePreviewText.style.fontWeight = look.bold ? "800" : "600";
    stylePreviewText.style.color = styleHex(look.color, "#FFFFFF");

    const width = Math.max(0, Math.min(8, Number(look.outline) || 0));
    const outlineColor = styleHex(look.outline_color, "#101010");
    if (width) {
      const ring = Array.from({ length: 8 }, (_, index) => {
        const angle = (Math.PI / 4) * index;
        const dx = Math.round(Math.cos(angle) * width);
        const dy = Math.round(Math.sin(angle) * width);
        return `${dx}px ${dy}px 0 ${outlineColor}`;
      }).join(", ");
      stylePreviewText.style.textShadow = `${ring}, 0 3px 8px rgba(0,0,0,0.7)`;
    } else {
      stylePreviewText.style.textShadow = "0 2px 6px rgba(0,0,0,0.6)";
    }

    if (styleStage) {
      styleStage.style.alignItems = look.position === "top" ? "flex-start"
        : look.position === "middle" ? "center" : "flex-end";
    }
    if (look.box) {
      const boxColor = styleHex(look.box_color, "#000000");
      const alpha = Math.max(0, Math.min(100, Number(look.box_alpha) || 0)) / 100;
      stylePreviewText.style.background = hexToRgba(boxColor, 1 - alpha);
      stylePreviewText.style.padding = "2px 8px";
      stylePreviewText.style.borderRadius = "4px";
    } else {
      stylePreviewText.style.background = "transparent";
      stylePreviewText.style.padding = "";
      stylePreviewText.style.borderRadius = "";
    }
    if (styleBox) {
      styleBox.classList.toggle("is-on", Boolean(look.box));
      styleBox.setAttribute("aria-pressed", String(Boolean(look.box)));
    }
    if (styleBoxColorWrap) styleBoxColorWrap.hidden = !look.box;
    if (styleBoxColor) styleBoxColor.value = styleHex(look.box_color, "#000000").toLowerCase();
    if (styleSizeValue) styleSizeValue.textContent = String(look.size);
    if (styleOutlineValue) styleOutlineValue.textContent = String(look.outline);
    stylePositionButtons.forEach((button) => {
      button.classList.toggle("is-active", button.dataset.position === look.position);
    });
    styleBilingualButtons.forEach((button) => {
      button.classList.toggle("is-active", button.dataset.bilingual === (look.bilingual || "auto"));
    });
    renderStyleDetect();
    if (styleBold) {
      styleBold.classList.toggle("is-on", Boolean(look.bold));
      styleBold.setAttribute("aria-pressed", String(Boolean(look.bold)));
    }
  }

  function syncStyleControls() {
    if (styleSize) styleSize.value = String(subtitleStyle.size);
    if (styleOutline) styleOutline.value = String(subtitleStyle.outline);
    if (styleColor) styleColor.value = styleHex(subtitleStyle.color, "#FFFFFF").toLowerCase();
    if (styleOutlineColor) {
      styleOutlineColor.value = styleHex(subtitleStyle.outline_color, "#101010").toLowerCase();
    }
    // a saved style may match no preset: do not claim one is active
    if (stylePresets) {
      $$("[data-preset]", stylePresets).forEach((node) => node.classList.remove("is-on"));
    }
    renderStylePreview();
  }

  /* called from applyJob: a job carries its own saved style */
  function syncStyleFromJob(job) {
    const raw = job && job.subtitle_style;
    subtitleStyle = { ...STYLE_DEFAULTS };
    if (raw && typeof raw === "object") {
      Object.keys(STYLE_DEFAULTS).forEach((key) => {
        if (raw[key] !== undefined) subtitleStyle[key] = raw[key];
      });
    }
    styleDirty = false;
    if (styleHint) styleHint.textContent = "改完点右侧按钮，全部已完成语言会按新样式重烧";
    refreshStyleScope();
    loadStyleForScope();
  }

  /* what the detector found, and what the current mode will actually burn */
  function renderStyleDetect() {
    if (!styleDetect) return;
    const job = realState.job || {};
    const burned = job.burned_subtitles;
    const mode = subtitleStyle.bilingual || "auto";
    styleDetect.classList.toggle("is-present", burned === true);
    styleDetect.classList.toggle("is-absent", burned === false);

    let text;
    if (burned === true) {
      text = "检测：原片自带字幕 → 自动模式只烧译文，避免叠字";
    } else if (burned === false) {
      text = "检测：原片没有字幕 → 自动模式烧「原文 + 译文」两行";
    } else {
      text = "检测：还没检测过（生成译本或应用样式时会自动检测）";
    }
    if (mode === "on") text = "已强制烧「原文 + 译文」（原片若自带字幕会叠字）";
    if (mode === "off") text = "已强制只烧译文";
    styleDetect.textContent = text;
  }

  function markStyleDirty() {
    styleDirty = true;
    if (stylePresets) {
      $$("[data-preset]", stylePresets).forEach((node) => node.classList.remove("is-on"));
    }
    if (styleHint) styleHint.textContent = "有改动还没应用 —— 点「应用字幕样式」才会重烧成片";
  }

  function pollStyle(jobId) {
    fetch(`/api/jobs/${jobId}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((job) => {
        if (jobId !== realState.jobId) return;
        const status = job.i18n_status || "idle";
        realState.i18n.status = status;
        realState.i18n.progress = job.i18n_progress || 0;
        realState.i18n.stage = job.i18n_stage || "";
        realState.i18n.langs = {};
        (job.translations || []).forEach((item) => {
          realState.i18n.langs[item.lang] = item;
        });
        realState.job = job;              // keep per-language style overrides current

        if (status === "running") {
          if (styleApply) {
            styleApply.textContent = `${job.i18n_stage || "重烧中"} ${job.i18n_progress || 0}%`;
          }
          stylePollTimer = window.setTimeout(() => pollStyle(jobId), 1500);
          return;
        }

        styleBusy = false;
        if (styleApply) {
          styleApply.disabled = false;
          styleApply.textContent = "应用字幕样式";
        }
        renderLanguageGallery();
        syncSubtitlePanel();
        refreshStyleScope();
        if (status === "done") {
          styleDirty = false;
          if (styleHint) styleHint.textContent = "已应用，成片按新样式重烧完成";
          showToast("字幕样式已应用，成片已按新样式重烧");
        } else {
          showToast(job.i18n_error ? `重烧失败：${job.i18n_error}` : "重烧未完成");
        }
      })
      .catch(() => {
        styleBusy = false;
        if (styleApply) {
          styleApply.disabled = false;
          styleApply.textContent = "应用字幕样式";
        }
        showToast("无法获取重烧进度");
      });
  }

  function applyStyle() {
    if (styleBusy) return;
    if (!realState.jobId) {
      showToast("请先上传素材");
      return;
    }
    const done = Object.values(realState.i18n.langs).filter((item) => item.status === "done");
    if (!done.length) {
      showToast("先生成一次译本，再调字幕样式");
      return;
    }
    styleBusy = true;
    if (styleApply) {
      styleApply.disabled = true;
      styleApply.textContent = "重烧中…";
    }
    fetch(`/api/jobs/${realState.jobId}/style`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadStyleRequest()),
    })
      .then((response) => response.json().then((data) => ({ ok: response.ok, data })))
      .then((result) => {
        if (!result.ok) {
          styleBusy = false;
          if (styleApply) {
            styleApply.disabled = false;
            styleApply.textContent = "应用字幕样式";
          }
          showToast(result.data.detail || "无法应用字幕样式");
          return;
        }
        pollStyle(realState.jobId);
      })
      .catch(() => {
        styleBusy = false;
        if (styleApply) {
          styleApply.disabled = false;
          styleApply.textContent = "应用字幕样式";
        }
        showToast("无法连接本地渲染服务");
      });
  }

  if (styleSize) {
    styleSize.addEventListener("input", () => {
      subtitleStyle.size = Number(styleSize.value);
      renderStylePreview();
      markStyleDirty();
    });
  }
  if (styleOutline) {
    styleOutline.addEventListener("input", () => {
      subtitleStyle.outline = Number(styleOutline.value);
      renderStylePreview();
      markStyleDirty();
    });
  }
  if (styleColor) {
    styleColor.addEventListener("input", () => {
      subtitleStyle.color = styleColor.value.toUpperCase();
      renderStylePreview();
      markStyleDirty();
    });
  }
  if (styleOutlineColor) {
    styleOutlineColor.addEventListener("input", () => {
      subtitleStyle.outline_color = styleOutlineColor.value.toUpperCase();
      renderStylePreview();
      markStyleDirty();
    });
  }
  if (styleBold) {
    styleBold.addEventListener("click", () => {
      subtitleStyle.bold = !subtitleStyle.bold;
      renderStylePreview();
      markStyleDirty();
    });
  }
  stylePositionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      subtitleStyle.position = button.dataset.position;
      renderStylePreview();
      markStyleDirty();
    });
  });
  styleBilingualButtons.forEach((button) => {
    button.addEventListener("click", () => {
      subtitleStyle.bilingual = button.dataset.bilingual;
      renderStylePreview();
      markStyleDirty();
    });
  });
  if (styleReset) {
    styleReset.addEventListener("click", () => {
      subtitleStyle = { ...STYLE_DEFAULTS };
      syncStyleControls();
      markStyleDirty();
      if (styleHint) styleHint.textContent = "已恢复默认，点「应用字幕样式」后生效";
    });
  }
  if (styleApply) styleApply.addEventListener("click", applyStyle);

  function payloadStyleRequest() {
    const payload = { style: subtitleStyle };
    const scope = currentStyleScope();
    if (scope) payload.language = scope;   // absent = every finished version
    return payload;
  }

  if (stylePresets) {
    stylePresets.addEventListener("click", (event) => {
      const button = event.target.closest("[data-preset]");
      if (!button) return;
      const preset = STYLE_PRESETS[button.dataset.preset];
      if (!preset) return;
      subtitleStyle = { ...subtitleStyle, ...preset };
      syncStyleControls();
      $$("[data-preset]", stylePresets).forEach((node) => {
        node.classList.toggle("is-on", node === button);
      });
      styleDirty = true;
      if (styleHint) styleHint.textContent = "有改动还没应用 —— 点「应用字幕样式」才会重烧成片";
    });
  }

  if (styleBox) {
    styleBox.addEventListener("click", () => {
      subtitleStyle.box = !subtitleStyle.box;
      renderStylePreview();
      markStyleDirty();
    });
  }

  if (styleBoxColor) {
    styleBoxColor.addEventListener("input", () => {
      subtitleStyle.box_color = styleBoxColor.value.toUpperCase();
      renderStylePreview();
      markStyleDirty();
    });
  }

  if (styleScope) {
    styleScope.addEventListener("change", () => {
      loadStyleForScope();
      if (styleHint) {
        styleHint.textContent = currentStyleScope()
          ? "正在编辑这一种语言的样式，应用后只重烧它"
          : "正在编辑全局样式，应用后所有已完成语言都会重烧";
      }
    });
  }

  syncStyleControls();
/* ---- 术语表解析反馈（规则与服务端一致） ---- */
  const GLOSSARY_SEPARATORS = ["=>", "->", "→", "＝", "=", "：", ":"];
  const glossaryHint = $("#glossaryHint");
  const glossaryStatus = $("#glossaryStatus");

  const stripQuotes = (text) => text.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();

  function parseGlossaryLines(raw) {
    const pairs = [];
    const skipped = [];
    String(raw || "").split(/\r?\n/).forEach((line, index) => {
      const text = line.trim().replace(/^[-*•·]+/, "").trim();
      if (!text || text.startsWith("#")) return;
      const separator = GLOSSARY_SEPARATORS.find((item) => text.includes(item));
      if (!separator) {
        skipped.push(index + 1);
        return;
      }
      const position = text.indexOf(separator);
      const left = stripQuotes(text.slice(0, position));
      const right = stripQuotes(text.slice(position + separator.length));
      if (left && right) pairs.push([left, right]);
      else skipped.push(index + 1);
    });
    return { pairs, skipped };
  }

  function syncGlossaryStatus() {
    if (!glossaryStatus || !glossaryHint) return;
    const raw = glossaryHint.value;
    if (!raw.trim()) {
      glossaryStatus.className = "glossary-status";
      glossaryStatus.textContent = "";
      return;
    }

    const result = parseGlossaryLines(raw);
    if (!result.pairs.length) {
      glossaryStatus.className = "glossary-status is-warn";
      glossaryStatus.textContent = result.skipped.length
        ? `第 ${result.skipped.join("、")} 行没找到分隔符，不会生效 —— 写法是「源词=译词」，例如 景田=Ganten`
        : "";
      return;
    }

    const list = result.pairs.slice(0, 4).map((pair) => `${pair[0]}→${pair[1]}`).join("、");
    if (result.skipped.length) {
      glossaryStatus.className = "glossary-status is-warn";
      glossaryStatus.textContent =
        `已识别 ${result.pairs.length} 条（${list}）；第 ${result.skipped.join("、")} 行缺少分隔符，不会生效`;
    } else {
      glossaryStatus.className = "glossary-status is-ok";
      glossaryStatus.textContent =
        `已识别 ${result.pairs.length} 条：${list}${result.pairs.length > 4 ? "…" : ""}`;
    }
  }

  if (glossaryHint) {
    glossaryHint.addEventListener("input", syncGlossaryStatus);
    syncGlossaryStatus();
  }
})();