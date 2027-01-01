import { bindings, defineConfig, exports } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'lanternreach',
    compatibilityDate: '2026-09-01',
    entrypoint: 'worker/index.ts',
    assets: { notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*'] },
    env: {
      HOST_PASSCODE: bindings.secret(),
      ROOMS: bindings.durableObject({ worker: 'lanternreach', exportName: 'Room' }),
      // Five passcode attempts a minute from one address.
      LOGIN_LIMIT: bindings.rateLimit({ namespace: '1001', simple: { limit: 5, period: 60 } }),
    },
    exports: { Room: exports.durableObject({ storage: 'sqlite' }) },
  },
})
