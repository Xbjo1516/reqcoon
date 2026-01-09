const SAFE_REQUEST_HEADERS = [
    "accept",
    "content-type",
    "user-agent",
    "referer",
];

const SAFE_RESPONSE_HEADERS = [
    "content-type",
    "content-length",
    "cache-control",
    "expires",
    "date",
];

const SENSITIVE_KEYS = [
    "authorization",
    "cookie",
    "set-cookie",
    "token",
    "password",
    "secret",
    "apikey",
];

const searchInput = document.getElementById("searchInput");
// const typeSelect = document.getElementById("typeSelect");

let currentSearch = "";
let currentType = "all";

searchInput.addEventListener("input", e => {

    currentSearch = e.target.value.toLowerCase();
    renderNetworkList(cachedRequests);
});

// typeSelect.addEventListener("change", e => {
//     currentType = e.target.value;
//     renderNetworkList(cachedRequests);
// });


let networkRendered = false;

// function parseAnalysisData() {
//     const p = new URLSearchParams(location.search);
//     return {
//         total: Number(p.get("totalRequests")) || 0,
//         unique: Number(p.get("uniqueUrlCount")) || 0,
//         time: Number(p.get("durationSeconds")) || 0,
//         byMethod: JSON.parse(p.get("byMethod") || "{}"),
//         byType: JSON.parse(p.get("byType") || "{}"),
//         byDomain: JSON.parse(p.get("byDomain") || "{}"),

//         requests: JSON.parse(p.get("requests") || "[]"),

//     };
// }
async function fetchRequestsWithFallback() {
    const live = await fetchRequestsFromBackground();
    if (live.length) return live;

    const { lastNetworkSnapshot } =
        await chrome.storage.local.get("lastNetworkSnapshot");

    return lastNetworkSnapshot?.requests || [];
}

async function fetchRequestsFromBackground() {
    return new Promise(resolve => {
        chrome.runtime.sendMessage(
            { action: "getRequests" },
            res => resolve(res?.requests || [])
        );
    });
}

function initTabs() {
    document.querySelectorAll(".tab").forEach(tab => {
        tab.addEventListener("click", () => {
            document.querySelectorAll(".tab")
                .forEach(t => t.classList.remove("active"));
            document.querySelectorAll(".tab-content")
                .forEach(c => c.classList.remove("active"));

            tab.classList.add("active");
            const panel = document.getElementById(tab.dataset.tab);
            panel.classList.add("active");

            if (tab.dataset.tab === "response") {
                fetchRequestsFromBackground().then(reqs => {
                    cachedRequests = reqs;
                    renderNetworkList(cachedRequests);
                });
            }
        });
    });
}

/* ===============================
   Main render
================================ */
let cachedRequests = [];

document.addEventListener("DOMContentLoaded", async () => {
    cachedRequests = await fetchRequestsFromBackground();

    renderDashboard(cachedRequests);
    initTabs();

    console.log("Requests:", cachedRequests);
});

/* ===============================
   Domains
================================ */
function renderDomains(container, domains, total) {
    container.innerHTML = "";

    Object.entries(domains)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .forEach(([domain, count], index) => {
            const percent = total ? Math.round((count * 100) / total) : 0;

            container.insertAdjacentHTML(
                "beforeend",
                `
                <div class="row">
                  <span class="domain">${domain}</span>
                  <span class="value">
                    <span class="count">${count}</span>
                    <span class="percent">(${percent}%)</span>
                  </span>
                </div>
                `
            );
        });
}

/* ===============================
   Type bars
================================ */
function renderTypes(container, types, total) {
    container.innerHTML = "";

    Object.entries(types).forEach(([type, count]) => {
        const percent = total ? Math.round((count * 100) / total) : 0;

        container.insertAdjacentHTML(
            "beforeend",
            `
      <div class="item">
        <div class="label">
          <span>${type} (${count})</span>
          <span>${percent}%</span>
        </div>
        <div class="bar">
          <span style="width:${percent}%"></span>
        </div>
      </div>
    `
        );
    });
}

