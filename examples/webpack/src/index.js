import { StellarWalletsKit, SwkAppDarkTheme } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

const app = document.querySelector("#app");
if (!(app instanceof HTMLElement)) throw new Error("Missing #app mount element");

app.innerHTML = `
  <main style="font-family: system-ui, sans-serif; margin: 3rem auto; max-width: 42rem; padding: 0 1rem">
    <h1>Stellar Wallets Kit - Webpack 5</h1>
    <p>This production consumer deliberately configures no Node.js browser polyfills.</p>
    <div data-webpack-kit-button></div>
  </main>
`;

const buttonHost = app.querySelector("[data-webpack-kit-button]");
if (!(buttonHost instanceof HTMLElement)) throw new Error("Missing kit button host");

StellarWalletsKit.init({
  modules: defaultModules(),
  theme: SwkAppDarkTheme,
});
const mountedButton = StellarWalletsKit.mountButton(buttonHost);

if (import.meta.webpackHot) {
  import.meta.webpackHot.dispose(() => mountedButton.unmount());
}
