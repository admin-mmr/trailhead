/**
 * registry-account.ts — account entries for the email template registry
 * (password reset, find my member ID). Split out of registry.ts to keep it
 * under the 300-line rule; same type-only import as registry-gala.ts.
 */

import type { TemplatePreview } from './registry'
import { passwordResetEmailHtml, memberIdLookupEmailHtml } from './templates'

export const ACCOUNT_TEMPLATE_PREVIEWS: TemplatePreview[] = [
  {
    id:          'password_reset',
    emailType:   'password_reset',
    label:       'Password reset',
    description: 'Preview only — the real mail carries a live single-use token.',
    subject:     'Reset your MMR password',
    render: () =>
      passwordResetEmailHtml({
        firstName:  'Wei',
        resetUrl:   '/auth/reset-password?token=SAMPLE-TOKEN-NOT-VALID',
        expiryMins: 60,
      }),
  },
  {
    id:          'member_id_lookup',
    emailType:   'member_id_lookup',
    label:       'Find my member ID',
    description: 'Sent from the public /member-lookup page when someone picks a record and clicks "Email me". Goes only to the address on file, at most once per 10 minutes per member. The page itself never shows a full ID for a typed name.',
    subject:     'Your MMR member ID · 您的岚山会员号',
    render: () =>
      memberIdLookupEmailHtml({
        firstName: 'Wei',
        lastName:  'Chen',
        memberId:  'A0123',
        district:  'Queens',
        status:    'active',
        expiresAt: '2028-03-31',
        email:     'sample@example.com',
      }),
  },
]