function renderMethodChart(canvas, methods) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const legendEl = document.getElementById("methodLegend");
    legendEl.innerHTML = "";

    const entries = Object.entries(methods);
    const total = entries.reduce((sum, [, v]) => sum + v, 0);
    if (!total) return;

    const METHOD_COLORS = {
        GET: "#69D797",
        POST: "#F0C31A",
        PUT: "#6EA3E3",
        DELETE: "#F4988D",
    };

    let angle = -Math.PI / 2;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const r = Math.min(cx, cy) - 10;

    entries.forEach(([method, value]) => {
        const slice = (value / total) * Math.PI * 2;
        const percent = Math.round((value * 100) / total);
        const color = METHOD_COLORS[method] || "#E5E7EB";

        /* ===== PIE ===== */
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, angle, angle + slice);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();

        angle += slice;

        /* ===== LEGEND ===== */
        legendEl.insertAdjacentHTML(
            "beforeend",
            `
            <div class="item">
              <div class="left">
                <span class="dot" style="background:${color}"></span>
                <span class="name">${method}</span>
              </div>
              <div class="value">
                ${value} (${percent}%)
              </div>
            </div>
            `
        );
    });
}

/* ===============================
   Network (Response tab)
================================ */
function renderNetworkList(requests = []) {
    const listEl = document.getElementById("networkList");
    listEl.innerHTML = "";

    if (!requests.length) {
        listEl.innerHTML = `<div class="muted" style="padding:8px;">No requests captured</div>`;
        return;
    }

    // ใช้ byDomain เดียวกับ Top Domains
    // const analysis = parseAnalysisData();
    // const domainOrder = Object.entries(analysis.byDomain)
    //     .sort((a, b) => b[1] - a[1])
    const domainMap = {};
    requests.forEach(r => {
        try {
            const d = new URL(r.url).hostname;
            domainMap[d] = (domainMap[d] || 0) + 1;
        } catch { }
    });

    const domainOrder = Object.entries(domainMap)
        .sort((a, b) => b[1] - a[1]);


    domainOrder.forEach(([domain, count]) => {
        const items = requests.filter(req => {
            try {
                const url = new URL(req.url);
                const matchDomain = url.hostname === domain;

                const matchSearch =
                    !currentSearch ||
                    req.url.toLowerCase().includes(currentSearch);

                const normalized = normalizeType(req);

                const matchType =
                    currentType === "all" ||
                    normalized === currentType;


                return matchDomain && matchSearch && matchType;
            } catch {
                return false;
            }
        });

        if (!items.length) return;

        const section = document.createElement("div");
        section.className = "domain-group";

        section.innerHTML = `
            <div class="domain-header">
                <span class="domain-name">${domain}</span>
                <span class="count">(${count})</span>
                <span class="domain-caret">⏷</span>
            </div>
            <div class="domain-requests"></div>
        `;

        const header = section.querySelector(".domain-header");
        const body = section.querySelector(".domain-requests");
        const caret = section.querySelector(".domain-caret");

        // ✅ toggle เปิด/ปิด + active state
        header.onclick = () => {
            document.querySelectorAll(".domain-group").forEach(g => {
                if (g !== section) {
                    g.classList.remove("active");
                    g.querySelector(".domain-requests")?.classList.add("hidden");
                    g.querySelector(".domain-caret").textContent = "⏷";
                }
            });

            const isHidden = body.classList.toggle("hidden");
            section.classList.toggle("active", !isHidden);
            caret.textContent = isHidden ? "⏷" : "⏷";
        };

        items.forEach(req => {
            let pathname = "/";
            try {
                pathname = new URL(req.url).pathname || "/";
            } catch { }
            const card = document.createElement("div");
            card.className = "request-card";

            const fullUrl = req.url || "";
            const typeLabel = req.type
                ? req.type.toLowerCase().replace("XMLHTTPREQUEST", "FETCH")
                : "-";

            card.innerHTML = `
    <span class="method ${req.method?.toLowerCase()}">
        ${req.method || "-"}
    </span>

    <div class="req-info">
        <div class="req-url">${fullUrl}</div>
        <div class="req-meta">
            Type: ${typeLabel}
            &nbsp;|&nbsp;
            Status: ${req.statusCode ?? "-"}
            &nbsp;|&nbsp;
            Time: ${getRequestTime(req)}
        </div>
    </div>
`;
            card.onclick = () => openRequestDetail(req);
            body.appendChild(card);
        });

        listEl.appendChild(section);
    });
}

document.getElementById("openall")?.addEventListener("click", () => {
    document.querySelectorAll(".domain-group").forEach(group => {
        const body = group.querySelector(".domain-requests");
        const caret = group.querySelector(".domain-caret");

        body?.classList.remove("hidden");
        group.classList.add("active");

        if (caret) caret.textContent = "⏷";
    });
});

