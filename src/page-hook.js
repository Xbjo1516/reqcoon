// src/page-hook.js
(function () {
    const origFetch = window.fetch;

    window.fetch = async (...args) => {
        const [input, init] = args;
        const method = init?.method || "GET";
        const body = init?.body;

        const res = await origFetch(...args);
        const clone = res.clone();

        let responseBody = null;
        try {
            responseBody = await clone.text();
        } catch { }

        window.postMessage({
            __REQCOON__: true,
            type: "fetch",
            url: input instanceof Request ? input.url : input,
            method,
            requestBody: body,
            responseBody,
            status: res.status,
        });

        return res;
    };

    // ===== XHR =====
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url) {
        this.__url = url;
        this.__method = method;
        return origOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function (body) {
        this.addEventListener("load", function () {
            window.postMessage({
                __REQCOON__: true,
                type: "xhr",
                url: this.__url,
                method: this.__method,
                requestBody: body,
                responseBody: this.responseText,
                status: this.status,
            });
        });
        return origSend.apply(this, arguments);
    };

    window.addEventListener("message", event => {
        if (
            event.source !== window ||
            !event.data ||
            event.data.__REQCOON__ !== true
        ) {
            return;
        }

        chrome.runtime.sendMessage({
            action: "pagePayload",
            data: event.data,
        });
    });

})();
