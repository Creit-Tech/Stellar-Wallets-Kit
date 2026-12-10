# Default themes

The kit includes light and dark themes. Pass one during initialization together
with the required module list:

```ts
import { StellarWalletsKit, SwkAppDarkTheme } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({
  modules: defaultModules(),
  theme: SwkAppDarkTheme,
});
```

If no theme is provided, the kit uses the light theme. You can also call
`StellarWalletsKit.setTheme(SwkAppDarkTheme)` after initialization. Theme values
are applied to built-in mount containers as CSS variables.

The default palettes, typography, spacing, and interaction states follow the
[Stellar Design System](https://design-system.stellar.org/). The optional
`primary-hover`, `focus-ring`, `success`, `overlay`, and `font-monospace` values
can be omitted by existing custom themes; the kit provides fallbacks.

## Fonts

The default stacks use **Inter** for interface text and **Inconsolata** for
wallet addresses, with system font fallbacks. The kit does not download fonts
automatically. To use the exact SDS fonts, self-host them in your application or
add the following to your document:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  href="https://fonts.googleapis.com/css2?family=Inter:wght@100..900&family=Inconsolata:wght@500&display=swap"
  rel="stylesheet"
/>
```

## Default light theme

```ts
export const SwkAppLightTheme: SwkAppTheme = {
  background: "#fcfcfc",
  "background-secondary": "#f3f3f3",
  "foreground-strong": "#171717",
  foreground: "#171717",
  "foreground-secondary": "#6f6f6f",
  primary: "#6e56cf",
  "primary-foreground": "#ffffff",
  transparent: "rgba(0, 0, 0, 0)",
  lighter: "#fcfcfc",
  light: "#ededed",
  "light-gray": "#dbdbdb",
  gray: "#8f8f8f",
  danger: "#cd2b31",
  border: "#e2e2e2",
  shadow: "0 10px 20px -10px rgba(0, 0, 0, 0.1)",
  "border-radius": "0.5rem",
  "font-family": '"Inter", sans-serif',
  "primary-hover": "#644fc1",
  "focus-ring": "#d7cff9",
  success: "#18794e",
  overlay: "rgba(0, 0, 0, 0.5)",
  "font-monospace": '"Inconsolata", monospace',
};
```

## Default dark theme

```ts
export const SwkAppDarkTheme: SwkAppTheme = {
  background: "#161616",
  "background-secondary": "#232323",
  "foreground-strong": "#ededed",
  foreground: "#ededed",
  "foreground-secondary": "#a0a0a0",
  primary: "#6e56cf",
  "primary-foreground": "#ffffff",
  transparent: "rgba(0, 0, 0, 0)",
  lighter: "#161616",
  light: "#282828",
  "light-gray": "#3e3e3e",
  gray: "#707070",
  danger: "#ff6369",
  border: "#343434",
  shadow: "0 10px 20px -10px rgba(255, 255, 255, 0.1)",
  "border-radius": "0.5rem",
  "font-family": '"Inter", sans-serif',
  "primary-hover": "#7c66dc",
  "focus-ring": "#392c72",
  success: "#4cc38a",
  overlay: "rgba(255, 255, 255, 0.5)",
  "font-monospace": '"Inconsolata", monospace',
};
```