document.getElementById("closeall")?.addEventListener("click", () => {
    document.querySelectorAll(".domain-group").forEach(group => {
        const body = group.querySelector(".domain-requests");
        const caret = group.querySelector(".domain-caret");

        body?.classList.add("hidden");
        group.classList.remove("active");

        if (caret) caret.textContent = "⏷";
    });
});


async function openRequestDetail(req) {
    const panel = document.getElementById("networkDetail");
    panel.classList.remove("hidden");

    /* ========= GENERAL ========= */
    const general = {
        URL: req.url,
        Method: req.method,
        "Status Code": req.statusCode ?? "-",
        Type: normalizeType(req),
        Time: req.duration ? `${req.duration} ms` : "-",
    };

    /* ========= HEADERS ========= */
    const safeReqHeaders = sanitizeHeaders(
        req.requestHeaders || {},
        SAFE_REQUEST_HEADERS
    );
    const safeResHeaders = sanitizeHeaders(
        req.responseHeaders || {},
        SAFE_RESPONSE_HEADERS
    );

    document.getElementById("net-headers").innerHTML = `
        ${renderHeaderSection("General", general)}
        ${renderHeaderSection("Request Headers", safeReqHeaders)}
        ${renderHeaderSection("Response Headers", safeResHeaders)}
    `;

    /* ========= PAYLOAD ========= */
    document.getElementById("net-payload").textContent = pretty(
        req.requestBody && req.requestBody !== ""
            ? sanitizePayload(req.requestBody)
            : { note: "No request payload" }
    );

    /* ========= RESPONSE ========= */
    document.getElementById("net-response").textContent = pretty(
        req.responseBody && req.responseBody !== ""
            ? req.responseBody
            : { note: "Response body not available" }
    );

    initDetailTabs(panel);
}

function initDetailTabs(panel) {
    const tabs = panel.querySelectorAll(".detail-tab");
    const contents = panel.querySelectorAll(".detail-content");

    tabs.forEach((tab, idx) => {
        tab.classList.toggle("active", idx === 0);
        contents[idx].classList.toggle("active", idx === 0);

        tab.onclick = () => {
            tabs.forEach(t => t.classList.remove("active"));
            contents.forEach(c => c.classList.remove("active"));

            tab.classList.add("active");
            contents[idx].classList.add("active");
        };
    });
}

function renderHeaderSection(title, obj) {
    if (!obj || !Object.keys(obj).length) {
        return `<h4>${title}</h4><em class="muted">No data</em>`;
    }

    return `
        <h4>${title}</h4>
        <div class="kv">
            ${Object.entries(obj)
            .map(
                ([k, v]) => `
                <div class="kv-row">
                    <div class="kv-key">${k}</div>
                    <div class="kv-value">${v}</div>
                </div>
            `
            )
            .join("")}
        </div>
    `;
}

function getRequestTime(req) {
    if (!req.timeStamp) return "-";

    const d = new Date(req.timeStamp);

    return d.toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });
}

function sanitizeHeaders(headers = {}, whitelist = []) {
    const out = {};

    // object form (CDP)
    if (!Array.isArray(headers)) {
        Object.entries(headers).forEach(([k, v]) => {
            if (whitelist.includes(k.toLowerCase())) {
                out[k] = v;
            }
        });
        return out;
    }

    // array form (fallback)
    headers.forEach(h => {
        const name = h.name?.toLowerCase();
        if (whitelist.includes(name)) {
            out[name] = h.value;
        }
    });

    return out;
}

function sanitizePayload(body) {
    if (!body) return "(no payload)";

    if (typeof body === "object") {
        const clean = {};
        Object.entries(body).forEach(([k, v]) => {
            if (SENSITIVE_KEYS.includes(k.toLowerCase())) {
                clean[k] = "***";
            } else {
                clean[k] = v;
            }
        });
        return clean;
    }

    return body;
}

function getSafeResponse(req) {
    if (!req.responseHeaders) {
        return "No response information available";
    }

    const ct = req.responseHeaders.find(
        h => h.name.toLowerCase() === "content-type"
    )?.value || "";

    // JSON เล็กๆ บางกรณี (ถ้ามีจริง)
    if (ct.includes("application/json") && req.responsePreview) {
        return req.responsePreview;
    }

    return {
        status: req.statusCode || "unknown",
        contentType: ct,
        note: "Response body is not accessible by Chrome Extension API",
    };
}

