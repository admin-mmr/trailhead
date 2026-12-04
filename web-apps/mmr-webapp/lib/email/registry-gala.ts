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
  galaPayReminderEmailHtml,
  galaCancellationEmailHtml,
  galaAccessLinkEmailHtml,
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
        eventTime:   '4:30 PM – 10:30 PM',
        venueName:   'Grand Jade Banquet',
        venueAddress: '46-45 Kissena Blvd, Flushing, NY 11355',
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
        closesAt:   '2027-01-16T04:59:59Z',
      }),
  },
  {
    id:          'gala_guest_confirmation',
    emailType:   'gala_guest_confirmation',
    label:       'Gala — confirmation to a guest',
    description: 'The full confirmation, sent once the order is paid to every guest with an email: the one typed on the form, or a member’s address on file. No manage button — only the registrant can change the order.',
    subject:     'You’re registered — MMR 2027 Annual Gala',
    render: () =>
      galaConfirmationEmailHtml({
        firstName:    'Mei',
        eventTitle:   'Misty Mountain Runners 2027 Annual Gala',
        eventDate:    '2027-02-13',
        eventTime:    '4:30 PM – 10:30 PM',
        venueName:    'Grand Jade Banquet',
        venueAddress: '46-45 Kissena Blvd, Flushing, NY 11355',
        orderId:      'GALA-SAMPLE00',
        attendees: [
          { name: 'Wei Chen',  priceType: 'member',    price: 60 },
          { name: 'Mei Chen',  priceType: 'member',    price: 60 },
          { name: 'Sam Guest', priceType: 'nonmember', price: 70 },
        ],
        ticketTotal:  190,
        donation:     50,
        total:        240,
        manageUrl:    '/gala/gala-2027',
        registeredBy: 'Wei Chen',
      }),
  },
  {
    id:          'gala_pay_reminder',
    emailType:   'gala_pay_reminder',
    label:       'Gala — please pay to confirm (late check-in)',
    description: 'Sent by an admin from /admin/gala to every unpaid draft, e.g. when closing registration early. Preview shows the after-close wording.',
    subject:     'Action needed: pay to confirm your MMR gala registration',
    render: () =>
      galaPayReminderEmailHtml({
        firstName:  'Wei',
        eventTitle: 'Misty Mountain Runners 2027 Annual Gala',
        eventDate:  '2027-02-13',
        closesAt:   '2027-01-10T04:59:59Z',
        closed:     true,
        attendees:  ['Wei Chen', 'Mei Chen', 'Sam Guest'],
        resumeUrl:  '/gala/gala-2027?t=SAMPLE-TOKEN-NOT-VALID',
      }),
  },
  {
    id:          'gala_cancellation',
    emailType:   'gala_cancellation',
    label:       'Gala — registration cancelled / guests removed',
    description: 'Sent to the registrant when they cancel the whole registration or remove guests from the gala page (until the cancel deadline). Shows tickets − $5 fee = refund; the extra contribution is kept. Preview shows guests removed.',
    subject:     'Gala registration updated — refund on its way',
    render: () =>
      galaCancellationEmailHtml({
        firstName:  'Wei',
        eventTitle: 'Misty Mountain Runners 2027 Annual Gala',
        orderId:    'GALA-SAMPLE00',
        all:        false,
        names:      ['Sam Guest'],
        gross:      70,
        fee:        5,
        refund:     65,
        remaining:  ['Wei Chen', 'Mei Chen'],
        manageUrl:  '/gala/gala-2027',
      }),
  },
  {
    id:          'gala_access_link',
    emailType:   'gala_access_link',
    label:       'Gala — find my registration (private link)',
    description: 'Sent when someone types their email in "Find my registration" on the gala page (non-members have no login). Goes only to the registrant address on file, at most once per 10 minutes; the page shows the same message whether or not a registration exists.',
    subject:     'Your link to your MMR gala registration',
    render: () =>
      galaAccessLinkEmailHtml({
        firstName:  'Sam',
        eventTitle: 'Misty Mountain Runners 2027 Annual Gala',
        url:        '/gala/gala-2027?t=SAMPLE-TOKEN-NOT-VALID',
        paid:       true,
      }),
  },
]
