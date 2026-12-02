import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SessionProvider } from './lib/session'
import { App } from './App'
import { Toaster } from './ui/toast'
import { applyBrand, DEFAULT_BRAND } from './lib/brand'
import './styles.css'

applyBrand(DEFAULT_BRAND.name, DEFAULT_BRAND.color)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Reflete o que outros aparelhos fizeram
      refetchInterval: 8000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
      staleTime: 2000,
      retry: 1,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SessionProvider>
          <App />
          <Toaster />
        </SessionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
