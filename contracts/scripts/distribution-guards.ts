import { closeSync, fsyncSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { MaxUint256, parseUnits } from "ethers";

export class Refused extends Error {}

export function requireLab(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Refused(message);
}

export function units(text: string, decimals: number) {
  requireLab(typeof text === "string" && text.length <= 160 &&
    /^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(text) &&
    (text.split(".")[1]?.length ?? 0) <= decimals, "Invalid decimal TLT amount");
  const amount = parseUnits(text, decimals);
  requireLab(amount > 0n && amount <= MaxUint256, "Amount outside token range");
  return amount;
}

// Reserve before broadcasting. Even an ambiguous network failure must not cause a second send.
export function reserve(dir: string, token: string, from: string, to: string,
                        amount: bigint, hash: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = dir + "/" + [token, from, to, amount].join("-").toLowerCase() + ".json";
  try {
    const fd = openSync(path, "wx", 0o600);
    try {
      writeFileSync(fd, JSON.stringify({hash, token, from, to, units: String(amount)}));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {
    throw new Refused("Transfer already reserved or journal unavailable. Inspect " + path);
  }
}
