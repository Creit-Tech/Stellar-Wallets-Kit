import type { VNode } from "preact";
import { html } from "htm/preact";
import { useEffect, useState } from "preact/hooks";
import type { HardwareWalletModuleInterface } from "../../types/index.js";
import { Button, ButtonSize } from "../shared/button.js";
import { tw } from "../twind.js";
import { useKitUi } from "../session-context.js";

type HwAccountsState = {
  error: string | null;
  loading: boolean;
  accounts: Array<{ index: number; publicKey: string }>;
};

const initialState: HwAccountsState = { error: null, loading: true, accounts: [] };

export function HwAccountsFetcherPage(): VNode {
  const ui = useKitUi();
  const { activeModule, hardwareWalletPaths, modalTitle } = ui.signals;
  const [state, setState] = useState<HwAccountsState>(initialState);
  const [retry, setRetry] = useState(0);
  const module = activeModule.value as HardwareWalletModuleInterface | undefined;

  useEffect(() => {
    modalTitle.value = "Wallet Accounts";
  }, [ui, modalTitle]);

  useEffect(() => {
    if (!module) return;
    let active = true;
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    setState(initialState);

    const load = async (): Promise<void> => {
      try {
        if (module.disconnect) await module.disconnect();
        if (timer !== undefined) globalThis.clearTimeout(timer);
        await new Promise<void>((resolve) => {
          timer = globalThis.setTimeout(resolve, 500);
        });
        if (!active) return;
        const accounts = await module.getAddresses();
        if (active) setState({ loading: false, accounts, error: null });
      } catch (error) {
        if (active) {
          setState({
            loading: false,
            accounts: [],
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    };
    void load();
    return () => {
      active = false;
      if (timer !== undefined) globalThis.clearTimeout(timer);
    };
  }, [ui, module, retry]);

  const selectAccount = (publicKey: string): void => {
    ui.kit.setActiveAddress(publicKey);
  };

  if (state.error) {
    return html`
      <section role="alert" class="${tw("flex w-full flex-col items-center gap-2 px-4 py-6")}">
        <svg
          aria-hidden="true"
          class="${tw("text-danger w-8 h-8")}"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path
            d="M12 2C13.1362 2 14.1628 2.42529 14.9247 3.13789L22.8997 18.1379C23.0779 18.5562 23.0226 18.9844 22.7842 19.2884C22.5458 19.5924 22.1365 19.7607 21.6888 19.7607H2.31116C1.86353 19.7607 1.45421 19.5924 1.2158 19.2884C0.97738 18.9844 0.92215 18.5562 1.10032 18.1379L9.07526 3.13789C9.83721 2.42529 10.8638 2 12 2ZM11 8V14H13V8H11ZM11 16V18H13V16H11Z"
          ></path>
        </svg>
        <h2 class="${tw("text-base leading-6 font-medium text-foreground-strong")}">Unable to fetch accounts</h2>
        <p class="${tw("text-center text-sm leading-5 text-danger")}">${state.error}</p>
        <${Button} onClick=${() => setRetry((value) => value + 1)} size="${ButtonSize.md}">Retry<//>
      </section>
    `;
  }

  if (state.loading) {
    return html`
      <section
        role="status"
        aria-label="Loading hardware wallet accounts"
        class="${tw("flex items-center justify-center px-4 py-8")}"
      >
        <svg
          aria-hidden="true"
          class="${tw("h-8 w-8 animate-spin text-foreground-secondary motion-reduce:animate-none")}"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
        >
          <path d="M12 2C6.477 2 2 6.477 2 12C2 17.523 6.477 22 12 22" stroke="currentColor" stroke-width="2"></path>
        </svg>
      </section>
    `;
  }

  if (state.accounts.length === 0) {
    return html`<p role="status" class="${tw("p-4 text-center text-sm leading-5 text-foreground-secondary")}">
      No accounts were returned by this wallet.
    </p>`;
  }

  return html`
    <ul aria-label="Hardware wallet accounts" class="${tw("grid w-full grid-cols-1 gap-2 p-4")}">
      ${hardwareWalletPaths.value.map(
        ({ publicKey, index }) => html`
          <li key=${publicKey}>
            <button
              type="button"
              onClick=${() => selectAccount(publicKey)}
              class="${tw(
                "flex min-h-[2.5rem] w-full cursor-pointer items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2 text-left text-foreground transition-[color,background-color,border-color,box-shadow] duration-100 ease-sds hover:border-light-gray hover:bg-light active:border-light-gray active:bg-light focus-visible:border-border focus-visible:bg-light focus-visible:outline-none focus-visible:shadow-surface-focus",
              )}"
            >
              <span class="${tw("font-mono text-sm leading-5")}"
                >${publicKey.slice(0, 6)}....${publicKey.slice(-6)}</span
              >
              <span class="${tw("font-mono text-xs leading-5 text-foreground-secondary")}">(44'/148'/${index}')</span>
            </button>
          </li>
        `,
      )}
    </ul>
  `;
}
