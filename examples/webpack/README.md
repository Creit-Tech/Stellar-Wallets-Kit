# Webpack 5 compatibility example

This minimal consumer installs the public default package and loads wallet
helpers through `./modules/utils`. Its production configuration deliberately
adds no Node.js browser polyfills.

From the repository root:

```sh
pnpm install
pnpm build
pnpm --filter webpack-example build
```

The static output is written to `examples/webpack/dist`. Both the ordinary and
packed-example release gates serve this output in Chromium, open and close the
real wallet dialog, and check keyboard focus behavior.

To inspect it during development, serve `dist` with any static file server after
building. No WalletConnect project ID, wallet, or credential is required for the
compatibility build or browser smoke test.
