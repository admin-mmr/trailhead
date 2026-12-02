/**
 * renewal.ts — "you're renewed" email for an existing member's membership
 * payment (renewal or family upgrade).
 *
 * Bilingual INLINE and stacked (English line, then 中文), the way the club
 * site leads — not two separate halves a reader has to scroll between.
 * Shows the membership BEFORE this payment and NOW, so a member who renewed
 * early can see they lost no days, and a lapsed member sees their fresh year.
 *
 * Dates go through formatLongDate(): new Date('2027-03-31') is UTC midnight
 * and renders a day early west of Greenwich.
 */

import { wrap } from '../_layout'
import { formatLongDate } from '../../date'
import { esc } from './gala'
import { receiptBlock, testBanner } from './payments'

export interface RenewalConfirmationParams {
  firstName:          string
  memberId:           string
  /** Payment label as stored, e.g. 'Individual Membership', 'Family Upgrade'. */
  planLabel:          string
  /** Status + expiration read inside the webhook transaction, before the payment. */
  previousStatus:     string | null
  previousExpiresAt:  string | null
  /** After the payments trigger ran. */
  newExpiresAt:       string
  amount:             number
  paymentMethod:      string
  referenceId:        string
  paidOn:             string
  /** Family payment: everyone it covers (each also gets their own notice). */
  coveredMembers?:    string[]
  testMode?:          boolean
}

const PLAN_ZH: Record<string, string> = {
  'Individual Membership': '个人会员',
  'Family Membership':     '家庭会员',
  'Family Upgrade':        '升级为家庭会员',
}

const STATUS_LABEL: Record<string, { en: string; zh: string; color: string }> = {
  active:   { en: 'Active',   zh: '有效',   color: '#2e7d32' },
  expired:  { en: 'Expired',  zh: '已过期', color: '#b26a00' },
  inactive: { en: 'Inactive', zh: '未激活', color: '#b26a00' },
  pending:  { en: 'Pending',  zh: '待审核', color: '#b26a00' },
}

/** Lapsed = was not active, or its expiration had already passed on the pay date. */
export function wasLapsed(previousStatus: string | null, previousExpiresAt: string | null, paidOn: string): boolean {
  if ((previousStatus ?? '').toLowerCase() !== 'active') return true
  return !previousExpiresAt || previousExpiresAt.slice(0, 10) < paidOn.slice(0, 10)
}

