# Custom styles

Built-in components consume this complete theme object:

```ts
export type SwkAppTheme = {
  background: string;
  "background-secondary": string;
  "foreground-strong": string;
  foreground: string;
  "foreground-secondary": string;
  primary: string;
  "primary-foreground": string;
  transparent: string;
  lighter: string;
  light: string;
  "light-gray": string;
  gray: string;
  danger: string;
  border: string;
  shadow: string;
  "border-radius": string;
  "font-family": string;
  "primary-hover"?: string;
  "focus-ring"?: string;
  success?: string;
  overlay?: string;
  "font-monospace"?: string;
};
```

Spread a default theme and override only the values you need. The optional SDS
state tokens fall back to your existing palette when omitted, so themes created
for earlier versions remain valid. Include the required module list when calling
`init`:

```ts
import { StellarWalletsKit, SwkAppDarkTheme } from "@stellar-wallets-kit/kit";
import { defaultModules } from "@stellar-wallets-kit/kit/modules/utils";

StellarWalletsKit.init({
  modules: defaultModules(),
  theme: {
    ...SwkAppDarkTheme,
    primary: "#c19cfc",
    "primary-foreground": "#ffffff",
    "border-radius": "1.5rem",
    background: "#222222",
  },
});
```

Call `StellarWalletsKit.setTheme(theme)` to update the shared default kit later.
When mounting a button with `mountButton`, the current values are applied to its
mount container. React applications using `KitProvider` with `config` or a custom
`kit` should instead pass `theme` directly to the provider so its dedicated UI
session receives the values.

To use application CSS instead, select `ButtonMode.free` and provide
`classes`/`styles` as described in [the easy way](/how-to/the-easy-way).
