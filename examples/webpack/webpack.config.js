import HtmlWebpackPlugin from "html-webpack-plugin";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));

export default {
  mode: "production",
  entry: resolve(directory, "src/index.js"),
  output: {
    path: resolve(directory, "dist"),
    filename: "assets/[name].[contenthash].js",
    clean: true,
  },
  plugins: [
    new HtmlWebpackPlugin({
      template: resolve(directory, "src/index.html"),
    }),
  ],
  devtool: "source-map",
};
