import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { localService } from './server/local.ts'

export default defineConfig({
  base: process.env.ZHIYIN_BASE || '/',
  optimizeDeps: { include: ['@huggingface/tokenizers', 'onnxruntime-web/wasm', '@wllama/wllama'] },
  plugins: [react(), localService()],
  server: {
    host: '127.0.0.1', port: 5178,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,gguf}', '**/.git/**', '**/.dev.vars*',
      '**/local-runtime/**', '**/*.session*', '**/telegram.json', '**/result.json', '**/ChatExport_*/**', '**/DataExport_*/**',
      '**/following*.{js,json}', '**/zhiyin-x*.json', '**/twitter-*/**', '**/x-archive*/**', '**/direct-messages*.js'] },
  },
  preview: { host: '127.0.0.1', port: 4178 },
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 900 },
})
