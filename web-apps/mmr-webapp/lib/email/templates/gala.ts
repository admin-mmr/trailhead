/**
 * gala.ts — gala registration emails (bilingual)
 *
 *  - galaConfirmationEmailHtml  paid: who is registered, ticket vs contribution split —
 *                               sent to the registrant AND to every guest with an address
 *  - galaResumeLinkEmailHtml    anonymous draft saved: link to come back and finish
 *  - galaPayReminderEmailHtml   unpaid draft: pay to confirm (sent by an admin, e.g. on early close)
 *
 * Unlike the membership templates, every value here can come from an anonymous
 * form (names typed by a non-member), so all of it goes through esc().
 */

import { wrap } from '../_layout'
import { formatLongDate } from '../../date'
import { formatNY } from '../../gala-time'

export interface GalaEmailAttendee {
  name:      string
  priceType: 'member' | 'nonmember'
  price:     number
}

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

const money = (n: number) => `$${n.toFixed(2)}`

function testBanner(): string {
  return `<div style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:10px 14px;
            border-radius:8px;margin:0 0 16px;font-size:13px;">
            TEST — no real money was charged and this registration is not real.
            测试 — 未实际扣款，此报名不生效。</div>`
}

function button(href: string, label: string): string {
  return `<a href="${esc(href)}" style="display:inline-block;background:#E86033;color:#fff;padding:10px 24px;
            border-radius:99px;text-decoration:none;font-weight:600;font-size:14px;">${label}</a>`
}

export function galaConfirmationEmailHtml(params: {
  firstName:   string
  eventTitle:  string
  eventDate:   string   // YYYY-MM-DD
  /** e.g. "4:30 PM – 10:30 PM" (already formatted) */
  eventTime?:  string
  venueName?:  string | null
  venueAddress?: string | null
  orderId:     string
  attendees:   GalaEmailAttendee[]
  ticketTotal: number
  donation:    number
  total:       number
  manageUrl:   string
  isTopUp?:    boolean
  testMode?:   boolean
  /** set when the recipient is a guest: the registrant's name (who paid) */
  registeredBy?: string
  /** everyone in the group across all paid orders, when it differs from `attendees` (a top-up) */
  groupNames?:  string[]
}): string {
  const p = params
  const guest = !!p.registeredBy
  const heading = guest || !p.isTopUp ? 'You’re registered' : 'Guests added'
  const intro = guest
    ? `<strong>${esc(p.registeredBy!)}</strong> registered and paid for you — you don’t need to register separately.<br>
       <strong>${esc(p.registeredBy!)}</strong> 已为您报名并付款，您无需重复报名。`
    : p.isTopUp ? '已为您追加以下来宾，付款已确认。' : '报名成功，付款已确认。以下是您的报名名单和收据。'
  const group = p.groupNames && p.groupNames.length > p.attendees.length ? `
    <p style="font-size:13px;color:#555;margin:16px 0 4px;"><strong>Everyone in your group 同行全部人员</strong></p>
    <p style="font-size:13px;color:#555;margin:0;">${p.groupNames.map(esc).join(' · ')}</p>` : ''
  const rows = p.attendees.map(a => `
    <tr>
      <td style="padding:6px 0;">${esc(a.name)}</td>
      <td style="padding:6px 0;color:#888;">${a.priceType === 'member' ? 'Member 会员' : 'Non-member 非会员'}</td>
      <td style="padding:6px 0;text-align:right;">${money(a.price)}</td>
    </tr>`).join('')

  return wrap(esc(p.firstName), `
    ${p.testMode ? testBanner() : ''}
    <h2 style="color:#5c35a8;margin:0 0 8px;">
      ${heading}, ${esc(p.firstName)}!
    </h2>
    <p style="color:#555;margin:0 0 4px;">
      ${esc(p.eventTitle)} — <strong>${formatLongDate(p.eventDate)}${p.eventTime ? ` · ${esc(p.eventTime)}` : ''}</strong>
    </p>
    ${p.venueName ? `<p style="color:#555;margin:0 0 4px;">
      📍 <strong>${esc(p.venueName)}</strong>${p.venueAddress ? ` · ${esc(p.venueAddress)}` : ''}
    </p>` : ''}
    <p style="color:#555;margin:0 0 20px;">
      ${intro}
    </p>

    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      ${rows}
      <tr style="border-top:1px solid #eee;">
        <td colspan="2" style="padding:8px 0;">Tickets 票款</td>
        <td style="padding:8px 0;text-align:right;">${money(p.ticketTotal)}</td>
      </tr>
      ${p.donation > 0 ? `
      <tr>
        <td colspan="2" style="padding:6px 0;">Extra contribution 额外捐款</td>
        <td style="padding:6px 0;text-align:right;">${money(p.donation)}</td>
      </tr>` : ''}
      <tr style="border-top:2px solid #5c35a8;font-weight:700;">
        <td colspan="2" style="padding:8px 0;">Total paid 实付</td>
        <td style="padding:8px 0;text-align:right;">${money(p.total)}</td>
      </tr>
    </table>

    <p style="font-size:12px;color:#888;margin:16px 0;">
      Tickets include dinner and are not a charitable contribution. ${p.donation > 0
        ? `The extra contribution of ${money(p.donation)} is recorded separately as a donation.`
        : ''}
      票款包含晚宴，不属于捐款${p.donation > 0 ? `；额外的 ${money(p.donation)} 已单独登记为捐款` : ''}。
    </p>

    ${group}
    ${guest ? '' : `<p style="margin:20px 0;">${button(p.manageUrl, 'View or add guests 查看 / 追加来宾')}</p>`}
    <p style="font-size:13px;color:#888;margin:0;">
      Order 订单号: <strong style="font-family:monospace;">${esc(p.orderId)}</strong>
    </p>
  `)
}

