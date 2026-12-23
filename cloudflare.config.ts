export default {
  accountId: '8aa3dfa0e87978bec24855a942403533',
  worker: {
    name: 'editor-docs-cdn',
    entrypoint: './scripts/editor-docs-cdn.mjs',
    compatibilityDate: '2026-12-20',
    workersDev: true,
    previewUrls: false,
    placement: { region: 'aws:ap-east-1' },
    assets: {
      htmlHandling: 'none' as const,
      runWorkerFirst: true,
    },
    env: {
      ASSETS: { type: 'assets' as const },
    },
  },
}
