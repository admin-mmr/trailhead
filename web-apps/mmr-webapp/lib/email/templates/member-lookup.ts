/**
 * member-lookup.ts — "Find my member ID" reply (bilingual).
 *
 * Sent only to the address on file, from the public /member-lookup page. It
 * is the one place a full member ID leaves the system for a typed name, which
 * is why it goes to the inbox and never to the page.
 */

import { wrap, APP_URL } from '../_layout'
import { formatLongDate } from '../../date'
import { esc } from './gala'

const STATUS: Record<string, [string, string]> = {
  active:   ['Active', '有效'],
  inactive: ['Not active', '未生效'],
  expired:  ['Expired', '已过期'],
  pending:  ['Pending payment', '待付款'],
}

export function memberIdLookupEmailHtml(params: {
  firstName: string
  lastName:  string
  memberId:  string
  district:  string | null
  status:    string
  /** YYYY-MM-DD or null */
  expiresAt: string | null
  /** the address this goes to — it is also their sign-in email */
  email:     string
}): string {
  const p = params
  const [stEn, stZh] = STATUS[p.status] ?? [p.status || 'Unknown', p.status || '未知']
  const active = p.status === 'active'
  const lifetime = !!p.expiresAt && p.expiresAt >= '2100-01-01'
  const exp = p.expiresAt && !lifetime ? ` · until ${formatLongDate(p.expiresAt)} / 至 ${formatLongDate(p.expiresAt, 'zh-CN')}` : ''
  const row = (label: string, value: string) => `
    <tr><td style="padding:6px 12px 6px 0;color:#888;font-size:13px;white-space:nowrap;">${label}</td>
        <td style="padding:6px 0;font-size:15px;color:#333;">${value}</td></tr>`
  return wrap(esc(p.firstName), `
    <h2 style="color:#5c35a8;margin:0 0 8px;">Hi ${esc(p.firstName)}, here is your member ID</h2>
    <p style="color:#888;font-size:13px;margin:0 0 20px;">您好，这是您的岚山跑团会员号</p>

    <div style="background:#f5f0ff;border-radius:12px;padding:16px 20px;margin:0 0 20px;text-align:center;">
      <div style="font-size:12px;color:#5c35a8;letter-spacing:1px;">MEMBER ID · 会员号</div>
      <div style="font-size:32px;font-weight:700;color:#5c35a8;letter-spacing:2px;">${esc(p.memberId)}</div>
    </div>

    <table style="border-collapse:collapse;margin:0 0 20px;">
      ${row('Name 姓名', esc(`${p.firstName} ${p.lastName}`.trim()))}
      ${p.district ? row('District 分队', esc(p.district)) : ''}
      ${row('Membership 会员状态', `${stEn} / ${stZh}${lifetime ? ' · lifetime / 终身' : esc(exp)}`)}
      ${row('Sign-in email 登录邮箱', esc(p.email))}
    </table>

    <p style="color:#555;margin:0 0 8px;">
      Use your member ID with your last name to get the member price at club events and to vote in club polls.
      This email address is the one on your membership — use it to sign in.
    </p>
    <p style="color:#555;margin:0 0 20px;">
      报名俱乐部活动（会员价）或参加投票时，请填写会员号和姓氏。本邮箱即您的会员登录邮箱。
    </p>
    ${active ? '' : `<p style="margin:0 0 20px;"><a href="${APP_URL}/join" style="display:inline-block;background:#E86033;color:#fff;
       padding:10px 24px;border-radius:99px;text-decoration:none;font-weight:600;font-size:14px;">Renew membership 续费会员</a></p>`}
    <p style="font-size:12px;color:#888;margin:0;">
      Someone looked up this member record on our website and asked us to email it. If that wasn’t you, you can ignore this email —
      nothing has changed and your ID was not shown on the page. Please keep your member ID to yourself.<br>
      有人在网站上查询了此会员记录并申请发送邮件。如非本人操作，请忽略，账户没有任何改动，网页上也不会显示您的会员号。请勿将会员号告诉他人。
    </p>
  `)
}
