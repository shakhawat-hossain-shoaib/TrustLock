import { useEffect, useState } from "react";
import { getAddress, parseEther, sha256 } from "ethers";
import { ArrowUpRight, FileCheck2 } from "lucide-react";
import { Button } from "./components/ui/button";
import {
  api,
  contracts,
  date,
  go,
  short,
  states,
  units,
  useData,
  type Agreement,
  type Session,
  type Send,
  type Run,
} from "./lib/api";

export function List({ items }: { items: Agreement[] }) {
  return (
    <section className="panel flush">
      <div className="line tablehead">
        <span>Agreement</span>
        <span>Buyer</span>
        <span>Seller</span>
        <span>Amount</span>
        <span>Status</span>
        <span />
      </div>
      {items.map((a) => (
        <a key={a.id} href={"#escrow/" + a.id} className="line rowlink">
          <strong>TL-{a.id.padStart(4, "0")}</strong>
          <code>{short(a.buyer)}</code>
          <code>{short(a.seller)}</code>
          <b>{units(a.amount)} TLT</b>
          <span>
            <i className={"tag state" + a.state}>{states[+a.state]}</i>
          </span>
          <ArrowUpRight size={16} />
        </a>
      ))}
      {!items.length && <p className="p-7">No matching agreements.</p>}
    </section>
  );
}

type Props = { session: Session; send: Send; run: Run };
export function Create({ send, run }: Props) {
  return (
    <form
      className="panel fields"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(async () => {
          const file = f.get("terms") as File;
          const d = Date.parse(String(f.get("delivery"))) / 1000,
            r = Date.parse(String(f.get("review"))) / 1000;
          const amount = parseEther(String(f.get("amount")));
          if (d <= Date.now() / 1000 || r <= d || amount <= 0n)
            throw new Error("Check the amount and order of deadlines.");
          await send(
            "create",
            [
              getAddress(String(f.get("seller"))),
              getAddress(String(f.get("arbitrator"))),
              sha256(new Uint8Array(await file.arrayBuffer())),
              amount,
              d,
              r,
            ],
            "Create agreement for " + units(amount) + " TLT",
          );
          go("dashboard");
        });
      }}
    >
      <h2>Agreement terms</h2>
      <label>
        Seller address
        <input required name="seller" placeholder="0x…" />
      </label>
      <label>
        Arbitrator address
        <input required name="arbitrator" placeholder="0x…" />
      </label>
      <label>
        Amount in TLT
        <input required name="amount" inputMode="decimal" placeholder="0.00" />
      </label>
      <label>
        Terms document
        <input type="file" name="terms" required />
      </label>
      <p>
        Only the SHA-256 hash goes on chain. Share the original terms privately.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Delivery deadline
          <input required type="datetime-local" name="delivery" />
        </label>
        <label>
          Review deadline
          <input required type="datetime-local" name="review" />
        </label>
      </div>
      <p>
        Times use your local timezone. After 30 days without a ruling, disputed
        funds can be refunded.
      </p>
      <Button>Create escrow</Button>
    </form>
  );
}

export function History({ id }: { id: string }) {
  const { data, error } = useData<any[]>("escrows/" + id + "/history");
  return (
    <section className="panel">
      <h2>Transaction history</h2>
      {error ??
        data?.map((e) => (
          <a key={e.tx + e.position} className="record" href={"#tx/" + e.tx}>
            <b>{e.kind === "Transition" ? states[+e.payload.state] : e.kind}</b>
            <span>Block {e.block}</span>
            <code>{short(e.tx)}</code>
          </a>
        )) ??
        "Loading…"}
    </section>
  );
}
function Evidence({
  id,
  session,
  send,
  run,
  canWrite,
}: Props & { id: string; canWrite: boolean }) {
  const path = "escrows/" + id + "/evidence";
  const { data, error } = useData<any[]>(path, session.token, 5000);
  const [file, set] = useState<File>();
  return (
    <section className="panel fields">
      <h2>Evidence</h2>
      {canWrite && (
        <>
          <label>
            PDF, PNG or plain text · 5 MiB maximum
            <input
              type="file"
              accept=".txt,.pdf,.png"
              onChange={(e) => set(e.target.files?.[0])}
            />
          </label>
          <Button
            disabled={!file}
            onClick={() =>
              run(async () => {
                if (
                  !file ||
                  file.size === 0 ||
                  file.size > 5242880 ||
                  !["application/pdf", "image/png", "text/plain"].includes(
                    file.type,
                  )
                )
                  throw new Error("Select a supported file up to 5 MiB.");
                const digest = sha256(new Uint8Array(await file.arrayBuffer()));
                const { escrow } = await contracts(session);
                if (!(await escrow.evidence(id, digest)))
                  await send(
                    "submitEvidence",
                    [id, digest],
                    "Publish file digest " + digest,
                  );
                await api(
                  path,
                  {
                    method: "POST",
                    body: file,
                    headers: { "Content-Type": file.type },
                  },
                  session.token,
                );
                set(undefined);
              })
            }
          >
            Commit and upload
          </Button>
        </>
      )}
      {error ??
        data?.map((item) => (
          <Button
            variant="outline"
            key={item.id}
            onClick={() =>
              run(async () => {
                const r = await fetch("/api/" + path + "/" + item.id, {
                  headers: { Authorization: "Bearer " + session.token },
                });
                if (!r.ok)
                  throw new Error(
                    "Evidence unavailable or integrity check failed.",
                  );
                const bytes = await r.arrayBuffer();
                if (sha256(new Uint8Array(bytes)) !== item.digest)
                  throw new Error("File integrity check failed.");
                const a = document.createElement("a");
                a.href = URL.createObjectURL(new Blob([bytes]));
                a.download = "verified-" + item.id;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 5000);
              })
            }
          >
            <FileCheck2 size={16} /> Verify and download {short(item.digest)}
          </Button>
        ))}
    </section>
  );
}

