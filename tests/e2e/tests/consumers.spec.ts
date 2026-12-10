import { expect, test } from "@playwright/test";

function pageErrors(page: import("@playwright/test").Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  return errors;
}

async function openAndEscape(
  page: import("@playwright/test").Page,
  selector: string,
  expectedDialogBackground?: string,
): Promise<void> {
  const trigger = page.locator(selector);
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveCount(1);
  if (expectedDialogBackground) await expect(dialog).toHaveCSS("background-color", expectedDialogBackground);

  const focusable = dialog.locator("button:not([disabled]), a[href], [tabindex='0']");
  await expect(focusable.first()).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(focusable.last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(focusable.first()).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
}

test("vanilla: mounts once, scopes themes, and closes during discovery with Escape", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("http://127.0.0.1:4173");
  await expect(page.getByRole("heading", { name: "One kit. Your wallet, your interface." })).toBeVisible();
  await openAndEscape(page, "#kit-button button");
  const rootTheme = await page.evaluate(() => document.documentElement.style.getPropertyValue("--swk-background"));
  expect(rootTheme).toBe("");
  expect(errors).toEqual([]);
});

test("vanilla: connects and disconnects through a fake injected wallet", async ({ page }) => {
  const errors = pageErrors(page);
  await page.addInitScript(() => {
    Object.assign(window, {
      rabet: {
        connect: async () => ({ publicKey: "GD47IF5ARQLIVXUAX6EFN7TELAU6DUYQHPM7DNNLZ7VSR5TQSW6LQV74" }),
      },
    });
  });
  await page.goto("http://127.0.0.1:4173");
  const trigger = page.locator("#kit-button button");
  await trigger.click();
  await page.getByRole("button", { name: "Connect Rabet", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#connection-label")).toHaveText("Connected");
  await expect(page.locator("#wallet-name")).toHaveText("Rabet");

  await trigger.click();
  await page.getByRole("button", { name: "Disconnect wallet", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#connection-label")).toHaveText("Not connected");
  await expect(page.locator("#wallet-name")).toHaveText("None selected");
  await expect(page.locator("#disconnect-button")).toBeDisabled();
  expect(errors).toEqual([]);
});

test("Preact: direct components mount once and support keyboard modal lifecycle", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("http://127.0.0.1:4175");
  await expect(page.getByRole("heading", { name: "Vite + Preact", exact: true })).toBeVisible();
  const trigger = page.locator("[data-preact-kit-button] button");
  await expect(trigger).toHaveCount(1);
  await openAndEscape(page, "[data-preact-kit-button] button");
  expect(errors).toEqual([]);
});

test("React/Vite: StrictMode does not duplicate buttons or modals", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("http://127.0.0.1:4174");
  await expect(page.locator("[data-stellar-wallets-kit-button]")).toHaveCount(1);
  await expect(page.locator("[data-stellar-wallets-kit-button] button")).toHaveCount(1);
  await expect(page.locator("[data-stellar-wallets-kit-button] button")).toHaveCSS(
    "background-color",
    "rgb(26, 26, 26)",
  );
  await openAndEscape(page, "[data-stellar-wallets-kit-button] button", "rgb(26, 26, 26)");
  expect(errors).toEqual([]);
});

test("Next.js: statically prerenders and hydrates exactly one kit", async ({ page, request }) => {
  const errors = pageErrors(page);
  const response = await request.get("http://127.0.0.1:3000");
  expect(response.ok()).toBeTruthy();
  expect(await response.text()).toContain("Selected wallet:");
  await page.goto("http://127.0.0.1:3000");
  await expect(page.locator("[data-stellar-wallets-kit-button]")).toHaveCount(1);
  await expect(page.locator("[data-stellar-wallets-kit-button] button")).toHaveCount(1);
  await openAndEscape(page, "[data-stellar-wallets-kit-button] button");
  expect(errors).toEqual([]);
});

test("Webpack 5: consumes packed public entries without Node polyfills", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("http://127.0.0.1:4201");
  await expect(page.getByRole("heading", { name: "Stellar Wallets Kit - Webpack 5", exact: true })).toBeVisible();
  await expect(page.locator("[data-webpack-kit-button] button")).toHaveCount(1);
  await openAndEscape(page, "[data-webpack-kit-button] button");
  expect(errors).toEqual([]);
});

test("Angular: prerenders real content and hydrates without Node globals or duplicate UI", async ({
  page,
  request,
}) => {
  const errors = pageErrors(page);
  const response = await request.get("http://127.0.0.1:4200");
  expect(response.ok()).toBeTruthy();
  const html = await response.text();
  expect(html).toContain("Stellar Wallets Kit - Angular example");
  expect(html).not.toContain("process.env.NG_APP_WALLETCONNECT_PROJECT_ID");

  await page.goto("http://127.0.0.1:4200");
  await expect(page.getByRole("heading", { name: "Stellar Wallets Kit - Angular example" })).toBeVisible();
  await expect(page.locator("swk-connect-button button")).toHaveCount(1);
  await openAndEscape(page, "swk-connect-button button");
  expect(errors).toEqual([]);
});
