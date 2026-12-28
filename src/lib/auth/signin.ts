export const SIGN_IN_REQUIRED_HEADER = 'x-bb-sign-in-required'

export function signInRequiredHeaders(): Record<string, string> {
  return { [SIGN_IN_REQUIRED_HEADER]: '1' }
}

export function needsSignIn(response: { headers: Headers }): boolean {
  return response.headers.get(SIGN_IN_REQUIRED_HEADER) === '1'
}
