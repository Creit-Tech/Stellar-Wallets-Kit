import type { VNode } from "preact";
import { html } from "htm/preact";
import { useComputed } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { type ISupportedWallet } from "../../types/index.js";
import { Avatar, AvatarSize } from "../shared/avatar.js";
import { tw } from "../twind.js";
import { connectWallet, findPlatformWrapper, sortSupportedWallets } from "../../controllers.js";
import { useKitUi } from "../session-context.js";
import { isSep60ClaimedLegacy } from "../../sdk/sep60.js";

export function AuthOptionsPage(): VNode {
  const ui = useKitUi();
  const { allowedWallets, activeModules, hideUnsupportedWallets, modalTitle } = ui.signals;
  const sortedWallets = useComputed(() => {
    const visible = allowedWallets.value.filter((wallet) => {
      // An announced wallet must never retain an install/open affordance just
      // because strict legacy precedence kept an unavailable legacy transport.
      if (!wallet.isAvailable && isSep60ClaimedLegacy(ui.kit, wallet.id)) return false;
      return hideUnsupportedWallets.value ? wallet.isAvailable : true;
    });
    return sortSupportedWallets(visible, ui.kit.getUsedWalletsIds());
  });
  const wallets = sortedWallets.value;

  useEffect(() => {
    modalTitle.value = "Connect Wallet";
  }, [ui, modalTitle]);

  useEffect(() => {
    const wrapper = findPlatformWrapper(wallets);
    if (wrapper) void connectWallet(wrapper, ui);
  }, [ui, wallets]);

  const loading = activeModules.value.length > 0 && allowedWallets.value.length === 0;
  const emptyMessage =
    activeModules.value.length === 0
      ? "No wallets have been configured."
      : loading
        ? "Loading wallets..."
        : "No supported wallets are available.";

  return html`
    <ul aria-label="Wallet choices" class="${tw("w-full grid gap-2 p-4")}">
      ${
        wallets.length === 0
          ? html`<li
              role="status"
              class="${tw("w-full px-4 py-8 text-center text-sm leading-5 text-foreground-secondary")}"
            >
              ${emptyMessage}
            </li>`
          : wallets.map((wallet) => walletItem(wallet, ui))
      }
    </ul>
  `;
}

function walletItem(wallet: ISupportedWallet, ui: ReturnType<typeof useKitUi>): VNode {
  const { installText, showInstallLabel } = ui.signals;
  return html`
    <li>
      <button
        type="button"
        aria-label=${`${wallet.isAvailable ? "Connect" : "Install"} ${wallet.name}`}
        onClick=${() => void connectWallet(wallet, ui)}
        class="${tw(
          "w-full min-h-[2.5rem] cursor-pointer flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2 text-left text-foreground transition-[color,background-color,border-color,box-shadow] duration-100 ease-sds hover:border-light-gray hover:bg-light active:border-light-gray active:bg-light focus-visible:border-border focus-visible:bg-light focus-visible:outline-none focus-visible:shadow-surface-focus",
        )}"
      >
        <span class="${tw("flex min-w-0 items-center gap-2")}">
          <${Avatar} alt="" image="${wallet.icon}" size="${AvatarSize.sm}" />
          <span class="${tw("truncate text-sm leading-5 font-medium text-foreground")}">${wallet.name}</span>
        </span>
        ${
          showInstallLabel.value && !wallet.isAvailable
            ? html`
                <span class="${tw("ml-2 flex shrink-0 items-center")}">
                  <small
                    class="${tw(
                      "inline-flex items-center gap-1 rounded-full border border-border bg-background-secondary px-1.5 py-0.5 text-xs leading-[1.125rem] font-medium text-foreground-secondary",
                    )}"
                  >
                    ${installText.value}
                    <svg
                      aria-hidden="true"
                      class="${tw("h-3 w-3")}"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path
                        d="M16.0037 9.41421L4 21.4142L2.58579 20L14.5895 8H7.00373V6H18.0037V17H16.0037V9.41421Z"
                      ></path>
                    </svg>
                  </small>
                </span>
              `
            : ""
        }
      </button>
    </li>
  `;
}
