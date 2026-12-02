/**
 * registry-renewal.ts — renewal-confirmation entries for the email template
 * registry (split out so registry.ts stays under the 300-line rule; same
 * pattern as registry-gala.ts). Two previews because the copy differs: an
 * early renewal keeps every day, a lapsed member's year starts on the pay date.
 */

import type { TemplatePreview } from './registry'
import { renewalConfirmationEmailHtml } from './templates'

const BASE = {
  firstName:     'Wei',
  memberId:      'A0123',
  planLabel:     'Individual Membership',
  amount:        30,
  paymentMethod: 'Stripe',
  referenceId:   'pi_3SampleOnly000',
}

export const RENEWAL_TEMPLATE_PREVIEWS: TemplatePreview[] = [
  {
    id:          'renewal_confirmation_early',
    emailType:   'renewal_confirmation',
    label:       'Renewal confirmed — renewed early',
    description: 'Stripe webhook, existing member renews before expiring. Shows status before → now; the new year starts where the old one ends.',
    subject:     'You’re renewed! 续费成功 — valid until March 31, 2028',
    render: () =>
      renewalConfirmationEmailHtml({
        ...BASE,
        previousStatus:    'active',
        previousExpiresAt: '2027-03-31',
        newExpiresAt:      '2028-03-31',
        paidOn:            '2026-12-01',
      }),
  },
  {
    id:          'renewal_confirmation_lapsed',
    emailType:   'renewal_confirmation',
    label:       'Renewal confirmed — welcome back (lapsed)',
    description: 'Stripe webhook, member whose membership had expired pays again. A full year from the payment date.',
    subject:     'Welcome back! 欢迎回来 — valid until June 10, 2027',
    render: () =>
      renewalConfirmationEmailHtml({
        ...BASE,
        planLabel:         'Family Membership',
        amount:            50,
        previousStatus:    'expired',
        previousExpiresAt: '2026-03-31',
        newExpiresAt:      '2027-06-10',
        paidOn:            '2026-06-10',
      }),
  },
]
