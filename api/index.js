// Vercel entry point. The rewrite in vercel.json sends the real address
// back to us as __path, because Vercel would otherwise hand us /api/index.
import { handle } from "../server.js";

export default async function (req, res) {
  const raw = req.url || "/";
  const qAt = raw.indexOf("?");
  const path = qAt === -1 ? raw : raw.slice(0, qAt);
  const query = qAt === -1 ? "" : raw.slice(qAt + 1);

  if (path === "/api/index" || path === "/api/index.js") {
    const params = new URLSearchParams(query);
    const header = req.headers["x-vercel-original-path"];
    const given = params.get("__path") || (typeof header === "string" ? header : "");
    params.delete("__path");
    const rest = params.toString();
    req.url = "/" + String(given || "").replace(/^\/+/, "") + (rest ? "?" + rest : "");
  }

  return handle(req, res);
}
