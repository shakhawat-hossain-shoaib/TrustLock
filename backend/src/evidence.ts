import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import express, { Router, type RequestHandler } from "express";
import { z } from "zod";
import { session } from "./auth.js";
import { agreement, agreementId, deployment, escrow } from "./chain.js";
import { pool, root } from "./db.js";

const folder = process.env.EVIDENCE_DIR ?? root + "/evidence";
const key = Buffer.from(
  readFileSync(
    process.env.EVIDENCE_KEY_FILE ?? root + "/private/evidence_key",
    "utf8",
  ).trim(),
  "hex",
);
if (key.length !== 32) throw new Error("Expected a 32-byte evidence key");
const contract = deployment.address;
const digestOf = (data: Buffer) =>
  "0x" + createHash("sha256").update(data).digest("hex");
export function seal(data: Buffer, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
export function open(data: Buffer, context: string) {
  const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]);
}
export function valid(data: Buffer, mime: string) {
  if (!Buffer.isBuffer(data) || !data.length || data.length > 5 * 1024 * 1024)
    return false;
  if (mime === "application/pdf")
    return (
      data.subarray(0, 5).toString() === "%PDF-" &&
      data.subarray(-1024).includes("%%EOF")
    );
  if (mime === "image/png")
    return (
      data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
      data.subarray(-12).includes("IEND")
    );
  if (mime !== "text/plain") return false;
  try {
    return !new TextDecoder("utf-8", { fatal: true })
      .decode(data)
      .includes("\0");
  } catch {
    return false;
  }
}
const audit = (id: string, actor: string, action: string) =>
  pool.query(
    "insert into evidence_access(contract,agreement,actor,action) values($1,$2,$3,$4)",
    [contract, id, actor, action],
  );
const access: RequestHandler = async (req, res, next) => {
  const id = agreementId.parse(req.params.id);
  const actor = res.locals.address;
  if (BigInt(id) > (await escrow.count())) {
    res.sendStatus(404);
    return;
  }
  const a = await agreement(id);
  const party = [a.buyer, a.seller].includes(actor);
  if (
    req.method === "POST"
      ? !party || a.state !== 4n
      : !party && actor !== a.arbitrator
  ) {
    await audit(id, actor, "denied");
    res.sendStatus(403);
    return;
  }
  res.locals.id = id;
  next();
};
export const evidence = Router();
const path = "/escrows/:id/evidence";
evidence.get(path, session, access, async (_, res) => {
  const { id, address } = res.locals;
  const result = await pool.query(
    "select id,actor,digest,mime,created from evidence where contract=$1 and agreement=$2 order by created",
    [contract, id],
  );
  await audit(id, address, "list");
  res.json(result.rows);
});
evidence.post(
  path,
  session,
  access,
  express.raw({ type: "*/*", limit: "5mb", inflate: false }),
  async (req, res) => {
    const { id, address } = res.locals;
    const mime = req.get("Content-Type")?.split(";")[0] ?? "";
    if (!valid(req.body, mime)) {
      res.sendStatus(415);
      return;
    }
    const digest = digestOf(req.body);
    const logs = await escrow.queryFilter(
      escrow.filters.Evidence(id, address),
      deployment.block,
    );
    if (!logs.some((log) => "args" in log && log.args.digest === digest)) {
      await audit(id, address, "missing commitment");
      res.sendStatus(409);
      return;
    }
    const file = randomUUID();
    const context = JSON.stringify([contract, id, address, file, digest, mime]);
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const db = await pool.connect();
    try {
      await db.query("begin");
      const result = await db.query(
        `insert into evidence(id,contract,agreement,actor,digest,mime)
      values($1,$2,$3,$4,$5,$6) on conflict do nothing returning id`,
        [file, contract, id, address, digest, mime],
      );
      if (!result.rowCount) {
        await db.query("rollback");
        res.sendStatus(409);
        return;
      }
      await writeFile(folder + "/" + file, seal(req.body, context), {
        flag: "wx",
        mode: 0o600,
      });
      await db.query("commit");
    } catch (err) {
      await db.query("rollback");
      throw err;
    } finally {
      db.release();
    }
    await audit(id, address, "stored " + file);
    res.status(201).json({ id: file, digest });
  },
);
evidence.get(path + "/:file", session, access, async (req, res) => {
  const { id, address } = res.locals;
  const file = z.uuid().parse(req.params.file);
  const {
    rows: [item],
  } = await pool.query(
    "select * from evidence where contract=$1 and agreement=$2 and id=$3",
    [contract, id, file],
  );
  if (!item) {
    res.sendStatus(404);
    return;
  }
  const context = JSON.stringify([
    contract,
    id,
    item.actor,
    file,
    item.digest,
    item.mime,
  ]);
  const committed = await escrow.evidence(id, item.digest);
  let data: Buffer;
  try {
    data = open(await readFile(folder + "/" + file), context);
    if (!committed || digestOf(data) !== item.digest)
      throw new Error("Integrity failure");
  } catch {
    await audit(id, address, "integrity failure " + file);
    res.sendStatus(409);
    return;
  }
  await audit(id, address, "read " + file);
  res
    .attachment("evidence-" + file)
    .type("application/octet-stream")
    .send(data);
});
