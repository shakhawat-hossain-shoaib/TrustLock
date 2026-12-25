import { app, log } from "./app.js";
import { migrate, pool } from "./db.js";

await migrate();
const server = app.listen(Number(process.env.PORT ?? 3001), "127.0.0.1", () => log.info("API listening"));
for (const event of ["SIGINT","SIGTERM"]) process.once(event, () => {
  server.close(() => void pool.end());
});
