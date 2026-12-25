import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Wallet } from "ethers";
import { app } from "../src/app.js";
import { migrate, pool } from "../src/db.js";

test("wallet sessions consume challenges once, reject replay and expire", async (t) => {
  await migrate();
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await pool.end();
  });
  await once(server, "listening");
  const info = server.address();
  assert(info && typeof info === "object");
  const request = (path: string, body?: object, token = "") =>
    fetch("http://127.0.0.1:" + info.port + "/api/" + path, {
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
      method: body ? "POST" : "GET",
    });
  const wallet = Wallet.createRandom();
  const challenge = async () =>
    (await request("auth/nonce", { address: wallet.address })).json();
  assert.equal((await request("auth/nonce", { address: "bad" })).status, 400);
  assert.equal((await request("users/me")).status, 401);
  const first = await challenge();
  const bad = await Wallet.createRandom().signMessage(first.message);
  assert.equal(
    (await request("auth/verify", { id: first.id, signature: bad })).status,
    401,
  );
  const { id, message } = await challenge();
  const proof = { id, signature: await wallet.signMessage(message) };
  const responses = await Promise.all([
    request("auth/verify", proof),
    request("auth/verify", proof),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
  const { token } = await responses.find((r) => r.ok)!.json();
  assert.equal(
    (await (await request("users/me", undefined, token)).json()).address,
    wallet.address,
  );
  assert.equal((await request("auth/logout", {}, token)).status, 204);
  assert.equal((await request("users/me", undefined, token)).status, 401);
  const last = await challenge();
  await pool.query("update challenges set expires=now() where id=$1", [
    last.id,
  ]);
  const expired = {
    id: last.id,
    signature: await wallet.signMessage(last.message),
  };
  assert.equal((await request("auth/verify", expired)).status, 401);
});
