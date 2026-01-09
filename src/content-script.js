// src/content-script.js

// inject page hook
const script = document.createElement("script");
script.src = chrome.runtime.getURL("src/page-hook.js");
script.onload = () => script.remove();
(document.head || document.documentElement).appendChild(script);

// รับ message จาก page
window.addEventListener("message", e => {
  if (!e.data || !e.data.__REQCOON__) return;

  chrome.runtime.sendMessage({
    action: "pagePayload",
    data: e.data,
  });
});


