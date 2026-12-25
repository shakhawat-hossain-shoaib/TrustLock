import {
  BrowserProvider,
  Contract,
  formatEther,
  type Eip1193Provider,
} from "ethers";
import { useEffect, useState } from "react";

export interface Agreement {
  id: string;
  buyer: string;
  seller: string;
  arbitrator: string;
  terms: string;
  amount: string;
  deliveryBy: string;
  reviewBy: string;
  arbitrationBy: string;
  state: string;
}
export type Role = "buyer" | "seller" | "arbitrator";
export type Session = { address: string; token: string };
export const states = [
  "Created",
  "Accepted",
  "Funded",
  "Delivered",
  "Disputed",
  "Completed",
  "Refunded",
  "Cancelled",
];
export const short = (s: string) => s.slice(0, 6) + "…" + s.slice(-4);
export const units = (value: string | bigint) =>
  formatEther(value).replace(/\.0$/, "");
export const date = (seconds: string | number) =>
  new Date(Number(seconds) * 1000).toLocaleString();
export const go = (route: string) => {
  window.location.hash = route;
};
export async function api<T = any>(
  path: string,
  options?: RequestInit,
  token?: string,
): Promise<T> {
  const r = await fetch("/api/" + path, {
    ...options,
    headers: {
      ...options?.headers,
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
  });
  if (!r.ok)
    throw new Error(
      (
        {
          401: "Sign in again to continue.",
          403: "This wallet does not have access.",
          409: "Check the evidence commitment or duplicate upload.",
          413: "File exceeds 5 MiB.",
          415: "Unsupported file type.",
        } as Record<number, string>
      )[r.status] ?? "Request failed (" + r.status + ")",
    );
  return r.status === 204 ? (undefined as T) : await r.json();
}
export const post = (path: string, data: object, token?: string) =>
  api(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
    token,
  );
export function useData<T>(
  path: string,
  token?: string,
  interval = 10000,
): { data?: T; error?: string } {
  const [value, set] = useState<{
    path: string;
    token?: string;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    const load = () =>
      api<T>(path, undefined, token)
        .then((data) => {
          if (active) set({ path, token, data });
        })
        .catch((e) => {
          if (active) set({ path, token, error: e.message });
        });
    load();
    const timer = setInterval(load, interval);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path, token, interval]);
  return value?.path === path && value?.token === token ? value : {};
}

interface Injected extends Eip1193Provider {
  on: (event: string, fn: () => void) => void;
  removeListener: (event: string, fn: () => void) => void;
}
export const injected = () =>
  (window as Window & { ethereum?: Injected }).ethereum;
async function signer(connect = false) {
  const wallet = injected();
  if (!wallet) throw new Error("Install MetaMask to sign transactions.");
  if (connect) await wallet.request({ method: "eth_requestAccounts" });
  const chainId = "0x" + (202613).toString(16);
  if ((await wallet.request({ method: "eth_chainId" })) !== chainId) {
    if (!connect || !confirm("Switch MetaMask to TrustLock devnet (202613)?"))
      throw new Error("Select TrustLock devnet.");
    try {
      await wallet.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId }],
      });
    } catch (e: any) {
      if (e.code !== 4902) throw e;
      await wallet.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId,
            chainName: "TrustLock devnet",
            rpcUrls: ["http://127.0.0.1:9545"],
            nativeCurrency: {
              name: "Development Ether",
              symbol: "ETH",
              decimals: 18,
            },
          },
        ],
      });
    }
  }
  const provider = new BrowserProvider(wallet);
  provider.pollingInterval = 800;
  if ((await provider.getNetwork()).chainId !== 202613n)
    throw new Error("Wrong network. Select TrustLock devnet.");
  return provider.getSigner();
}
export async function login() {
  const user = await signer(true);
  const { id, message } = await post("auth/nonce", { address: user.address });
  return post("auth/verify", {
    id,
    signature: await user.signMessage(message),
  });
}
export async function contracts(session: Session) {
  const user = await signer();
  if (user.address !== session.address)
    throw new Error("Wallet changed. Sign in again.");
  const data = await api("contracts");
  return {
    escrow: new Contract(data.escrow.address, data.escrow.abi, user),
    token: new Contract(data.token.address, data.token.abi, user),
  };
}
export type Send = (
  method: string,
  args: unknown[],
  label: string,
  asset?: "escrow" | "token",
) => Promise<void>;
export type Run = (task: () => Promise<void>) => void;
