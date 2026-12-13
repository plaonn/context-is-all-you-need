// Builds prototype/out/ciayn-portfolio.html, a self-contained map screen.
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const host = here + "host.tsx";
const result = await build({
  entryPoints: [here + "entry.tsx"],
  bundle: true,
  write: false,
  minify: true,
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"production"',
    __DEV__: "false",
    global: "window",
  },
  alias: {
    "react-native": here + "react-native.ts",
    "@getpaseo/plugin/client/ui": host,
    "@getpaseo/plugin/client": host,
  },
  logLevel: "warning",
});
const script = result.outputFiles[0].text.replaceAll("</script", "<\\/script");
mkdirSync(here + "out", { recursive: true });
writeFileSync(
  here + "out/ciayn-portfolio.html",
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CIAYN portfolio prototype</title><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column}</style><div id="root"></div><script>${script}</script>\n`,
);
console.log(here + "out/ciayn-portfolio.html");
