import "./style.css";

import {
  Networks,
  StellarWalletsKit,
  SwkAppDarkTheme,
  parseError,
  type KitStateSnapshot,
} from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";
import { Account, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app mount element");

/**
 * Mounts the demo and returns cleanup for the UI resources it owns.
 * The returned function intentionally does not dispose the shared default kit:
 * Vite can mount the example again after a hot update.
 */
function mountDemo(root: HTMLDivElement): () => void {
  root.innerHTML = `
    <main class="shell">
      <header class="hero">
        <a class="eyebrow" href="https://stellarwalletskit.dev" target="_blank" rel="noreferrer">
          Stellar Wallets Kit <span aria-hidden="true">↗</span>
        </a>
        <h1>One kit. Your wallet, your interface.</h1>
        <p class="intro">
          A framework-free Vite + TypeScript example using the static facade,
          reactive instance state, and a real signing error path.
        </p>
      </header>

      <section class="demo-grid" aria-label="Wallet demo">
        <article class="panel connection-panel">
          <div class="panel-heading">
            <div>
              <p class="section-label">Connection</p>
              <h2>Wallet session</h2>
            </div>
            <span class="connection-indicator" data-connected="false">
              <span class="indicator-dot" aria-hidden="true"></span>
              <span id="connection-label">Not connected</span>
            </span>
          </div>

          <dl class="session-details" aria-live="polite">
            <div>
              <dt>Wallet</dt>
              <dd id="wallet-name">None selected</dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd id="wallet-address" class="address">-</dd>
            </div>
            <div>
              <dt>Network</dt>
              <dd id="network-name"></dd>
            </div>
          </dl>

          <div id="kit-button" class="kit-button"></div>
          <p class="hint">
            The built-in button opens wallet authentication or the active profile.
          </p>
        </article>

        <article class="panel action-panel">
          <p class="section-label">Signing</p>
          <h2>Try a Testnet signature</h2>
          <p class="action-copy">
            Build a small <code>manageData</code> transaction and request a
            signature from the selected wallet. This example never submits it.
          </p>

          <div class="actions">
            <button id="sign-button" class="button button-primary" type="button">
              Sign sample transaction
            </button>
            <button id="disconnect-button" class="button button-secondary" type="button" disabled>
              Disconnect
            </button>
          </div>

          <div id="status" class="status" data-kind="info" role="status" aria-live="polite">
            Connect a wallet, or try signing to see the disconnected error path.
          </div>

          <div id="signature-section" hidden>
            <div class="signature-heading">
              <h3>Signed XDR</h3>
              <span>Not submitted</span>
            </div>
            <pre id="signed-xdr" tabindex="0"></pre>
          </div>
        </article>
      </section>

      <footer>
        <span>Root static facade</span>
        <span aria-hidden="true">·</span>
        <span><code>/modules/utils</code> wallet helpers</span>
        <span aria-hidden="true">·</span>
        <span>Explicit unmount + disposal API</span>
      </footer>
    </main>
  `;

  function element<T extends HTMLElement>(selector: string): T {
    const result = root.querySelector<T>(selector);
    if (!result) throw new Error(`Missing demo element: ${selector}`);
    return result;
  }

  const buttonHost = element<HTMLDivElement>("#kit-button");
  const signButton = element<HTMLButtonElement>("#sign-button");
  const disconnectButton = element<HTMLButtonElement>("#disconnect-button");
  const walletName = element<HTMLElement>("#wallet-name");
  const walletAddress = element<HTMLElement>("#wallet-address");
  const networkName = element<HTMLElement>("#network-name");
  const connectionIndicator = element<HTMLElement>(".connection-indicator");
  const connectionLabel = element<HTMLElement>("#connection-label");
  const status = element<HTMLDivElement>("#status");
  const signatureSection = element<HTMLDivElement>("#signature-section");
  const signedXdr = element<HTMLPreElement>("#signed-xdr");

  StellarWalletsKit.init({
    modules: defaultModules(),
    network: Networks.TESTNET,
    theme: {
      ...SwkAppDarkTheme,
      background: "#171a2b",
      "background-secondary": "#101322",
      primary: "#9b8cff",
      "primary-foreground": "#111322",
      "border-radius": "0.875rem",
    },
  });

  const mountedButton = StellarWalletsKit.mountButton(buttonHost);
  const kit = StellarWalletsKit.instance;
  let pending = false;
  let mounted = true;

  function setStatus(kind: "info" | "pending" | "success" | "error", message: string): void {
    status.dataset.kind = kind;
    status.textContent = message;
  }

  function setPending(value: boolean): void {
    pending = value;
    signButton.disabled = value;
    signButton.textContent = value ? "Waiting for wallet…" : "Sign sample transaction";
    disconnectButton.disabled = value || !kit.getSnapshot().activeAddress;
  }

  function renderState(snapshot: KitStateSnapshot): void {
    const address = snapshot.activeAddress;
    const wallet = snapshot.modules.find((module) => module.productId === snapshot.selectedModuleId);

    walletName.textContent = wallet?.productName ?? "None selected";
    walletAddress.textContent = address ? `${address.slice(0, 8)}…${address.slice(-8)}` : "-";
    walletAddress.title = address ?? "No active address";
    networkName.textContent = snapshot.selectedNetwork === Networks.TESTNET ? "Testnet" : "Custom network";
    connectionIndicator.dataset.connected = String(Boolean(address));
    connectionLabel.textContent = address ? "Connected" : "Not connected";
    disconnectButton.disabled = pending || !address;
  }

  const unsubscribeState = kit.subscribe(renderState);
  renderState(kit.getSnapshot());

  async function onSign(): Promise<void> {
    if (pending) return;
    setPending(true);
    signatureSection.hidden = true;
    setStatus("pending", "Reading the active address and building transaction XDR…");

    try {
      const { address } = await StellarWalletsKit.getAddress();
      const transaction = new TransactionBuilder(new Account(address, "-1"), {
        networkPassphrase: Networks.TESTNET,
        fee: "100",
      })
        .addOperation(Operation.manageData({ name: "vanilla-kit-demo", value: "Hello, Stellar!" }))
        .setTimeout(30)
        .build();

      setStatus("pending", "Transaction created. Approve or reject the request in your wallet.");
      const { signedTxXdr, signerAddress } = await StellarWalletsKit.signTransaction(transaction.toXdr(), {
        address,
        networkPassphrase: Networks.TESTNET,
      });

      signedXdr.textContent = signedTxXdr;
      signatureSection.hidden = false;
      setStatus(
        "success",
        `Signature returned${signerAddress ? ` by ${signerAddress}` : ""}. The transaction was not submitted.`,
      );
    } catch (error) {
      const parsed = parseError(error);
      const detail = parsed.ext ? ` ${parsed.ext}` : "";
      setStatus("error", `Wallet error ${parsed.code}: ${parsed.message}${detail}`);
    } finally {
      setPending(false);
      renderState(kit.getSnapshot());
    }
  }

  async function onDisconnect(): Promise<void> {
    if (pending) return;
    setPending(true);
    try {
      await StellarWalletsKit.disconnect();
      signatureSection.hidden = true;
      setStatus("info", "Disconnected. Connect again whenever you are ready.");
    } catch (error) {
      const parsed = parseError(error);
      setStatus("error", `Disconnect failed (${parsed.code}): ${parsed.message}`);
    } finally {
      setPending(false);
      renderState(kit.getSnapshot());
    }
  }

  signButton.addEventListener("click", onSign);
  disconnectButton.addEventListener("click", onDisconnect);

  return (): void => {
    if (!mounted) return;
    mounted = false;
    signButton.removeEventListener("click", onSign);
    disconnectButton.removeEventListener("click", onDisconnect);
    unsubscribeState();
    mountedButton.unmount();
    root.replaceChildren();
  };
}

let unmount = mountDemo(app);

/** Final owner teardown. Do not call this for an ordinary hot update. */
export async function disposeDemo(): Promise<void> {
  unmount();
  await StellarWalletsKit.instance.dispose();
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    // The shared default facade survives HMR; only the mounts/listeners do not.
    unmount();
    unmount = () => undefined;
  });
}
