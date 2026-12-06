'use client'

import { useEffect } from 'react'

import { needsSignIn } from '@/lib/auth/signin'

/**
 * The browser goes back to the start page when the server says that the sign-in is
 * over.
 *
 * The server marks such an answer with a header, so a 401 that only means "there is
 * no session" leaves the page alone — the connect page asks for the repositories
 * before the user signed in and shows its own message.
 */
export function AuthRedirect() {
  useEffect(() => {
    const original = window.fetch.bind(window)
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await original(input as RequestInfo, init)
      if (needsSignIn(response)) {
        // A hard navigation: the app shell of the signed-in user goes away with it.
        window.location.replace('/')
      }
      return response
    }) as typeof window.fetch

    return () => {
      window.fetch = original
    }
  }, [])

  return null
}
