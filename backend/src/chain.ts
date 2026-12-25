import { readFileSync } from "node:fs";
import { Contract, JsonRpcProvider, getAddress } from "ethers";
import { Router } from "express";
import { z } from "zod";
import { pool, root } from "./db.js";

const load = (path: string) =>
  JSON.parse(readFileSync(root + "/" + path, "utf8"));
const settings = load("config/network.json");
const base = settings.base ?? 9544;
export const provider = new JsonRpcProvider("http://127.0.0.1:" + (base + 1));
export const deployment = load("deployments/Escrow.json");
const token = load("deployments/TrustLockToken.json");
export const escrow = new Contract(
  deployment.address,
  deployment.abi,
  provider,
);
export const agreementId = z.string().regex(/^[1-9]\d{0,17}$/);
export const hash = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const json = (x: unknown) =>
  JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));

export async function sync() {
  if (
    (await provider.getNetwork()).chainId !== 202613n ||
    (await escrow.token()) !== token.address
  )
    throw new Error("Unexpected escrow network");
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select pg_advisory_xact_lock(202614)");
    const {
      rows: [cursor],
    } = await db.query("select * from cursors where contract=$1", [
      deployment.address,
    ]);
    if (
      cursor &&
      (await provider.getBlock(cursor.height))?.hash !== cursor.hash
    )
      throw new Error("Recorded block diverged");
    let start = cursor ? cursor.height + 1 : deployment.block;
    const head = await provider.getBlockNumber();
    while (start <= head) {
      const end = Math.min(head, start + 499);
      const logs = await provider.getLogs({
        address: deployment.address,
        fromBlock: start,
        toBlock: end,
      });
      for (const log of logs) {
        const event = escrow.interface.parseLog(log);
        if (!event) throw new Error("Unrecognized escrow event");
        await db.query(
          `insert into events values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`,
          [
            deployment.address,
            log.transactionHash,
            log.index,
            log.blockNumber,
            String(event.args.id),
            event.name,
            json(event.args.toObject()),
          ],
        );
      }
      const block = await provider.getBlock(end);
      if (!block?.hash) throw new Error("Block unavailable");
      await db.query(
        `insert into cursors values($1,$2,$3) on conflict(contract)
        do update set height=excluded.height, hash=excluded.hash`,
        [deployment.address, end, block.hash],
      );
      start = end + 1;
    }
    await db.query("commit");
  } catch (error) {
    await db.query("rollback");
    throw error;
  } finally {
    db.release();
  }
}

export async function agreement(id: string) {
  const a = await escrow.agreement(id);
  return { id, ...a.toObject() };
}

export const chain = Router();
chain.get("/contracts", (_, res) => res.json({ escrow: deployment, token }));
chain.get("/escrows", async (req, res) => {
  const page = z.coerce
    .number()
    .int()
    .min(0)
    .max(100000)
    .parse(req.query.page ?? 0);
  const count = Number(await escrow.count());
  const last = Math.max(0, count - page * 25);
  const ids = Array.from({ length: Math.min(last, 25) }, (_, i) =>
    String(last - i),
  );
  res.json({ count, items: await Promise.all(ids.map(agreement)) });
});
chain.get("/escrows/:id", async (req, res) => {
  const id = agreementId.parse(req.params.id);
  if (BigInt(id) > (await escrow.count())) {
    res.sendStatus(404);
    return;
  }
  res.json(await agreement(id));
});
chain.get("/escrows/:id/history", async (req, res) => {
  const id = agreementId.parse(req.params.id);
  const data = await pool.query(
    `select tx,position,block,kind,payload from events
    where contract=$1 and agreement=$2 order by block,position`,
    [deployment.address, id],
  );
  res.json(data.rows);
});

async function rpc(port: number, method: string, params: unknown[] = []) {
  const r = await fetch("http://127.0.0.1:" + port, {
    method: "POST",
    signal: AbortSignal.timeout(3000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await r.json();
  if (data.result == null) throw new Error("RPC unavailable");
  return data.result;
}
const nodes = () =>
  Promise.all(
    Array.from({ length: settings.nodes }, async (_, i) => {
      const port = base + i + 1;
      try {
        const [height, peers, syncing] = await Promise.all(
          ["eth_blockNumber", "net_peerCount", "eth_syncing"].map((method) =>
            rpc(port, method),
          ),
        );
        return {
          node: i + 1,
          height: Number(height),
          peers: Number(peers),
          syncing,
        };
      } catch {
        return { node: i + 1, offline: true };
      }
    }),
  );
const validators = async (): Promise<string[]> =>
  (await rpc(base + 1, "qbft_getValidatorsByBlockNumber", ["latest"])).map(
    getAddress,
  );
chain.get("/network/nodes", async (_, res) => res.json(await nodes()));
chain.get("/network/validators", async (_, res) =>
  res.json(await validators()),
);
chain.get("/network/blocks", async (req, res) => {
  const head = await provider.getBlockNumber();
  const end = z.coerce
    .number()
    .int()
    .min(0)
    .max(head)
    .parse(req.query.end ?? head);
  const limit = z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .parse(req.query.limit ?? 15);
  const list = await Promise.all(
    Array.from({ length: Math.min(end + 1, limit) }, (_, i) =>
      provider.getBlock(end - i),
    ),
  );
  res.json(list);
});
chain.get("/network/transactions/:hash", async (req, res) => {
  const tx = hash.parse(req.params.hash);
  const transaction = await provider.getTransaction(tx);
  if (!transaction) {
    res.sendStatus(404);
    return;
  }
  res.json({ transaction, receipt: await provider.getTransactionReceipt(tx) });
});
chain.get("/network/stats", async (_, res) => {
  const [height, set, network] = await Promise.all([
    provider.getBlockNumber(),
    validators(),
    provider.getNetwork(),
  ]);
  const cursor = await pool.query(
    "select height from cursors where contract=$1",
    [deployment.address],
  );
  res.json({
    height,
    chainId: network.chainId,
    validators: set.length,
    quorum: Math.ceil((2 * set.length) / 3),
    indexed: cursor.rows[0]?.height ?? null,
    locked: await escrow.locked(),
  });
});
