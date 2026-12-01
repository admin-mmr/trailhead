/**
 * registry-gala.ts — gala entries for the email template registry.
 *
 * Split out of registry.ts to keep it under the 300-line rule. Type-only import
 * of the registry avoids a runtime cycle; the email_type literals are checked
 * against EmailType at compile time, and the registry test checks coverage.
 */

import type { TemplatePreview } from './registry'
import {
  galaConfirmationEmailHtml,
  galaResumeLinkEmailHtml,
  galaGuestNoticeEmailHtml,
} from './templates'

export const GALA_TEMPLATE_PREVIEWS: TemplatePreview[] = [
  {
    id:          'gala_confirmation',
    emailType:   'gala_confirmation',
    label:       'Gala — registration confirmed',
    description: 'Stripe webhook, after a gala order is paid. Ticket and extra contribution are shown separately.',
    subject:     'You’re registered — MMR 2027 Annual Gala',
    render: () =>
      galaConfirmationEmailHtml({
        firstName:   'Wei',
        eventTitle:  'Misty Mountain Runners 2027 Annual Gala',
        eventDate:   '2027-02-13',
        orderId:     'GALA-SAMPLE00',
        attendees: [
          { name: 'Wei Chen',  priceType: 'member',    price: 60 },
          { name: 'Mei Chen',  priceType: 'member',    price: 60 },
          { name: 'Sam Guest', priceType: 'nonmember', price: 70 },
        ],
        ticketTotal: 190,
        donation:    50,
        total:       240,
        manageUrl:   '/gala/gala-2027',
      }),
  },
  {
    id:          'gala_resume_link',
    emailType:   'gala_resume_link',
    label:       'Gala — draft saved (continue link)',
    description: 'Sent once when someone who is not signed in saves a gala draft. Preview only — the real link carries a private token.',
    subject:     'Your MMR gala registration is saved — finish any time',
    render: () =>
      galaResumeLinkEmailHtml({
        firstName:  'Wei',
        eventTitle: 'Misty Mountain Runners 2027 Annual Gala',
        resumeUrl:  '/gala/gala-2027?t=SAMPLE-TOKEN-NOT-VALID',
        deadline:   '2027-01-15',
      }),
  },
  {
    id:          'gala_guest_notice',
    emailType:   'gala_guest_notice',
    label:       'Gala — you were registered as a guest',
    description: 'Sent to each club member listed as someone else’s guest, once that order is paid.',
    subject:     'You’re on the list for the MMR 2027 Annual Gala',
    render: () =>
      galaGuestNoticeEmailHtml({
        firstName:      'Mei',
        registrantName: 'Wei Chen',
        eventTitle:     'Misty Mountain Runners 2027 Annual Gala',
        eventDate:      '2027-02-13',
      }),
  },
]