export function galaResumeLinkEmailHtml(params: {
  firstName:  string
  eventTitle: string
  resumeUrl:  string
  closesAt:   string   // UTC ISO
  testMode?:  boolean
}): string {
  const p = params
  return wrap(esc(p.firstName), `
    ${p.testMode ? testBanner() : ''}
    <h2 style="color:#5c35a8;margin:0 0 8px;">Your registration is saved</h2>
    <p style="color:#555;margin:0 0 8px;">
      Your ${esc(p.eventTitle)} registration has been saved as a draft. <strong>It is not complete
      until payment goes through</strong> — come back any time before
      ${formatNY(p.closesAt, 'en')} (New York time) to finish.
    </p>
    <p style="color:#555;margin:0 0 20px;">
      您的年会报名已保存为草稿。<strong>付款成功后才算报名完成</strong>，请在 ${formatNY(p.closesAt, 'zh')}（纽约时间）前随时回来继续填写。
    </p>
    <p style="margin:0 0 20px;">${button(p.resumeUrl, 'Continue registration 继续报名')}</p>
    <p style="font-size:12px;color:#888;margin:0;">
      This link opens your own registration — please don’t forward it.
      此链接可直接打开您的报名，请勿转发。
    </p>
  `)
}

export function galaPayReminderEmailHtml(params: {
  firstName:   string
  eventTitle:  string
  eventDate:   string   // YYYY-MM-DD — late payment is accepted until this day
  closesAt:    string   // UTC ISO — when registration closed / closes
  closed:      boolean  // registration is already closed to new sign-ups
  attendees:   string[]
  resumeUrl:   string
  testMode?:   boolean
}): string {
  const p = params
  const list = p.attendees.length
    ? `<ul style="margin:0 0 16px;padding-left:20px;color:#555;">${p.attendees.map(a => `<li>${esc(a)}</li>`).join('')}</ul>`
    : ''
  return wrap(esc(p.firstName), `
    ${p.testMode ? testBanner() : ''}
    <h2 style="color:#5c35a8;margin:0 0 8px;">Please pay to confirm your gala registration</h2>
    <p style="color:#555;margin:0 0 8px;">
      ${p.closed
        ? `Registration for ${esc(p.eventTitle)} closed on ${formatNY(p.closesAt, 'en')} (New York time).
           Because you started your registration before then, <strong>you can still finish it</strong> —
           but it is <strong>not confirmed until you pay</strong>.`
        : `Your ${esc(p.eventTitle)} registration is saved but <strong>not confirmed until you pay</strong>.
           Registration closes ${formatNY(p.closesAt, 'en')} (New York time).`}
      Please complete payment by ${formatLongDate(p.eventDate)}.
    </p>
    <p style="color:#555;margin:0 0 12px;">
      ${p.closed
        ? `年会报名已于 ${formatNY(p.closesAt, 'zh')}（纽约时间）截止。您在截止前已开始报名，<strong>仍可完成付款</strong>，但<strong>付款后才算报名成功</strong>。`
        : `您的年会报名已保存，但<strong>付款后才算报名成功</strong>。报名将于 ${formatNY(p.closesAt, 'zh')}（纽约时间）截止。`}
    </p>
    ${list}
    <p style="margin:20px 0;">${button(p.resumeUrl, 'Finish and pay 完成付款')}</p>
    <p style="font-size:12px;color:#888;margin:0;">
      If the event is full or registration is fully closed by the organizers, unpaid registrations cannot be completed.
      如名额已满或主办方完全关闭报名，未付款的报名将无法完成。
    </p>
  `)
}
