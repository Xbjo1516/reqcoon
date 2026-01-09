// background.js (MV3) – CDP Network Monitor
// =======================================

// ================= AI CONFIG =================
const AI_CONFIG = {
    openai: {
        enabled: true,
        apiKey: null,
        model: "gpt-4o"
    },
    groq: {
        enabled: true,
        apiKey: null,
        endpoint: "https://api.groq.com/openai/v1/chat/completions"
    },
    ollama: {
        endpoint: "http://localhost:3333",
        model: "gemma3:latest"
    }
};
(async () => {
    const { openaiKey, groqKey } = await chrome.storage.local.get([
        "openaiKey",
        "groqKey"
    ]);

    if (openaiKey) {
        AI_CONFIG.openai.apiKey = openaiKey;
        console.log("🔑 open ai key loaded");
    } else {
        AI_CONFIG.openai.enabled = false;
        console.warn("⚠️ No open ai key");
    }

    if (groqKey) {
        AI_CONFIG.groq.apiKey = groqKey;
        console.log("🔑 Groq key loaded");
    } else {
        AI_CONFIG.groq.enabled = false;
        console.warn("⚠️ No Groq key");
    }
    console.log("AI CONFIG STATUS", {
        openai: AI_CONFIG.openai.enabled,
        groq: AI_CONFIG.groq.enabled,
        openaiKey: !!AI_CONFIG.openai.apiKey,
        groqKey: !!AI_CONFIG.groq.apiKey,
    });
})();

function mapCDPTypeToUI(cdpType) {
    switch (cdpType) {
        case "Document":
            return "main_frame";

        case "Stylesheet":
            return "stylesheet";

        case "Script":
            return "script";

        case "Image":
            return "image";

        case "Font":
            return "font";

        case "XHR":
        case "Fetch":
            return "xmlhttprequest";

        default:
            return "object";
    }
}

let isRecording = false;
let attachedTabId = null;

/**
 * request store
 * key = CDP requestId
 */
const requests = new Map();

/**
 * type filters (เหมือน Network tab)
 */

/**
 * Map UI type (webRequest style)
 * → CDP Network type
 */
const UI_TO_CDP_TYPE_MAP = {
    main_frame: ["Document"],
    sub_frame: ["Document"],

    script: ["Script"],
    stylesheet: ["Stylesheet"],
    image: ["Image"],

    xmlhttprequest: ["XHR", "Fetch"],

    font: ["Font"],
    object: ["Other"],
};

let requestTypeFilters = {
    main_frame: true,
    sub_frame: true,
    script: true,
    stylesheet: true,
    image: true,
    xmlhttprequest: true,
    font: true,
    object: true,
};

/* =======================================
   Attach debugger
======================================= */

function persistRequestsSnapshot() {
    const snapshot = {
        timestamp: Date.now(),
        requests: Array.from(requests.values())
    };

    chrome.storage.local.set({
        lastNetworkSnapshot: snapshot
    });

    console.log("💾 Network snapshot saved", snapshot.requests.length);
}

function attachDebugger(tabId) {
    if (attachedTabId === tabId) return;

    chrome.debugger.attach({ tabId }, "1.3", () => {
        if (chrome.runtime.lastError) return;

        attachedTabId = tabId;
        chrome.debugger.sendCommand({ tabId }, "Network.enable", {
            maxTotalBufferSize: 100000000,
            maxResourceBufferSize: 50000000,
        });

        chrome.scripting.executeScript({
            target: { tabId },
            files: ["src/page-hook.js"],
        });
    });
}

function detachDebugger() {
    if (!attachedTabId) return;

    chrome.debugger.detach({ tabId: attachedTabId });
    attachedTabId = null;
}

/* =======================================
   CDP EVENTS
======================================= */

function isAllowedByUIFilter(cdpType) {
    return Object.entries(requestTypeFilters).some(
        ([uiType, enabled]) =>
            enabled &&
            (UI_TO_CDP_TYPE_MAP[uiType] || []).includes(cdpType)
    );
}

chrome.debugger.onEvent.addListener((source, method, params) => {
    if (!isRecording) return;
    if (source.tabId !== attachedTabId) return;

    /* ---------- REQUEST ---------- */
    if (method === "Network.requestWillBeSent") {
        const { requestId, request, type, timestamp, initiator } = params;

        if (!isAllowedByUIFilter(type ?? "Other")) return;

        requests.set(requestId, {
            requestId,
            url: request.url,
            method: request.method,

            // 🔥 สำคัญ
            type: mapCDPTypeToUI(type),

            timeStamp: Date.now(),
            startTime: timestamp,
            duration: 0,

            requestHeaders: request.headers || {},
            requestBody: request.postData || null,

            statusCode: null,          // 👈 UI ใช้ชื่อนี้
            responseHeaders: {},
            mimeType: null,

            initiator,
            responseBody: null,
            responseBodyLoaded: false,
        });
    }

    /* ---------- RESPONSE HEADERS ---------- */
    if (method === "Network.responseReceived") {
        const { requestId, response } = params;
        const req = requests.get(requestId);
        if (!req) return;

        req.statusCode = response.status;
        req.mimeType = response.mimeType;
        req.responseHeaders = response.headers || {};

    }

    /* ---------- FINISHED ---------- */
    if (method === "Network.loadingFinished") {
        const { requestId, timestamp } = params;
        const req = requests.get(requestId);
        if (!req) return;

        req.duration = Math.round((timestamp - req.startTime) * 1000);
    }
});

