import type { VNode } from "preact";
import { html } from "htm/preact";
import { tw } from "../twind.js";

export function WhatIsAWalletPage(): VNode {
  return html`
    <section class="${tw("w-full p-4")}">
      <div class="${tw("mb-4 w-full")}">
        <h2 class="${tw("mb-1 text-base leading-6 font-medium text-foreground-strong")}">What is a wallet?</h2>
        <p class="${tw("text-sm leading-5 text-foreground-secondary")}">
          Wallets are used to send, receive, and store the keys you use to sign blockchain transactions.
        </p>
      </div>

      <div class="w-full">
        <h2 class="${tw("mb-1 text-base leading-6 font-medium text-foreground-strong")}">What is Stellar?</h2>
        <p class="${tw("text-sm leading-5 text-foreground-secondary")}">
          Stellar is a decentralized, public blockchain that gives developers the tools to create experiences that are
          more like cash than crypto.
        </p>
      </div>
    </section>
  `;
}
