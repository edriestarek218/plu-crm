import { createServer } from "node:http";

const upstream = "http://127.0.0.1:3200";
const bind = "127.0.0.1";
const port = 3101;
const webhookPath = "/api/webhooks/whatsapp";
const maxBodyBytes = 2 * 1024 * 1024;

createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${bind}:${port}`);
  if (url.pathname !== webhookPath || !["GET", "POST"].includes(request.method ?? "")) {
    response.writeHead(404).end();
    return;
  }

  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > maxBodyBytes) {
        response.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }

    const headers = {};
    if (request.headers["content-type"]) headers["content-type"] = request.headers["content-type"];
    if (request.headers["x-hub-signature-256"]) headers["x-hub-signature-256"] = request.headers["x-hub-signature-256"];
    const upstreamResponse = await fetch(`${upstream}${webhookPath}${url.search}`, {
      method: request.method,
      headers,
      body: request.method === "POST" ? Buffer.concat(chunks) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    response.writeHead(upstreamResponse.status, {
      "content-type": upstreamResponse.headers.get("content-type") ?? "text/plain",
      "cache-control": "no-store",
    });
    response.end(Buffer.from(await upstreamResponse.arrayBuffer()));
  } catch {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  }
}).listen(port, bind, () => {
  console.log(`Webhook-only proxy listening on http://${bind}:${port}${webhookPath}`);
});
