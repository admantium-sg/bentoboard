'use client'

import { useEffect } from 'react'

import { needsSignIn } from '@/lib/auth/signin'

export function AuthRedirect() {
  useEffect(() => {
    const original = window.fetch.bind(window)
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await original(input as RequestInfo, init)
      if (needsSignIn(response)) {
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
