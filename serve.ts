import { existsSync } from "node:fs";
import compression from "compression";
import express, { type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import morgan from "morgan";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load the shared repo-root `.env` if it exists, so RATE_LIMIT_* in that
// file works with a plain `tsx serve.ts`. Real environment variables take
// precedence over the file.
const envPath = path.resolve(__dirname, ".env");
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const app = express();

// Setup Gzip compression of response bodies
app.use(compression());

// Setup logger
app.use(
  morgan(
    ':remote-addr - :remote-user [:date[clf]] ":method :url HTTP/:http-version" :status :res[content-length] :response-time ms'
  )
);

// Health checks stay unmetered so probes and the existing local-server test
// cannot be tripped by the limiter.
app.get("/healthcheck", (_req: Request, res: Response) => res.sendStatus(200));

const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const limit = Number(process.env.RATE_LIMIT_MAX) || 1000;

app.use(
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ipv6Subnet: 56
  })
);

// Use the `root` option rather than passing an absolute path: Express 5's
// `send` rejects Windows backslash absolute paths (from `path.resolve`) with a
// spurious 404. The `root` form is normalized cross-platform.
app.get("/restaurant.html", (_req: Request, res: Response) =>
  res.sendFile("restaurant.html", { root: path.resolve(__dirname, "dist") })
);
// Serve static assets, and do not automatically direct to the index
app.use(express.static(path.resolve(__dirname, "dist")));

const PORT = process.env.PORT || 7000;

app.listen(PORT, () => {
  console.log(`App listening on port ${PORT}!`);
});
