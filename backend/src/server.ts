import { sync, provider } from "./chain.js";
import { app, log } from "./app.js";
import { migrate, pool } from "./db.js";

// pg removes broken idle clients. The next checkout opens a fresh connection.
pool.on("error", (error) => {
  log.warn({ type: error.name }, "Idle database connection closed");
});
await migrate();
await sync();
let running = false;
const timer = setInterval(async () => {
  if (running) return;
  running = true;
  try {
    await sync();
  } catch {
    log.error("Indexer failed");
  } finally {
    running = false;
  }
}, 4000);
const server = app.listen(Number(process.env.PORT ?? 3001), "127.0.0.1", () =>
  log.info("API listening"),
);
for (const event of ["SIGINT", "SIGTERM"])
  process.once(event, () => {
    clearInterval(timer);
    provider.destroy();
    server.close(() => void pool.end());
  });
