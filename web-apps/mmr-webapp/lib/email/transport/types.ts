/**
 * The seam between "what email to send" (lib/email/client.ts + templates) and
 * "who actually sends it". Two providers exist while we move off Apps Script:
 *
 *   gas — POST to the Google Apps Script web app, which sends via GmailApp
 *         from admin@. The original path; kept as the rollback.
 *   acs — Azure Communication Services Email, from the verified club domain.
 *
 * EMAIL_TRANSPORT picks one (see ./index.ts). Changing an SWA app setting
 * restarts the app without a deploy, so rolling back is one command.
 */

export type EmailProvider = 'gas' | 'acs'

export interface OutboundEmail {
  to:         string
  subject:    string
  html:       string
  /** Plain-text part. Derived from the HTML when absent. */
  text?:      string
  cc?:        string[]
  /** Metadata only GAS uses (it logs to its own sheet). */
  emailType?: string
  memberId?:  string
}

export interface DeliveryResult {
  provider:  EmailProvider
  /** Provider's id for this message (ACS operation id), when it gives one. */
  messageId: string | null
}

export interface EmailTransport {
  readonly provider: EmailProvider
  /** Resolves once the provider has ACCEPTED the message; throws otherwise. */
  send(message: OutboundEmail): Promise<DeliveryResult>
}
