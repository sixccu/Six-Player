import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { loadServerLyricsForTrack, LyricsPersistenceError } from "../lyrics";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Enable CORS for all routes - reflect the request origin to support credentials
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.header("Access-Control-Allow-Origin", origin);
    }
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.header(
      "Access-Control-Allow-Headers",
      "Origin, X-Requested-With, Content-Type, Accept, Authorization",
    );
    res.header("Access-Control-Allow-Credentials", "true");

    // Handle preflight requests
    if (req.method === "OPTIONS") {
      res.sendStatus(200);
      return;
    }
    next();
  });

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  registerStorageProxy(app);
  registerOAuthRoutes(app);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.get("/api/lyrics", async (req, res) => {
    const readQuery = (value: unknown) => typeof value === "string" ? value.trim() : "";
    const title = readQuery(req.query.title);
    const artist = readQuery(req.query.artist);
    const album = readQuery(req.query.album);
    const rawDuration = readQuery(req.query.duration);
    const duration = rawDuration ? Number(rawDuration) : undefined;
    if (!title || title.length > 512 || artist.length > 512 || album.length > 512) {
      res.status(400).json({ error: "Informe uma faixa válida (limite de 512 caracteres por campo)." });
      return;
    }
    if (rawDuration && (!Number.isFinite(duration) || Number(duration) < 1 || Number(duration) > 3600)) {
      res.status(400).json({ error: "A duração deve estar entre 1 e 3600 segundos." });
      return;
    }
    try {
      const result = await loadServerLyricsForTrack({ title, artist, album: album || undefined, duration });
      res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível consultar as letras no momento.";
      res.status(error instanceof LyricsPersistenceError ? 503 : 502).json({ error: message });
    }
  });

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`[api] server listening on port ${port}`);
  });
}

startServer().catch(console.error);
