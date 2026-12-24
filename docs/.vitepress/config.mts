import { defineConfig } from "vitepress";

// https://vitepress.dev/reference/site-config
export default defineConfig({
  srcDir: "files",

  title: "Stellar Wallets Kit - V3",
  description: "V3 documentation for Stellar Wallets Kit",
  themeConfig: {
    // https://vitepress.dev/reference/default-theme-config
    nav: [
      { text: "V3 documentation", link: "/installation" },
      { text: "V2 docs", link: "https://github.com/Creit-Tech/Stellar-Wallets-Kit/tree/maint/2.x" },
    ],

    sidebar: [
      {
        text: "Introduction (V3)",
        items: [
          { text: "Installation", link: "/installation" },
          { text: "The structure", link: "/kit-structure" },
          { text: "Migrating from V2", link: "/migration" },
          { text: "Server-side rendering", link: "/ssr" },
        ],
      },
      {
        text: "Quick starts",
        items: [
          { text: "Default UI / vanilla", link: "/quick-start/default" },
          { text: "Headless core", link: "/quick-start/core" },
          { text: "React", link: "/quick-start/react" },
          { text: "Angular", link: "/quick-start/angular" },
        ],
      },
      {
        text: "How to",
        items: [
          { text: "The easy way", link: "/how-to/the-easy-way" },
          { text: "Starting the kit", link: "/how-to/init" },
          { text: "Authenticate", link: "/how-to/authenticate" },
          { text: "Fetch the address", link: "/how-to/get-wallet-address" },
          { text: "Request a signature", link: "/how-to/sign-with-wallet" },
          { text: "Events listening", link: "/how-to/kit-events" },
        ],
      },
      {
        text: "Wallets",
        items: [
          { text: "Wallet modules", link: "/wallets/supported-wallets" },
          { text: "Supported wallet matrix", link: "/wallets/supported-wallets-v3" },
          { text: "Ledger wallets", link: "/wallets/ledger" },
          { text: "Trezor wallets", link: "/wallets/trezor" },
          { text: "Nido smart accounts", link: "/wallets/nido" },
          { text: "WalletConnect", link: "/wallets/wallet-connect" },
          { text: "SEP-60 discovery", link: "/wallets/sep60" },
          { text: "Add your wallet", link: "/wallets/create-wallet-module" },
        ],
      },
      {
        text: "Theme",
        items: [
          { text: "Default themes", link: "/theme/default-themes" },
          { text: "Custom styles", link: "/theme/custom-styles" },
        ],
      },
    ],

    socialLinks: [{ icon: "github", link: "https://github.com/Creit-Tech/Stellar-Wallets-Kit" }],
  },
});
