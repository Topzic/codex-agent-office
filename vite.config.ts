import {defineConfig} from 'vite'
export default defineConfig({
  server: {fs: { deny: ['**/.env*','**/*.md','**/.git/**','**/data/**','**/runtime/**','**/*.{crt,pem,sqlite,db}'] }},
  build: {rollupOptions: {output: {manualChunks: {engine: ['phaser']}}}}
})