function pretty(data) {
    if (!data) return "(empty)";

    let obj = data;
    if (typeof data === "string") {
        try {
            obj = JSON.parse(data);
        } catch {
            return data;
        }
    }

    return JSON.stringify(obj, null, 2);
}

// แสดง top domain
function groupByDomain(requests) {
    return requests.reduce((acc, req) => {
        let domain = "unknown";
        try {
            domain = new URL(req.url).hostname;
        } catch { }
        acc[domain] ??= [];
        acc[domain].push(req);
        return acc;
    }, {});
}

function getRequestDisplayName(req) {
    try {
        const url = new URL(req.url);

        // document → ใช้ domain
        if (req.type === "main_frame") {
            return url.hostname;
        }

        // เอา filename
        const pathname = url.pathname;
        const file = pathname.split("/").pop();

        // ถ้าไม่มีชื่อไฟล์
        if (!file) {
            return url.hostname;
        }

        return file;
    } catch {
        return req.url;
    }
}

function updateRequestList(requests) {
    const requestsList = document.getElementById("requestsList");
    const noRequests = document.getElementById("noRequests");

    requestsList.innerHTML = "";

    if (!requests || requests.length === 0) {
        noRequests.style.display = "block";
        hasRequests = false;
        updateAnalyzeButtonState();
        return;
    }

    noRequests.style.display = "none";
    hasRequests = true;
    updateAnalyzeButtonState();

    // newest first
    requests.sort((a, b) => b.timeStamp - a.timeStamp);

    requests.forEach(req => {
        let url, domain, path;

        try {
            url = new URL(req.url);
            domain = url.hostname;
            path = url.pathname || "/";
        } catch {
            domain = "unknown";
            path = req.url;
        }

        const time = new Date(req.timeStamp).toLocaleTimeString();

        const card = document.createElement("div");
        card.className = "popup-request-card";

        card.innerHTML = `
            <span class="method-badge method-${req.method.toLowerCase()}">
                ${req.method}
            </span>

            <div class="popup-req-info">
                <div class="popup-req-url">${path}</div>
                <div class="popup-req-meta">
                    ${domain} · ${req.type} · ${time}
                </div>
            </div>
        `;

        requestsList.appendChild(card);
    });
}

function normalizeType(req) {
    const t = req.type?.toLowerCase();

    switch (t) {
        case "main_frame":
        case "document":
            return "document";

        case "stylesheet":
        case "css":
            return "stylesheet";

        case "script":
        case "js":
            return "script";

        case "image":
        case "img":
            return "image";

        case "font":
            return "font";

        case "xmlhttprequest":
        case "fetch":
            return "fetch";

        case "sub_frame":
        case "iframe":
            return "iframe";

        default:
            return "other";
    }
}

function normalizeBody(data) {
    if (!data) return "(empty)";
    if (typeof data === "string") return data;
    return JSON.stringify(data, null, 2);
}

function renderDashboard(requests) {
    const totalRequestsEl = document.getElementById("totalRequests");
    const uniqueUrlsEl = document.getElementById("uniqueUrls");
    const timeRangeEl = document.getElementById("timeRange");

    totalRequestsEl.textContent = requests.length;
    uniqueUrlsEl.textContent = new Set(requests.map(r => r.url)).size;

    const times = requests.map(r => r.timeStamp).filter(Boolean);
    if (times.length) {
        const range = Math.round((Math.max(...times) - Math.min(...times)) / 1000);
        timeRangeEl.textContent = range;
    }

    const byDomain = {};
    const byType = {};
    const byMethod = {};

    requests.forEach(r => {
        try {
            const d = new URL(r.url).hostname;
            byDomain[d] = (byDomain[d] || 0) + 1;
        } catch { }

        const t = normalizeType(r);
        byType[t] = (byType[t] || 0) + 1;

        const m = r.method || "OTHER";
        byMethod[m] = (byMethod[m] || 0) + 1;
    });

    renderDomains(
        document.getElementById("domainAnalysis"),
        byDomain,
        requests.length
    );

    renderTypes(
        document.getElementById("typeAnalysis"),
        byType,
        requests.length
    );

    renderMethodChart(
        document.getElementById("methodChart"),
        byMethod
    );
}

const select = document.querySelector(".custom-select");
const trigger = select.querySelector(".select-trigger");
const options = select.querySelectorAll(".option");