export function Detail({
  id,
  session,
  send,
  run,
}: {
  id: string;
  session?: Session;
  send: Send;
  run: Run;
}) {
  const { data: a, error } = useData<Agreement>(
    "escrows/" + id,
    undefined,
    4000,
  );
  if (!a) return <p>{error ?? "Loading agreement…"}</p>;
  const buyer = session?.address === a.buyer,
    seller = session?.address === a.seller,
    arb = session?.address === a.arbitrator;
  const stage = +a.state,
    participant = buyer || seller;
  const deadline = Number(
    stage === 4 ? a.arbitrationBy : stage === 3 ? a.reviewBy : a.deliveryBy,
  );
  const expired = Date.now() / 1000 >= deadline;
  const button = (title: string, method: string, ...args: unknown[]) => (
    <Button
      onClick={() =>
        run(() =>
          send(method, [id, ...args], title + " · " + units(a.amount) + " TLT"),
        )
      }
    >
      {title}
    </Button>
  );
  return (
    <div className="stack">
      <section className="panel fields">
        <div className="flex justify-between items-center">
          <h2>{units(a.amount)} TLT</h2>
          <i className={"tag state" + a.state}>{states[stage]}</i>
        </div>
        {(["buyer", "seller", "arbitrator", "terms"] as const).map((k) => (
          <div key={k}>
            <p className="capitalize">{k}</p>
            <code>{a[k]}</code>
          </div>
        ))}
        <p>
          Deliver by {date(a.deliveryBy)} · Review by {date(a.reviewBy)}
        </p>
        {stage === 4 && <p>Arbitration closes {date(a.arbitrationBy)}</p>}
        <div className="flex flex-wrap gap-2">
          {seller &&
            stage === 0 &&
            !expired &&
            button("Accept terms", "accept")}
          {participant && stage < 2 && button("Cancel agreement", "cancel")}
          {buyer && stage === 1 && !expired && (
            <>
              <Button
                variant="outline"
                onClick={() =>
                  run(async () =>
                    send(
                      "approve",
                      [(await contracts(session!)).escrow.target, a.amount],
                      "Approve " + units(a.amount) + " TLT",
                      "token",
                    ),
                  )
                }
              >
                Approve TLT
              </Button>
              {button("Deposit", "fund")}
            </>
          )}
          {seller &&
            stage === 2 &&
            !expired &&
            button("Mark delivered", "deliver")}
          {buyer && stage === 3 && button("Release payment", "confirm")}
          {participant &&
            [2, 3].includes(stage) &&
            !expired &&
            button("Raise dispute", "dispute")}
          {arb && stage === 4 && !expired && (
            <>
              {button("Pay seller", "resolve", true)}
              {button("Refund buyer", "resolve", false)}
            </>
          )}
          {session &&
            [2, 3, 4].includes(stage) &&
            expired &&
            button(
              stage === 3 ? "Release overdue payment" : "Claim refund",
              "expire",
            )}
        </div>
      </section>
      {session && (participant || arb) && +a.arbitrationBy > 0 && (
        <Evidence
          {...{ id, session, send, run }}
          canWrite={participant && stage === 4 && !expired}
        />
      )}
      <History id={id} />
    </div>
  );
}

export function Tokens({ session, run, send }: Props) {
  const [balance, set] = useState("…");
  useEffect(() => {
    let live = true;
    const load = () =>
      contracts(session)
        .then(({ token }) => token.balanceOf(session.address))
        .then((v) => {
          if (live) set(units(v));
        })
        .catch(() => set("Unavailable"));
    load();
    const t = setInterval(load, 7000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [session]);
  return (
    <form
      className="panel fields"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(async () => {
          const recipient = getAddress(String(f.get("to")));
          const amount = parseEther(String(f.get("value")));
          if (amount <= 0n) throw new Error("Enter a positive amount.");
          await send(
            "transfer",
            [recipient, amount],
            "Send " + units(amount) + " TLT to " + recipient,
            "token",
          );
        });
      }}
    >
      <p>Available balance</p>
      <h2>{balance} TLT</h2>
      <label>
        Recipient
        <input required name="to" placeholder="0x…" />
      </label>
      <label>
        Amount
        <input required name="value" inputMode="decimal" />
      </label>
      <Button>Transfer TLT</Button>
    </form>
  );
}
