import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { Wallet, getBytes } from "ethers";

for (const width of [390, 1366]) {
  test("live workspace at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await expect(page.getByText(/validators · Block/)).toBeVisible();
    await page.getByText("Open app").click();
    await expect(page.getByText("Total agreements")).toBeVisible();
    await expect(page.getByText("Token wallet").last()).toBeVisible();
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await expect(page.locator("html")).toHaveClass("dark");
    for (const [route, text] of [
      ["dashboard", "Recent agreements"],
      ["agreements", "Escrow agreements"],
      ["network", "Node 1"],
      ["explorer", /Block \d+/],
      ["settings", "Preferences"],
      ["create", "Sign in with MetaMask"],
      ["history", "Transactions"],
      ["disputes", "Open disputes"],
    ] as const) {
      await page.goto("/#" + route);
      await expect(page.getByText(text).last()).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        route,
      ).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
  });
}
test("wallet signature and account change", async ({ page }) => {
  const user = Wallet.createRandom();
  await page.exposeFunction("walletSign", (hex: string) =>
    user.signMessage(getBytes(hex)),
  );
  await page.addInitScript((address) => {
    const w = window as any;
    w.ethereum = {
      on: (k: string, f: Function) => (w[k] = f),
      removeListener: () => {},
      request: async ({ method, params }: any) => {
        if (method === "eth_chainId") return "0x" + (202613).toString(16);
        if (method === "personal_sign") return w.walletSign(params[0]);
        if (method === "eth_accounts" || method === "eth_requestAccounts")
          return [address];
        throw new Error("Unexpected wallet call");
      },
    };
  }, user.address);
  await page.goto("/#wallet");
  await page.getByText("Connect wallet").last().click();
  await expect(page.getByText(/Disconnect/)).toBeVisible();
  await page.getByText("New escrow").click();
  await expect(page.getByText("Agreement terms")).toBeVisible();
  await page.evaluate(() => (window as any).accountsChanged());
  await expect(page.getByText("Sign in with MetaMask")).toBeVisible();
});

test("declining a network switch prevents login", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).ethereum = {
      request: async ({ method }: { method: string }) => {
        if (method === "eth_chainId") return "0x1";
        if (method === "eth_requestAccounts") return [];
        throw new Error("Unexpected call");
      },
    };
  });
  page.on("dialog", (dialog) => dialog.dismiss());
  await page.goto("/#wallet");
  await page.getByText("Connect wallet").last().click();
  await expect(page.getByRole("status")).toContainText(
    "Select TrustLock devnet",
  );
});
test("landing and dashboard accessibility", async ({ page }) => {
  for (const route of ["home", "dashboard"]) {
    await page.goto("/#" + route);
    await expect(
      page.getByText(
        route === "home" ? /validators · Block/ : "Recent agreements",
      ),
    ).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual(
      [],
    );
  }
});

test("network charts link to blocks and support historical lookup", async ({ page }) => {
  await page.goto("/#network");
  await expect(page.getByText(/QBFT commit seals · [1-9]/)).toBeVisible();
  await expect(page.getByText(/Current quorum \d+/)).toBeVisible();
  await page.getByRole("link", { name: /Transactions per second/ }).last().click();
  await expect(page.locator("details[open]")).toHaveCount(1);
  await page.getByLabel("Block number or transaction hash").fill("0");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(page.locator("summary")).toContainText("Block 0 ·");
  await page.getByText("Latest blocks").click();
  await expect(page.locator("summary").first()).toBeVisible();
});

test("login challenge identifies this workspace", async ({ request, baseURL }) => {
  const response = await request.post("/api/auth/nonce", {
    data: { address: Wallet.createRandom().address },
  });
  expect(response.ok()).toBeTruthy();
  const { message } = await response.json();
  expect(message).toContain("URI: " + new URL(baseURL!).origin + "\n");
});
