import { setTokenChecker } from '../lib/auth/token-check'

// The tests do not talk to GitHub: a token is valid unless a test says otherwise.
setTokenChecker(async () => ({ ok: true }))

// Mock window.matchMedia for jsdom environment
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
})