import { createHash, randomBytes } from "node:crypto";
import { getAddress, isAddress, verifyMessage } from "ethers";
import { Router, type RequestHandler } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db.js";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const random = () => randomBytes(32).toString("hex");
const origin = new URL(process.env.APP_ORIGIN ?? "http://127.0.0.1:5173");
export const auth = Router();

auth.post("/nonce", async (req, res) => {
  const { address } = z
    .object({ address: z.string().refine(isAddress).transform(getAddress) })
    .parse(req.body);
  const id = random();
  const message = [
    origin.host + " wants you to sign in with your Ethereum account:",
    address,
    "",
    "Sign in to TrustLock. This request transfers no tokens.",
    "",
    "URI: " + origin.origin,
    "Version: 1",
    "Chain ID: 202613",
    "Nonce: " + id,
    "Issued At: " + new Date().toISOString(),
    "Expiration Time: " + new Date(Date.now() + 300000).toISOString(),
  ].join("\n");
  await db.execute(sql`delete from challenges where expires <= now()`);
  await db.execute(sql`delete from sessions where expires <= now()`);
  await db.execute(
    sql`insert into challenges(id,address,message) values(${id},${address},${message})`,
  );
  res.json({ id, message });
});

auth.post("/verify", async (req, res) => {
  const { id, signature } = z
    .object({
      id: z.string().regex(/^[a-f0-9]{64}$/),
      signature: z.string().regex(/^0x[\da-fA-F]{130}$/),
    })
    .parse(req.body);
  const {
    rows: [challenge],
  } = await db.execute(sql`delete from challenges where id=${id}
    and expires > now() returning address,message`);
  let signer;
  try {
    if (challenge) signer = verifyMessage(String(challenge.message), signature);
  } catch {
    signer = undefined;
  }
  if (!signer || signer !== challenge?.address) {
    res.status(401).json({ error: "Invalid or expired signature" });
    return;
  }
  const token = random();
  await db.execute(
    sql`insert into sessions(digest,address) values(${digest(token)},${signer})`,
  );
  res.json({ token, address: signer, expiresIn: 3600 });
});

export const session: RequestHandler = async (req, res, next) => {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.get("Authorization") ?? "");
  if (match) {
    const hash = digest(match[1]);
    const {
      rows: [row],
    } = await db.execute(
      sql`select address from sessions where digest=${hash} and expires>now()`,
    );
    if (row) {
      res.locals.address = row.address;
      res.locals.session = hash;
      next();
      return;
    }
  }
  res.status(401).json({ error: "Sign in required" });
};

auth.post("/logout", session, async (_, res) => {
  await db.execute(
    sql`delete from sessions where digest=${res.locals.session}`,
  );
  res.sendStatus(204);
});
