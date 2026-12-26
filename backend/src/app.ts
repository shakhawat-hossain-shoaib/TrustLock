import { evidence } from "./evidence.js";
import { docs } from "./spec.js";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { pino } from "pino";
import { ZodError } from "zod";
import { auth, session } from "./auth.js";
import { pool } from "./db.js";
import { chain } from "./chain.js";

export const log = pino({ level: process.env.LOG_LEVEL ?? "info" });
export const app = express();
app.disable("x-powered-by");
app.set("json replacer", (_: string, v: unknown) =>
  typeof v === "bigint" ? String(v) : v,
);

app.use(helmet(), express.json({ limit: "32kb" }));
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.on("finish", () =>
    log.info({
      method: req.method,
      route: req.route?.path,
      status: res.statusCode,
    }),
  );
  next();
});
app.use(
  "/api",
  rateLimit({
    windowMs: 60000,
    limit: 240,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);
app.use("/api/auth", rateLimit({ windowMs: 60000, limit: 30 }), auth);
app.get("/api/health", async (_, res) => {
  await pool.query("select 1");
  res.json({ database: "online" });
});
app.get("/api/users/me", session, (_, res) =>
  res.json({ address: res.locals.address }),
);
app.use("/api", chain);
app.use("/api", evidence);
docs(app);
if (process.env.WEB_ROOT) app.use(express.static(process.env.WEB_ROOT));
const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const status =
    error instanceof ZodError || error.status === 400
      ? 400
      : error.status === 413
        ? 413
        : 500;
  if (status === 500)
    log.error({ type: error.name, code: error.code }, "Request failed");
  res
    .status(status)
    .json({ error: status === 500 ? "Request failed" : "Invalid request" });
};
app.use(errorHandler);
