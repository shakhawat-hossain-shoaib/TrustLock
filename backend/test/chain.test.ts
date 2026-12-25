import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { app } from "../src/app.js";
import { deployment, provider, sync } from "../src/chain.js";
import { migrate, pool } from "../src/db.js";

test("indexing is repeatable and API reports live chain data", async (t) => {
  await migrate();
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    provider.destroy();
    await pool.end();
  });
  await once(server, "listening");
  const info = server.address();
  assert(info && typeof info === "object");
  const get = async (path: string) => {
    const r = await fetch("http://127.0.0.1:" + info.port + "/api/" + path);
    assert.equal(r.status, 200, path);
    return r.json();
  };
  await sync();
  const count = async () =>
    (
      await pool.query("select count(*) from events where contract=$1", [
        deployment.address,
      ])
    ).rows[0].count;
  const before = await count();
  await sync();
  assert.equal(await count(), before);
  const { items } = await get("escrows");
  if (items.length) {
    const events = await get("escrows/" + items[0].id + "/history");
    assert.equal(events[0].kind, "Created");
    assert.equal(
      (await get("network/transactions/" + events[0].tx)).receipt.status,
      1,
    );
    assert.equal((await get("escrows/" + items[0].id)).buyer, items[0].buyer);
  }
  assert.equal((await get("network/stats")).chainId, "202613");
  assert((await get("network/validators")).length >= 4);
  assert((await get("network/nodes"))[0].height > 0);
  assert.equal((await get("network/blocks?limit=2")).length, 2);
  assert((await get("openapi.json")).paths["/escrows"]);
});
