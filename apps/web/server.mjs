import { createServer } from "node:http";
import next from "next";

// Custom server only to set X-Forwarded-For to the socket's real IP: Next passes it through as is if the client
// sends it, and the API counts sign-in attempts by that IP (see apps/api/src/setup.ts).
// ponytail: if a proxy is placed in front (nginx, load balancer), this value becomes the proxy's IP; then
// the one from the trusted proxy must be used instead of overwriting it.
const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 3000);
const httpServer = createServer();
const app = next({ dev, hostname, port, httpServer });
const handle = app.getRequestHandler();
await app.prepare();
httpServer.on("request", (req, res) => {
  req.headers["x-forwarded-for"] = req.socket.remoteAddress ?? "";
  return handle(req, res);
});
httpServer.listen(port, hostname, () => console.log(`> web on http://${hostname}:${port}`));
