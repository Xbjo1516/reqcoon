// ollama-proxy.js
import http from "http";
import { request } from "http";

const PORT = 3333;

// HARD ENGLISH-ONLY SYSTEM PROMPT
const HARD_PREFIX = `
ENGLISH OUTPUT ONLY.
ANY NON-ENGLISH OUTPUT IS INVALID.
DO NOT USE ANY OTHER LANGUAGE.
`;

const server = http.createServer((req, res) => {
    // CORS
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");

    if (req.method === "OPTIONS") {
        res.writeHead(204);
        return res.end();
    }

    if (req.method !== "POST") {
        res.writeHead(405, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: "Method Not Allowed" }));
    }

    let body = "";
    req.on("data", chunk => (body += chunk));

    req.on("end", () => {
        let parsed;

        try {
            parsed = JSON.parse(body);
        } catch {
            res.writeHead(400);
            return res.end(JSON.stringify({ error: "Invalid JSON" }));
        }

        // 🔥 Inject SYSTEM PROMPT
        const payload = JSON.stringify({
            model: parsed.model || "gemma3",
            system: HARD_PREFIX,     
            prompt: parsed.prompt,
            stream: false,
        });

        const ollamaReq = request(
            {
                hostname: "127.0.0.1",
                port: 11434,
                path: "/api/generate",
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Content-Length": Buffer.byteLength(payload),
                },
            },
            ollamaRes => {
                let data = "";
                ollamaRes.on("data", chunk => (data += chunk));
                ollamaRes.on("end", () => {
                    res.writeHead(200, { "Content-Type": "application/json" });
                    res.end(data);
                });
            }
        );

        ollamaReq.on("error", err => {
            res.writeHead(500);
            res.end(JSON.stringify({ error: err.message }));
        });

        ollamaReq.write(payload);
        ollamaReq.end();
    });
});

server.listen(PORT, () => {
    console.log(`🦙 Ollama proxy running at http://localhost:${PORT}`);
});
