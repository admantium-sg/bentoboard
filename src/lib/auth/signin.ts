/**
 * The sign-in state of the app.
 *
 * The server marks an answer that needs a new sign-in with this header. The client
 * reads it and sends the browser back to the start page. A 401 that only means "there
 * is no session" carries no header — the connect page asks for the repositories
 * without a sign-in and shows its own message.
 */
export const SIGN_IN_REQUIRED_HEADER = 'x-bb-sign-in-required'

/** The headers of an answer that needs a new sign-in. */
export function signInRequiredHeaders(): Record<string, string> {
  return { [SIGN_IN_REQUIRED_HEADER]: '1' }
}

/** The answer asks for a new sign-in. */
export function needsSignIn(response: { headers: Headers }): boolean {
  return response.headers.get(SIGN_IN_REQUIRED_HEADER) === '1'
}
