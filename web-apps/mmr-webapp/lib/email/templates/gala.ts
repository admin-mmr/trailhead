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
import { priceTypeLabel, type PriceType } from '../../gala-shared'

export interface GalaEmailAttendee {
  name:      string
  priceType: PriceType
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
  /** an edit that also removed guests: their tickets' value used to pay for these */
  credit?:     number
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
      <td style="padding:6px 0;color:#888;">${(l => `${l.en} ${l.zh}`)(priceTypeLabel(a.priceType))}</td>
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
      ${(p.credit ?? 0) > 0 ? `
      <tr>
        <td colspan="2" style="padding:6px 0;">Credit from removed guests 已取消来宾抵扣</td>
        <td style="padding:6px 0;text-align:right;">−${money(p.credit!)}</td>
      </tr>` : ''}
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

/**
 * Registration cancelled, or guests removed. Says who is no longer coming,
 * what is refunded (tickets minus the flat fee — the extra contribution is
 * kept as a donation) and how long the card refund takes.
 */
export function galaCancellationEmailHtml(params: {
  firstName:  string
  eventTitle: string
  orderId:    string
  /** whole registration cancelled (vs some guests removed) */
  all:        boolean
  names:      string[]
  gross:      number
  fee:        number
  refund:     number
  /** guests still attending after a partial removal */
  remaining:  string[]
  /** one edit that also added guests: who, and the removed value that paid for them */
  added?:     string[]
  creditUsed?: number
  /** a cheaper swap: the difference kept as a donation (no refunds since 12-07) */
  kept?:      number
  manageUrl:  string
  testMode?:  boolean
}): string {
  const p = params
  const list = (xs: string[]) => `<ul style="margin:0 0 16px;padding-left:20px;color:#555;">${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
  const swap = (p.added?.length ?? 0) > 0
  const creditLine = swap && (p.creditUsed ?? 0) > 0
    ? `<p style="color:#555;margin:0 0 8px;">${money(p.creditUsed!)} of the removed tickets pays for the guests you added. 被取消门票中的 ${money(p.creditUsed!)} 已用于支付新增来宾。</p>`
    : ''
  const refundLine = swap && (p.kept ?? 0) > 0
    ? `<p style="color:#555;margin:0 0 16px;">Thank you — the ${money(p.kept!)} difference is kept as your donation to the club (we don’t issue refunds). 感谢您——差额 ${money(p.kept!)} 将作为您对俱乐部的捐赠（本活动不接受退款）。</p>`
    : swap && p.refund <= 0 && p.fee <= 0
    ? `<p style="color:#555;margin:0 0 16px;">Nothing to pay. 无需付款。</p>`
    : p.refund > 0
    ? `<p style="color:#555;margin:0 0 4px;">Tickets ${money(p.gross)} − processing fee ${money(p.fee)} = <strong>${money(p.refund)} refunded</strong> to your card. It usually appears in 5–10 business days.</p>
       <p style="color:#555;margin:0 0 16px;">门票 ${money(p.gross)} − 手续费 ${money(p.fee)} = <strong>退款 ${money(p.refund)}</strong>，将退回原付款卡，通常 5–10 个工作日到账。</p>`
    : `<p style="color:#555;margin:0 0 16px;">No refund is due (the tickets did not exceed the ${money(p.fee)} processing fee). 门票金额未超过 ${money(p.fee)} 手续费，无退款。</p>`
  return wrap(esc(p.firstName), `
    ${p.testMode ? testBanner() : ''}
    <h2 style="color:#5c35a8;margin:0 0 8px;">${p.all ? 'Your gala registration is cancelled 年会报名已取消' : swap ? 'Guests changed on your gala registration 来宾已更换' : 'Guests removed from your gala registration 已取消部分来宾'}</h2>
    <p style="color:#555;margin:0 0 8px;">${esc(p.eventTitle)} · ${esc(p.orderId)}</p>
    <p style="color:#555;margin:0 0 4px;">${p.all ? 'No longer attending 不再出席：' : swap ? 'Replaced 被更换：' : 'Removed 已取消：'}</p>
    ${list(p.names)}
    ${swap ? `<p style="color:#555;margin:0 0 4px;">Added 新增：</p>${list(p.added!)}` : ''}
    ${creditLine}
    ${refundLine}
    <p style="font-size:13px;color:#777;margin:0 0 16px;">
      Any extra contribution you made is kept as a donation to the club. 额外捐款不予退还，将作为对俱乐部的捐赠。
    </p>
    ${p.all ? '' : `<p style="color:#555;margin:0 0 4px;">Still attending 仍出席：</p>${list(p.remaining)}
      <p style="margin:20px 0;">${button(p.manageUrl, 'View registration 查看报名')}</p>`}
  `)
}

/** "Find my registration": a fresh private link to the registrant's own registration. */
export function galaAccessLinkEmailHtml(params: {
  firstName:  string
  eventTitle: string
  url:        string
  /** already paid (view / change guests) vs an unpaid draft (finish and pay) */
  paid:       boolean
  testMode?:  boolean
}): string {
  const p = params
  return wrap(esc(p.firstName), `
    ${p.testMode ? testBanner() : ''}
    <h2 style="color:#5c35a8;margin:0 0 8px;">Your ${esc(p.eventTitle)} registration</h2>
    <p style="color:#555;margin:0 0 8px;">
      ${p.paid
        ? 'Here is your private link to view your registration and add or change guests.'
        : 'Here is your private link to finish your registration. <strong>It is not complete until payment goes through.</strong>'}
    </p>
    <p style="color:#555;margin:0 0 20px;">
      ${p.paid ? '这是您的专属链接，可查看报名、追加或更换来宾。' : '这是您的专属链接，可继续完成报名。<strong>付款成功后才算报名完成。</strong>'}
    </p>
    <p style="margin:0 0 20px;">${button(p.url, p.paid ? 'View my registration 查看我的报名' : 'Continue registration 继续报名')}</p>
    <p style="font-size:12px;color:#888;margin:0;">
      You asked for this link on the gala page. If you didn’t, you can ignore this email — nothing has changed.
      This link opens your own registration, please don’t forward it.<br>
      此邮件是您在年会页面申请的。如非本人操作，请忽略，报名不会有任何改动。此链接可直接打开您的报名，请勿转发。
    </p>
  `)
}
