import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import pkg from './package.json' with { type: 'json' }

// Model za isecanje lika ide uz aplikaciju, u dist/lik.
const LIK = ['face_mesh.js', 'face_mesh.binarypb', 'face_mesh_solution_packed_assets.data', 'face_mesh_solution_packed_assets_loader.js', 'face_mesh_solution_simd_wasm_bin.js', 'face_mesh_solution_simd_wasm_bin.wasm', 'selfie_segmentation.js', 'selfie_segmentation.binarypb', 'selfie_segmentation.tflite', 'selfie_segmentation_solution_simd_wasm_bin.js', 'selfie_segmentation_solution_simd_wasm_bin.wasm']
const read = (f: string) => readFileSync(fileURLToPath(new URL(`./node_modules/@mediapipe/${f.startsWith('face') ? 'face_mesh' : 'selfie_segmentation'}/${f}`, import.meta.url)))
const lik = (): Plugin => ({
  name: 'lik',
  configureServer(s) { s.middlewares.use('/lik/', (q, r, next) => { const f = q.url!.slice(1).split('?')[0]; if (!LIK.includes(f)) return next(); r.setHeader('Content-Type', f.endsWith('.js') ? 'text/javascript' : f.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'); r.end(read(f)) }) },
  generateBundle() { for (const f of LIK) this.emitFile({ type: 'asset', fileName: 'lik/' + f, source: read(f) }) },
})

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), lik()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __VERSION__: JSON.stringify(process.env.APP_VERSION || pkg.version) },
  build: { target: 'chrome110', chunkSizeWarningLimit: 900 },
  test: { include: ['test/**/*.test.ts'] },
})
