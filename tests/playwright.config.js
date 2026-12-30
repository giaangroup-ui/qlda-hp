const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: __dirname,
  timeout: 90000,
  retries: 0,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: '/tmp/hp-orb-audit.json' }]],
  use: {
    headless: true,
    ignoreHTTPSErrors: true,
    serviceWorkers: 'allow'
  },
  projects: [
    { name: 'chromium-desktop', use: { browserName: 'chromium' } },
    { name: 'webkit-iphone', use: { browserName: 'webkit' } }
  ]
});
