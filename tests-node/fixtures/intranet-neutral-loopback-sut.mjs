import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Neutral interaction fixture</title>
  </head>
  <body>
    <main>
      <h1>Neutral interaction fixture</h1>
      <form id="interaction-form">
        <label for="fixture-value">Value</label>
        <input id="fixture-value" name="value" autocomplete="off" required>
        <button type="submit">Submit</button>
      </form>
      <p id="fixture-status" role="status" aria-live="polite"></p>
    </main>
    <script>
      document.querySelector("#interaction-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const value = document.querySelector("#fixture-value").value;
        document.querySelector("#fixture-status").textContent = "Accepted: " + value;
      });
    </script>
  </body>
</html>
`;

export async function startNeutralLoopbackSut() {
  const server = createServer((request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (request.method === "GET" && url.pathname === "/health") {
      response.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(JSON.stringify({ ok: true, fixture: "neutral-interaction-v1" }));
      return;
    }
    if (request.method === "GET" && url.pathname === "/") {
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'self'; script-src 'unsafe-inline'; connect-src 'none'; img-src 'none'",
      });
      response.end(page);
      return;
    }
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  return Object.freeze({
    id: "neutral-interaction-v1",
    url: `http://127.0.0.1:${address.port}/`,
    async close() {
      await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  });
}

const isMain = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const fixture = await startNeutralLoopbackSut();
  process.stdout.write(`NEUTRAL_LOOPBACK_URL=${fixture.url}\n`);
  const stop = async () => {
    await fixture.close();
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
