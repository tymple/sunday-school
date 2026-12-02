// Bundles the real Framer code (framer-code/SundaySchool) for a local preview.
// Framer-only imports are swapped for stubs; URL imports (three.js) stay as URLs.
import * as esbuild from "esbuild"
import path from "node:path"
const here = path.dirname(new URL(import.meta.url).pathname)
const stubs = {
  framer: path.join(here, "stubs/framer.tsx"),
  "https://framer.com/m/Supabase-XF1OWS.js@ePBT320b7KH1hadzQzwP": path.join(here, "stubs/Supabase.ts"), // main.tsx puts a fake on window.supabase
}
const ctx = await esbuild.context({
  entryPoints: [path.join(here, "main.tsx")],
  bundle: true, format: "esm", nodePaths: [path.join(here, "node_modules")], outfile: path.join(here, "dist/app.js"),
  jsx: "automatic", loader: { ".tsx": "tsx" }, sourcemap: true, logLevel: "info",
  define: { "process.env.NODE_ENV": '"development"' },
  plugins: [{
    name: "framer-stubs",
    setup(b) {
      b.onResolve({ filter: /.*/ }, (a) => (stubs[a.path] ? { path: stubs[a.path] } : a.path.startsWith("https://") ? { path: a.path, external: true } : undefined))
    },
  }],
})
if (process.argv.includes("--watch")) await ctx.watch()
else { await ctx.rebuild(); await ctx.dispose() }
