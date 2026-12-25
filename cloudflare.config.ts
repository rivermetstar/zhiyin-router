import { defineConfig } from 'cf/config'

const domain = process.env.ZHIYIN_DOMAIN?.trim()
export default defineConfig({
  worker: {
    name: 'zhiyin-router',
    compatibilityDate: '2026-12-01',
    domains: domain ? [domain] : [],
    workersDev: !domain,
    previewUrls: false,
  },
})
