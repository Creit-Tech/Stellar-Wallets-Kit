import type { VNode } from "preact";
import { html } from "htm/preact";
import { tw } from "../twind.js";

export function Footer(): VNode {
  return html`
    <footer class="${tw("w-full border-t border-border bg-background px-4 py-3 text-center")}">
      <p class="${tw("text-xs leading-5 text-foreground-secondary")}">
        Powered by
        <a target="_blank" rel="noreferrer" href="https://stellarwalletskit.dev/" class="${tw("ml-1 font-medium")}">
          Stellar Wallets Kit
        </a>
      </p>
    </footer>
  `;
}
