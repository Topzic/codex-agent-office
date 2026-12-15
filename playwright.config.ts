import {defineConfig} from '@playwright/test'
export default defineConfig({
  testDir:'./tests', testMatch:'**/*.spec.ts', workers:1,
  use:{channel:'msedge', baseURL:'http://127.0.0.1:5193'},
  webServer:{command:'node tests/browser-server.ts',url:'http://127.0.0.1:5193',reuseExistingServer:false}
})
