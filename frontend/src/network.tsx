import { decodeRlp } from "ethers";
import { go, useData } from "./lib/api";
import { Button } from "./components/ui/button";

export interface Block {
  number: number;
  hash: string;
  parentHash: string;
  transactions: string[];
  gasUsed: string;
  timestamp: number;
  extraData: string;
}

function seals(block: Block) {
  try {
    const fields = decodeRlp(block.extraData);
    if (Array.isArray(fields) && fields.length === 5 && Array.isArray(fields[4]))
      return fields[4].length;
  } catch {
    // Other block formats may not carry QBFT data.
  }
  return null;
}

export function Charts({ quorum }: { quorum?: number }) {
  const { data, error } = useData<Block[]>("network/blocks?limit=21", undefined, 6000);
  if (!data || data.length < 2) return <p>{error ?? "Waiting for blocks…"}</p>;
  const blocks = [...data].reverse();
  const samples = blocks.slice(1).map((b, i) => {
    const seconds = b.timestamp - blocks[i].timestamp;
    return {
      height: b.number,
      seals: seals(b),
      rate: seconds > 0 ? b.transactions.length / seconds : null,
    };
  });
  const latest = samples[samples.length - 1];
  const age = Math.floor(Date.now() / 1000) - data[0].timestamp;
  return (
    <section className="panel">
      <h2>Block activity</h2>
      <p>Blocks {samples[0].height}–{latest.height} · Latest block {Math.max(0, age)}s ago</p>
      <div className="grid gap-6 md:grid-cols-2 mt-5">
        {(["seals", "rate"] as const).map(key => {
          const threshold = key === "seals" ? quorum : undefined;
          const max = Math.max(1, threshold ?? 0, ...samples.map(s => s[key] ?? 0));
          const format = (v: number | null) => v == null ? "Unavailable" : v.toFixed(key === "rate" ? 2 : 0);
          const label = key === "rate" ? "Transactions per second" : "QBFT commit seals";
          return (
            <div key={key}>
              <strong>{label} · {format(latest[key])}</strong>
              <p>{threshold ? "Current quorum " + threshold + " (dashed)" : "Scale 0–" + format(max)}</p>
              <div className="relative flex gap-1 h-28 mt-3 border-b">
                {samples.map(s => {
                  const title = "Block " + s.height + " · " + label + " " + format(s[key]);
                  return (
                    <a key={s.height} href={"#explorer/" + s.height} title={title} aria-label={title}
                       className="flex flex-1 items-end bg-[var(--soft)] hover:outline">
                      <span className="w-full bg-[var(--green)]" style={{ height: 100 * (s[key] ?? 0) / max + "%" }} />
                    </a>
                  );
                })}
                {threshold && <span className="absolute w-full border-t-2 border-dashed border-orange-500 pointer-events-none"
                  style={{ bottom: 100 * threshold / max + "%" }} />}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function Lookup() {
  return (
    <form className="panel flex flex-wrap items-center gap-3 mb-4" onSubmit={event => {
      event.preventDefault();
      const value = String(new FormData(event.currentTarget).get("query"));
      go(value.startsWith("0x") ? "tx/" + value : "explorer/" + Number(value));
    }}>
      <input className="flex-1 min-w-0" name="query" required pattern="[0-9]{1,15}|0x[a-fA-F0-9]{64}"
        aria-label="Block number or transaction hash" placeholder="Block number or transaction hash" />
      <Button type="submit">Look up</Button>
      <a href="#explorer">Latest blocks</a>
    </form>
  );
}
