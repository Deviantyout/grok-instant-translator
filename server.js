try { process.loadEnvFile(new URL(".env", import.meta.url)); } catch {}
import http from "node:http";

const PORT = process.env.PORT || 8080;
const MODEL = process.env.XAI_MODEL || "grok-3-mini";
const SYSTEM = `You are a translation engine. Detect the language of the user's text. If it is English, return it unchanged. Otherwise translate it into natural English. Respond with JSON only: {"detected_language":"<name>","is_english":<bool>,"translation":"<English text>"}`;

async function translate(text) {
  const key = process.env.XAI_API_KEY;
  if (!key) throw Object.assign(new Error("XAI_API_KEY is not set"), { status: 500 });
  const r = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: MODEL, temperature: 0,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: SYSTEM }, { role: "user", content: text }],
    }),
  });
  if (!r.ok) throw Object.assign(new Error(`Grok API error ${r.status}: ${(await r.text()).slice(0, 300)}`), { status: 502 });
  const data = await r.json();
  return JSON.parse(data.choices[0].message.content);
}

const send = (res, code, obj) => {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });
  if (req.method === "POST" && url.pathname === "/translate") {
    try {
      let body = "";
      for await (const c of req) { body += c; if (body.length > 100000) return send(res, 413, { error: "too large" }); }
      let text;
      try { text = JSON.parse(body).text; } catch { return send(res, 400, { error: "invalid JSON" }); }
      if (typeof text !== "string" || !text.trim()) return send(res, 400, { error: "'text' string required" });
      const out = await translate(text);
      return send(res, 200, { original: text, ...out });
    } catch (e) {
      return send(res, e.status || 500, { error: e.message });
    }
  }
  send(res, 404, { error: "not found. POST /translate {\"text\":\"...\"}" });
}).listen(PORT, "0.0.0.0", () => console.log("listening on", PORT));
