import { acsTransport } from './acs'
import { gasTransport } from './gas'
import type { EmailProvider, EmailTransport } from './types'

export type { DeliveryResult, EmailProvider, EmailTransport, OutboundEmail } from './types'

/**
 * EMAIL_TRANSPORT = 'acs' | 'gas'. Defaults to 'gas' until the cutover so a
 * deploy alone changes nothing; flip the SWA setting to switch (and back).
 * An unknown value throws rather than guessing which provider was meant.
 */
export function getTransport(): EmailTransport {
  const raw = (process.env.EMAIL_TRANSPORT ?? '').trim().toLowerCase() || 'gas'
  const transports: Record<EmailProvider, EmailTransport> = {
    gas: gasTransport,
    acs: acsTransport,
  }
  const transport = transports[raw as EmailProvider]
  if (!transport) {
    throw new Error(`EMAIL_TRANSPORT='${raw}' is not one of: ${Object.keys(transports).join(', ')}`)
  }
  return transport
}
