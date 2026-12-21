import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Percorsi relativi: la build funziona anche aperta da una sottocartella o in un'app desktop.
  base: './',
})
