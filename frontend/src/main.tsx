import { Charts, Lookup, type Block } from "./network";
import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  Blocks,
  ChartNoAxesCombined,
  ChevronRight,
  Coins,
  FileText,
  History as Clock,
  LayoutGrid,
  Menu,
  Moon,
  Plus,
  Scale,
  Settings,
  ShieldCheck,
  Sun,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { Create, Detail, History, List, Tokens } from "./agreements";
import {
  contracts,
  go,
  injected,
  login,
  post,
  short,
  units,
  useData,
  type Agreement,
  type Role,
  type Session,
  type Send,
  type Run,
} from "./lib/api";
import "./style.css";

const links = [
  ["dashboard", "Overview", LayoutGrid],
  ["agreements", "Agreements", FileText],
  ["disputes", "Disputes", Scale],
  ["history", "Transactions", Clock],
  ["tokens", "Token wallet", Coins],
  ["network", "Network", Activity],
  ["explorer", "Explorer", Blocks],
  ["settings", "Settings", Settings],
] as const;
const roles = ["auditor", "buyer", "seller", "arbitrator"] as const;
const names: Record<string, string> = {
  ...Object.fromEntries(links.map(([k, v]) => [k, v])),
  create: "Create escrow",
  escrow: "Agreement",
  wallet: "Wallet access",
  tx: "Transaction",
  home: "TrustLock",
  ...Object.fromEntries(
    roles.map((k) => [k, k[0].toUpperCase() + k.slice(1) + " dashboard"]),
  ),
};