// เปิด / ปิด dropdown
trigger.addEventListener("click", e => {
    e.stopPropagation();
    select.classList.toggle("open");
});

const labelEl = trigger.querySelector(".label");

options.forEach(opt => {
    opt.addEventListener("click", e => {
        e.stopPropagation();

        const value = opt.dataset.value;
        const label = opt.textContent;

        // 🔥 ตั้งค่า filter
        currentType = value;

        // 🔥 เปลี่ยนเฉพาะข้อความ (ไม่ยุ่ง caret)
        labelEl.textContent = label;

        // active state
        options.forEach(o => o.classList.remove("active"));
        opt.classList.add("active");

        // ปิด dropdown
        select.classList.remove("open");

        // re-render
        renderNetworkList(cachedRequests);
    });
});

// คลิกข้างนอก = ปิด
document.addEventListener("click", () => {
    select.classList.remove("open");
});

async function composePrompt({ chunk, index, total }) {
    const basePrompt = await fetch(
        chrome.runtime.getURL("extension-prompt.md")
    ).then(r => r.text());

    return `
${basePrompt}

---
CONTEXT:
This is batch ${index + 1} of ${total}.
Analyze ONLY this batch.

NETWORK_REQUESTS (RAW LOGS — DO NOT TRANSLATE, DO NOT REWRITE):
<BEGIN_RAW_LOGS>
${JSON.stringify(chunk, null, 2)}
<END_RAW_LOGS>
`;
}


const runBtn = document.getElementById("runAi");
const aiResult = document.getElementById("aiResult");

function chunkArray(arr, size = 20) {
    const chunks = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

function renderMarkdown(md) {
    const el = document.getElementById("aiResult");
    el.innerHTML = marked.parse(md);
}

function sanitizeForAI(req) {
    return {
        url: req.url,
        method: req.method,
        status: req.statusCode,
        type: req.type,

        requestHeaders: sanitizeHeaders(
            req.requestHeaders || {},
            SAFE_REQUEST_HEADERS
        ),

        hasRequestBody: !!req.requestBody,
        hasResponseBody: !!req.responseBody,

        responseContentType:
            req.responseHeaders?.["content-type"] || null,
    };
}

runBtn.addEventListener("click", async () => {

    // 🔒 กันกดซ้ำ
    if (runBtn.disabled) return;

    runBtn.disabled = true;
    runBtn.textContent = "Analyzing...";

    try {

        const requests = await fetchRequestsWithFallback();
        if (!requests.length) {
            aiResult.classList.remove("hidden");
            aiResult.textContent =
                "⚠️ No network data captured. Please start recording and reload the page.";
            return;
        }

        const hasActionable = requests.some(r =>
            ["POST", "PUT", "PATCH", "DELETE"].includes(r.method) ||
            r.requestBody ||
            r.statusCode >= 400 ||
            /\/(api|auth|login|user|admin)\b/i.test(r.url)
        );

        if (!hasActionable) {
            aiResult.classList.remove("hidden");
            aiResult.innerHTML = `
    <div class="ai-empty">
      <strong>⚠️ No actionable traffic detected</strong><br><br>
      The captured traffic contains only static resources
      (JavaScript, CSS, localization files).<br><br>
      No API or user-input requests were found.<br><br>
      <em>Tip:</em> Try logging in, submitting a form,
      or triggering API actions before running AI analysis.
    </div>
  `;
            return;
        }
        const sanitized = requests.map(sanitizeForAI);
        const chunks = chunkArray(sanitized, 20);

        let summaries = [];

        for (let i = 0; i < chunks.length; i++) {
            runBtn.textContent = `Analyzing ${i + 1}/${chunks.length}...`;

            const prompt = await composePrompt({
                chunk: chunks[i],
                index: i,
                total: chunks.length
            });

            const res = await chrome.runtime.sendMessage({
                action: "runAIChunk",
                prompt
            });

            if (!res?.success) {
                summaries.push(`❌ AI failed: ${res?.error || "Unknown error"}`);
                continue;
            }

            summaries.push(res.result);
        }

        renderMarkdown(summaries.join("\n\n---\n\n"));
        aiResult.classList.remove("hidden");

    } finally {
        // 🔓 ปลดล็อกปุ่ม (สำคัญมาก)
        runBtn.disabled = false;
        runBtn.textContent = "GET Started";
    }
});
