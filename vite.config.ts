import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build:html` crea un unico file HTML che si apre con un doppio clic.
export default defineConfig(({ mode }) => ({
  plugins: mode === 'singlefile' ? [react(), viteSingleFile()] : [react()],
  // Percorsi relativi: la build funziona anche aperta da una sottocartella o in un'app desktop.
  base: './',
  build: mode === 'singlefile' ? { outDir: 'dist-html', emptyOutDir: true } : undefined,
}))
