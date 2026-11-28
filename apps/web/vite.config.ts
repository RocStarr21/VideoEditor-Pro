import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import { libraryServer } from './server/library/plugin'

/**
 * A running `vite preview` goes on serving the page of the build it started with, and that
 * page names that build's hashed files. The next build empties dist/client, so the running
 * editor lost its scripts and styles until it was restarted. This puts the earlier builds'
 * assets back beside the new ones (dropping any older than a month), so a rebuild never
 * takes down the copy that is live.
 */
function keepPreviousAssets(): Plugin {
  const dir = fileURLToPath(new URL('./dist/client/assets', import.meta.url))
  const KEEP_MS = 30 * 24 * 3600 * 1000
  let previous: Array<{ name: string; data: Buffer; mtime: Date }> | null = null
  return {
    name: 've-keep-previous-assets',
    apply: 'build',
    buildStart() {
      // Once, before any environment has emptied its output folder.
      if (previous) return
      previous = []
      let names: string[] = []
      try {
        names = fs.readdirSync(dir)
      } catch {
        return
      }
      for (const name of names) {
        const file = path.join(dir, name)
        const stat = fs.statSync(file)
        if (stat.isFile() && Date.now() - stat.mtimeMs < KEEP_MS) previous.push({ name, data: fs.readFileSync(file), mtime: stat.mtime })
      }
    },
    closeBundle() {
      if (!previous?.length) return
      fs.mkdirSync(dir, { recursive: true })
      for (const f of previous) {
        const file = path.join(dir, f.name)
        if (fs.existsSync(file)) continue
        fs.writeFileSync(file, f.data)
        // Its real age is kept, so the one-month limit still applies to it.
        fs.utimesSync(file, f.mtime, f.mtime)
      }
    },
  }
}

const config = defineConfig(({ mode }) => ({
  resolve: {
    tsconfigPaths: true,
    alias: [
      // onnxruntime-web's default build bundles its 25.6 MiB wasm as an asset,
      // over the Workers 25 MiB per-asset limit that `vite preview` (miniflare)
      // enforces at startup. The extern-wasm build leaves the wasm out, and
      // transformers.js then loads the matching version from jsDelivr.
      {
        find: /^onnxruntime-web\/webgpu$/,
        replacement: fileURLToPath(new URL('./node_modules/onnxruntime-web/dist/ort.webgpu.min.mjs', import.meta.url)),
      },
    ],
  },
  // Served through the Cloudflare tunnel at videoeditor.rocstarrmedia.com. Vite
  // rejects any Host header it does not recognise, which is why the portal tile
  // got "Blocked request" while http://localhost:5173 worked fine.
  preview: {
    allowedHosts: ['videoeditor.rocstarrmedia.com'],
  },
  server: {
    allowedHosts: ['videoeditor.rocstarrmedia.com'],
  },
  // The Whisper captions worker imports ESM-only transformers.js / onnxruntime-web.
  worker: {
    format: 'es' as const,
  },
  plugins: [
    // Audio library (YouTube → audio) on /library/*. Before the Cloudflare
    // plugin, because it needs the real Node runtime, not the Workers emulator.
    libraryServer(),
    keepPreviousAssets(),
    devtools(),
    mode === 'test' ? null : cloudflare({ viteEnvironment: { name: 'ssr' } }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
}))

export default config