function App() {
  const [route, routeTo] = useState(location.hash.slice(1) || "home");
  const [screen, part] = route.split("/");
  const [session, setSession] = useState<Session>();
  const [dark, toggle] = useState(localStorage.theme === "dark");
  const [menu, open] = useState(false);
  const [epoch, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, notify] = useState("");
  const [search, filter] = useState("");
  const page =
    Number.isSafeInteger(Number(part)) &&
    Number(part) > 0 &&
    [
      "agreements",
      "history",
      "buyer",
      "seller",
      "arbitrator",
      "disputes",
      "auditor",
    ].includes(screen)
      ? Number(part)
      : 0;
  const { data, error } = useData<{ count: number; items: Agreement[] }>(
    "escrows?page=" + page,
  );
  const { data: stats } = useData<{
    height: number;
    validators: number;
    quorum: number;
    locked: string;
  }>("network/stats", undefined, 6000);
  const address = session?.address;
  useEffect(() => {
    const change = () => {
      routeTo(location.hash.slice(1) || "home");
      open(false);
      filter("");
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    if (!session) return;
    const clear = () => {
      setSession(undefined);
      notify("Wallet or session changed. Sign in again.");
      void post("auth/logout", {}, session.token).catch(() => {});
    };
    const wallet = injected();
    const timer = setTimeout(clear, 3600000);
    wallet?.on("accountsChanged", clear);
    wallet?.on("chainChanged", clear);
    return () => {
      clearTimeout(timer);
      wallet?.removeListener("accountsChanged", clear);
      wallet?.removeListener("chainChanged", clear);
    };
  }, [session]);
  const run: Run = async (task) => {
    if (busy) return;
    setBusy(true);
    notify("");
    try {
      await task();
    } catch (e: any) {
      notify(
        e.code === "ACTION_REJECTED"
          ? "Wallet request declined."
          : (e.shortMessage ?? e.message).slice(0, 200),
      );
    } finally {
      setBusy(false);
    }
  };
  const send: Send = async (method, args, label, asset = "escrow") => {
    if (!session) throw new Error("Sign in first.");
    if (
      !confirm(
        label +
          " on TrustLock devnet? Confirmed transactions cannot be undone.",
      )
    )
      throw new Error("Cancelled.");
    const contract = (await contracts(session))[asset];
    const tx = await contract[method](...args, { gasPrice: 0n, type: 0 });
    notify("Pending · " + tx.hash);
    const receipt = await tx.wait(1, 90000);
    if (receipt?.status !== 1) throw new Error("Transaction failed.");
    refresh((n) => n + 1);
    notify("Confirmed in block " + receipt.blockNumber + " · " + tx.hash);
  };
  const connect = () =>
    run(async () => {
      if (session) {
        setSession(undefined);
        await post("auth/logout", {}, session.token);
        notify("Session closed.");
        return;
      }
      setSession(await login());
      go("dashboard");
    });
  const theme = (
    <Button
      variant="ghost"
      aria-label="Toggle theme"
      onClick={() => toggle(!dark)}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </Button>
  );
  const wallet = (
    <Button variant="outline" onClick={connect} disabled={busy}>
      <Wallet size={16} />
      {session ? "Disconnect " + short(session.address) : "Connect wallet"}
    </Button>
  );
  const brand = (
    <a className="brand" href="#home">
      <span>
        <ShieldCheck size={23} />
      </span>
      TrustLock
    </a>
  );
  const signIn = (
    <section className="panel fields">
      <Wallet />
      <h2>Sign in with MetaMask</h2>
      <p>
        Use an authorized development wallet. Your signature starts a one-hour
        session. All transfers require a separate confirmation.
      </p>
      {wallet}
    </section>
  );
  const toast = (note || busy) && (
    <div role="status" className="toast">
      <span>{note || "Waiting for confirmation…"}</span>
      {!busy && (
        <button onClick={() => notify("")} aria-label="Dismiss">
          <X size={18} />
        </button>
      )}
    </div>
  );
  if (screen === "home")
    return (
      <div className="landing">
        <header>
          {brand}
          <div className="flex">
            {theme}
            <Button asChild variant="outline">
              <a href="#dashboard">
                Open app <ArrowRight size={16} />
              </a>
            </Button>
          </div>
        </header>
        <main>
          <div className="intro">
            <div>
              <div className="eyebrow">PRIVATE ESCROW · BESU QBFT</div>
              <h1>
                Clear terms.
                <br />
                Secure <em>handoffs.</em>
              </h1>
              <p>
                Lock simulated tokens against an agreement. Release payment on
                delivery or bring a dispute to your chosen arbitrator.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button asChild>
                  <a href="#dashboard">
                    Explore workspace <ArrowRight size={17} />
                  </a>
                </Button>
                {wallet}
              </div>
            </div>
            <section className="illustration">
              <div className="rings" />
              <ShieldCheck size={116} strokeWidth={1.3} />
              <div className="ticket">
                <small>ESCROW NETWORK</small>
                <strong>TrustLock devnet</strong>
                <span>
                  {stats
                    ? stats.validators + " validators · Block " + stats.height
                    : "Connecting to Besu…"}
                </span>
              </div>
            </section>
          </div>
          <div className="steps">
            {["Agree on terms", "Lock the tokens", "Confirm delivery"].map(
              (s, i) => (
                <div key={s}>
                  <small>0{i + 1}</small>
                  <h2>{s}</h2>
                </div>
              ),
            )}
          </div>
        </main>
        {toast}
      </div>
    );
  const role = roles.includes(screen as any) ? screen : "auditor";
  const items = (data?.items ?? [])
    .filter((a) =>
      screen === "disputes"
        ? a.state === "4"
        : role === "auditor" || a[role as Role] === address,
    )
    .filter((a) =>
      [a.id, a.buyer, a.seller, a.arbitrator]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  const pages = (
    <div className="flex gap-4 my-4">
      {page > 0 && <a href={"#" + screen + "/" + (page - 1)}>Previous</a>}
      {data && data.count > (page + 1) * 25 && (
        <a href={"#" + screen + "/" + (page + 1)}>Next</a>
      )}
    </div>
  );
  const overview = screen === "dashboard" || roles.includes(screen as any);
  const props = { session: session!, run, send };
  function body() {
    if (screen === "settings")
      return (
        <div className="panel fields">
          <h2>Preferences</h2>
          <div>Appearance {theme}</div>
          <p>TrustLock devnet · 202613 · Simulated TLT only</p>
          {wallet}
        </div>
      );
    if (screen === "wallet" && session)
      return <section className="panel">{wallet}</section>;
    if (
      screen === "wallet" ||
      (!session &&
        (["create", "tokens"].includes(screen) || role !== "auditor"))
    )
      return signIn;
    if (screen === "create") return <Create {...props} />;
    if (screen === "tokens") return <Tokens {...props} />;
    if (screen === "escrow") return <Detail id={part} {...props} />;
    if (screen === "history")
      return (
        <div className="stack">
          {error ??
            items.map((a) => (
              <details className="panel" key={a.id}>
                <summary>Agreement #{a.id}</summary>
                <ActivityLog id={a.id} />
              </details>
            ))}
          {pages}
        </div>
      );
    if (screen === "network") return <Network quorum={stats?.quorum} />;
    if (screen === "explorer" || screen === "tx")
      return (
        <div>
          <Lookup />
          <Explorer hash={screen === "tx" ? part : undefined}
            height={screen === "explorer" ? part : undefined} />
        </div>
      );
    return (
      <>
        {overview && (
          <>
            <div className="tabs">
              {roles.map((k) => (
                <a
                  key={k}
                  className={role === k ? "chosen" : ""}
                  href={"#" + k}
                >
                  {k}
                </a>
              ))}
            </div>
            <div className="metrics">
              <section className="featured">
                <div className="rings" />
                <span>Network funds locked</span>
                <strong>
                  {stats ? units(stats.locked) : "—"} <small>TLT</small>
                </strong>
                <a href="#tokens">
                  Token wallet <ChevronRight size={15} />
                </a>
              </section>
              <section>
                <FileText size={19} />
                <span>Total agreements</span>
                <strong>{data?.count ?? "—"}</strong>
              </section>
              <section>
                <ChartNoAxesCombined size={19} />
                <span>Latest block</span>
                <strong>{stats?.height.toLocaleString() ?? "—"}</strong>
              </section>
            </div>
          </>
        )}
        <div className="sectiontitle">
          <h2>
            {overview
              ? "Recent agreements"
              : screen === "disputes"
                ? "Open disputes"
                : "Escrow agreements"}
          </h2>
          <input
            placeholder="Filter by ID or address"
            aria-label="Filter agreements"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : data ? (
          <List items={items} />
        ) : (
          <p>Reading the ledger…</p>
        )}
        {screen !== "dashboard" ? (
          pages
        ) : (
          <a className="more" href="#agreements">
            All agreements <ArrowRight size={15} />
          </a>
        )}
      </>
    );
  }
  return (
    <div className="shell">
      <aside className={menu ? "open" : ""}>
        {brand}
        <nav>
          {links.map(([id, title, Icon]) => (
            <a
              key={id}
              href={"#" + id}
              className={
                screen === id || (id === "dashboard" && overview)
                  ? "active"
                  : ""
              }
            >
              <Icon size={18} />
              {title}
            </a>
          ))}
        </nav>
        <a className="network" href="#network">
          <span className={stats ? "dot" : "off"} />
          {stats ? "Devnet connected" : "Checking devnet"}
          <small>
            {stats
              ? stats.validators + " validators · QBFT"
              : "Waiting for RPC"}
          </small>
        </a>
      </aside>
      <div className="workspace">
        <header>
          <button
            className="mobile"
            onClick={() => open(!menu)}
            aria-label="Navigation"
          >
            {menu ? <X /> : <Menu />}
          </button>
          <span className="crumb">Workspace / {names[screen]}</span>
          <div className="flex">
            {theme}
            {wallet}
          </div>
        </header>
        <main>
          <div className="title">
            <h1>
              {names[screen]} {screen === "escrow" && "#" + part}
            </h1>
            {screen !== "create" && (
              <Button asChild>
                <a href="#create">
                  <Plus size={17} />
                  New escrow
                </a>
              </Button>
            )}
          </div>
          <fieldset key={epoch + route} disabled={busy}>
            {body()}
          </fieldset>
        </main>
      </div>
      {toast}
    </div>
  );
}

function ActivityLog({ id }: { id: string }) {
  const [active, set] = useState(false);
  return (
    <div
      ref={(element) => {
        if (!element) return;
        const parent = element.parentElement as HTMLDetailsElement;
        const update = () => set(parent.open);
        parent.addEventListener("toggle", update);
        return () => parent.removeEventListener("toggle", update);
      }}
    >
      {active && <History id={id} />}
    </div>
  );
}
function Network({ quorum }: { quorum?: number }) {
  const nodes =
    useData<
      { node: number; height?: number; peers?: number; syncing?: boolean }[]
    >("network/nodes");
  const validators = useData<string[]>("network/validators");
  return (
    <div className="stack">
      <Charts quorum={quorum} />
      <section className="panel">
        <h2>QBFT nodes</h2>
        {nodes.error ??
          nodes.data?.map((n) => (
            <div className="record" key={n.node}>
              <b>Node {n.node}</b>
              <span>
                {n.height == null
                  ? "Offline"
                  : n.syncing
                    ? "Syncing"
                    : "Block " + n.height}
              </span>
              <span>{n.peers ?? "—"} peers</span>
            </div>
          ))}
      </section>
      <section className="panel">
        <h2>Validators</h2>
        {validators.error ??
          validators.data?.map((v) => (
            <code className="block py-2" key={v}>
              {v}
            </code>
          ))}
      </section>
    </div>
  );
}
function Explorer({ hash, height }: { hash?: string; height?: string }) {
  const tx = useData<{
    transaction: { blockNumber: number; from: string; to: string };
    receipt?: { gasUsed: string; status: number };
  }>(hash && /^0x[a-fA-F0-9]{64}$/.test(hash) ? "network/transactions/" + hash : "");
  const { data, error } = useData<Block[]>(
    hash ? "" : height ? "network/blocks?limit=1&end=" + encodeURIComponent(height) : "network/blocks",
  );
  if (hash) {
    if (!/^0x[a-fA-F0-9]{64}$/.test(hash)) return <p>Invalid transaction hash.</p>;
    if (!tx.data) return <p>{tx.error ?? "Reading transaction…"}</p>;
    const { transaction, receipt } = tx.data;
    return (
      <section className="panel fields">
        <code>{hash}</code>
        <p>
          {receipt && <a href={"#explorer/" + transaction.blockNumber}>
            Block {transaction.blockNumber} · Gas {receipt.gasUsed} ·{" "}
          </a>}
          {receipt ? (receipt.status ? "Confirmed" : "Failed") : "Pending"}
        </p>
        <code>
          {transaction.from} → {transaction.to ?? "Contract creation"}
        </code>
      </section>
    );
  }
  return (
    <section className="panel">
      {error ??
        data?.map((b) => (
          <details key={b.hash} open={!!height}>
            <summary>
              Block {b.number} · {b.transactions.length} {b.transactions.length === 1 ? "transaction" : "transactions"}
            </summary>
            <p>{new Date(b.timestamp * 1000).toUTCString()}</p>
            <p>Hash</p>
            <code>{b.hash}</code>
            <p>Parent</p>
            {b.number > 0 ? <a href={"#explorer/" + (b.number - 1)}><code>{b.parentHash}</code></a> : <code>{b.parentHash}</code>}
            <p>Gas used {b.gasUsed}</p>
            {b.transactions.map((tx) => (
              <a className="block" key={tx} href={"#tx/" + tx}>
                {short(tx)}
              </a>
            ))}
          </details>
        )) ??
        "Reading blocks…"}
    </section>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