export function renewalConfirmationEmailHtml(p: RenewalConfirmationParams): string {
  const first   = esc(p.firstName)
  const lapsed  = wasLapsed(p.previousStatus, p.previousExpiresAt, p.paidOn)
  const fmtEn   = (d: string | null) => (d ? formatLongDate(d) || d : '—')
  const fmtZh   = (d: string | null) => (d ? formatLongDate(d, 'zh-CN') || d : '—')
  const before  = STATUS_LABEL[(p.previousStatus ?? '').toLowerCase()]
    ?? { en: 'Not active', zh: '未生效', color: '#b26a00' }
  // Expired on the pay date even if the row still said 'active'
  const beforeShown = lapsed && before.en === 'Active'
    ? { en: 'Expired', zh: '已过期', color: '#b26a00' }
    : before
  const planZh  = PLAN_ZH[p.planLabel] ?? ''

  const statusCell = (
    heading: string,
    status: { en: string; zh: string; color: string },
    expires: string | null,
    highlight: boolean,
  ) => `
    <td style="width:50%;vertical-align:top;padding:16px;border-radius:12px;
               background:${highlight ? '#f1ecff' : '#fafafa'};
               border:1px solid ${highlight ? '#cdbdf5' : '#eeeeee'};">
      <p style="margin:0 0 6px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#9b8ec4;">${heading}</p>
      <p style="margin:0 0 10px;font-size:15px;font-weight:700;color:${status.color};">
        ${status.en} · ${status.zh}
      </p>
      <p style="margin:0;font-size:12px;color:#888;">Valid until · 有效期至</p>
      <p style="margin:2px 0 0;font-size:${highlight ? '17px' : '15px'};font-weight:${highlight ? '700' : '500'};color:#333;">
        ${fmtEn(expires)}
      </p>
      <p style="margin:0;font-size:13px;color:#666;">${fmtZh(expires)}</p>
    </td>`

  const deltaNote = lapsed
    ? `Welcome back! Your new year starts today — a full year from your payment date.
       <br><span style="color:#666;">欢迎回家！新的会员年从今天开始，自付款日起整整一年。</span>`
    : `You renewed early, and that never costs you a single day — your new year starts
       where the old one ends.
       <br><span style="color:#666;">提前续费，一天也不会少——新的会员年从原有效期结束时接续开始。</span>`

  const row = (en: string, zh: string, value: string, mono = false) => `
    <tr>
      <td style="font-size:13px;color:#9b8ec4;padding:7px 0;">${en} · ${zh}</td>
      <td style="font-size:14px;color:#333;text-align:right;padding:7px 0;font-weight:600;
                 ${mono ? 'font-family:monospace;' : ''}">${value}</td>
    </tr>`

  return wrap(p.firstName, `
    ${p.testMode ? testBanner() : ''}

    <h2 style="color:#5c35a8;margin:0 0 4px;font-size:22px;">
      Thank you for running with us for another year, ${first}!
    </h2>
    <p style="color:#5c35a8;margin:0 0 20px;font-size:17px;font-weight:600;">
      ${first}，感谢你再一次与岚山同行！
    </p>

    <p style="color:#444;margin:0 0 6px;line-height:1.6;">
      Your membership is renewed, and our whole Misty Mountain family is cheering for you.
      Every early-morning mile, every finish line, every post-run meal is better because you're part of it.
    </p>
    <p style="color:#666;margin:0 0 24px;line-height:1.7;">
      你的会籍已成功续费，岚山大家庭的每一位伙伴都在为你加油！
      每一个清晨的里程、每一条终点线、每一顿跑后的聚餐，都因为有你而更加温暖。
    </p>

    <table role="presentation" style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px 12px;">
      <tr>
        ${statusCell('Before · 续费前', beforeShown, p.previousExpiresAt, false)}
        ${statusCell('Now · 现在', STATUS_LABEL.active, p.newExpiresAt, true)}
      </tr>
    </table>
    <p style="font-size:13px;color:#444;margin:0 0 24px;line-height:1.6;">${deltaNote}</p>

    <div style="border:1px solid #eeeeee;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
      <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#5c35a8;">
        Your membership · 会籍信息
      </p>
      <table style="width:100%;border-collapse:collapse;font-family:sans-serif;">
        ${row('Member ID', '会员编号', esc(p.memberId), true)}
        ${row('Membership type', '会籍类型', `${esc(p.planLabel)}${planZh ? ` · ${planZh}` : ''}`)}
        ${row('Valid until', '有效期至', `${fmtEn(p.newExpiresAt)} · ${fmtZh(p.newExpiresAt)}`)}
      </table>
    </div>

    ${p.coveredMembers && p.coveredMembers.length > 1 ? `
    <div style="border:1px solid #eeeeee;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
      <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#5c35a8;">
        This payment covers your whole family · 本次付款覆盖全家
      </p>
      <p style="margin:0;font-size:14px;color:#333;line-height:1.7;">
        ${p.coveredMembers.map(esc).join(' · ')}
      </p>
      <p style="margin:8px 0 0;font-size:12px;color:#888;">
        Each of them gets their own email showing who paid and the new date. 每位家庭成员都会单独收到通知邮件。
      </p>
    </div>` : ''}

    ${receiptBlock({
      description:   p.planLabel,
      amount:        p.amount,
      paymentMethod: p.paymentMethod,
      paidOn:        p.paidOn,
      referenceId:   p.referenceId,
    })}

    <div style="background:#fff8e7;border-radius:12px;padding:18px 20px;margin-bottom:8px;">
      <p style="margin:0 0 8px;color:#6b4e00;line-height:1.6;">
        Another year of weekly group runs across all five boroughs, a scoring NYRR race team,
        and a community that runs — and eats — together. We can't wait to see you out there.
      </p>
      <p style="margin:0 0 14px;color:#8a6d1f;line-height:1.7;">
        又一年：纽约五个区的每周团跑、为岚山计分的 NYRR 比赛队伍，还有一群一起跑步、一起吃饭的朋友。
        我们在路上等你！
      </p>
      <p style="margin:0;color:#5c35a8;font-weight:700;">
        See you on the road! · 路上见！
      </p>
      <p style="margin:4px 0 0;color:#888;font-size:13px;">
        — Your friends at Misty Mountain Runners · 岚山跑团的伙伴们
      </p>
    </div>
  `)
}