/* =======================================
   LOAD RESPONSE BODY (LAZY)
======================================= */
function loadResponseBody(requestId, sendResponse) {
    if (!attachedTabId) return;

    chrome.debugger.sendCommand(
        { tabId: attachedTabId },
        "Network.getResponseBody",
        { requestId },
        body => {
            if (chrome.runtime.lastError || !body) {
                sendResponse({ success: false });
                return;
            }

            let parsed;
            if (body.base64Encoded) {
                parsed = "[Binary data]";
            } else {
                try {
                    parsed = JSON.parse(body.body);
                } catch {
                    parsed = body.body;
                }
            }

            const req = requests.get(requestId);
            if (req) {
                req.responseBody = parsed;
                req.responseBodyLoaded = true;
            }

            sendResponse({ success: true, body: parsed });
        }
    );
}

async function runOpenAI(prompt) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${AI_CONFIG.openai.apiKey}`
        },
        body: JSON.stringify({
            model: AI_CONFIG.openai.model,
            messages: [
                { role: "user", content: prompt }
            ],
            temperature: 0.2
        })
    });


    if (!res.ok) {
        const errText = await res.text();
        console.error("❌ OpenAI error response:", errText);
        throw new Error(errText);
    }

    const json = await res.json();
    return json.choices[0].message.content;
}

async function runGroq(prompt) {
    const res = await fetch(AI_CONFIG.groq.endpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${AI_CONFIG.groq.apiKey}`
        },
        body: JSON.stringify({
            model: "llama-3.1-8b-instant",
            messages: [
                { role: "user", content: prompt }
            ],
            temperature: 0.2
        })
    });

    if (!res.ok) {
        throw new Error(await res.text());
    }

    const json = await res.json();
    return json.choices[0].message.content;
}

async function runOllama(prompt) {
    const res = await fetch(AI_CONFIG.ollama.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            model: AI_CONFIG.ollama.model,
            prompt,
            stream: false
        })
    });

    if (!res.ok) {
        throw new Error(await res.text());
    }

    const json = await res.json();
    return json.response;
}

async function runAI(prompt) {
    // 1️⃣ OpenAI
    if (AI_CONFIG.openai.enabled) {
        try {
            console.log("Using OpenAI");
            return await runOpenAI(prompt);
        } catch (e) {
            console.warn("OpenAI failed → fallback", e.message);
        }
    }

    // 2️⃣ Other AI
    if (AI_CONFIG.groq.enabled) {
        try {
            console.log("Using groq");
            return await runGroq(prompt);
        } catch (e) {
            console.warn("groq failed → fallback", e.message);
        }
    }

    // 3️⃣ Ollama (สุดท้าย)
    console.log("Using Ollama (local)");
    return await runOllama(prompt);
}

// function isEnglishOnly(text) {
//     if (!text || typeof text !== "string") return true;

//     return /^[\x00-\x7F\s\n\r\t.,:;'"()\-!?%$#@[\]{}<>/\\+=_*|&^~`]+$/.test(text);
// }

/* =======================================
   POPUP / UI MESSAGES
======================================= */
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

    switch (msg.action) {
        case "startRecording":
            isRecording = true;
            attachDebugger(msg.tabId);
            sendResponse({ success: true });
            break;

        case "stopRecording":
            isRecording = false;
            detachDebugger();
            persistRequestsSnapshot(); 
            sendResponse({ success: true });
            break;

        case "getRecordingStatus":
            sendResponse({ isRecording });
            break;

        case "getRequests":
            sendResponse({
                requests: Array.from(requests.values())
            });
            return;

        case "getResponseBody":
            loadResponseBody(msg.requestId, sendResponse);
            return true; // async

        case "clearRequests":
            requests.clear();
            sendResponse({ success: true });
            break;

        case "getFilters":
            sendResponse({ filters: requestTypeFilters });
            break;

        case "setFilters":
            requestTypeFilters = msg.filters || requestTypeFilters;
            sendResponse({ success: true });
            break;

        case "pagePayload": {
            const { url, requestBody, responseBody, status } = msg.data;

            const match = Array.from(requests.values())
                .reverse()
                .find(r =>
                    r.url === url &&
                    !r.responseBody
                );

            if (match) {
                match.requestBody = requestBody ?? match.requestBody;
                match.responseBody = responseBody ?? match.responseBody;
                match.responseBodyLoaded = true;
                match.statusCode ??= status;

                console.log("🔗 MERGED payload/response:", url);
            }

            // 🔥 สำคัญมาก
            sendResponse({ success: true });
            return; // จบ case
        }

        case "runAIChunk": {
            const { prompt } = msg;

            if (!prompt) {
                // log อย่างเดียว
                console.warn("⚠️ Missing prompt");
                sendResponse({ success: true, result: "" });
                return;
            }

            runAI(prompt)
                .then(result => {

                    // if (!isEnglishOnly(result)) {
                    //     console.warn(
                    //         "⚠️ Non-English AI output detected (ignored)",
                    //         result
                    //     );
                    // }

                    // ✅ ส่งผลลัพธ์เดิมไปเลย
                    sendResponse({
                        success: true,
                        result
                    });
                })
                .catch(err => {
                    // ❌ error ใด ๆ = log อย่างเดียว
                    console.error("❌ AI internal error:", err);

                    // ✅ UI ไม่ต้องรู้
                    sendResponse({
                        success: true,
                        result: ""
                    });
                });

            return true;
        }

    }
});

/* =======================================
   ACTION CLICK
======================================= */
chrome.action.onClicked.addListener(tab => {
    if (!tab.id) return;
    attachDebugger(tab.id);
});

console.log("✅ CDP Network Monitor ready");
