import { createServer } from "node:http";
import { metrics } from "./metrics.mjs";

const port = Number(process.env.APP_PORT ?? 8080);
async function read(endpoint) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/network/${endpoint}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) return await response.json();
  } catch {
    // An unavailable endpoint is reported separately from the exporter health.
  }
  return null;
}

createServer(async (req, res) => {
  if (req.url !== "/metrics" || req.method !== "GET") return res.writeHead(404).end();
  try {
    const [stats, nodes, blocks] = await Promise.all(
      ["stats", "nodes", "blocks?limit=11"].map(read),
    );
    const body = metrics({ stats, nodes, blocks });
    res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4" }).end(body);
  } catch {
    res.writeHead(502).end();
  }
}).listen(9108, "127.0.0.1");
