/**
 * @jest-environment node
 */
import { htmlToText } from '@/lib/email/html-to-text'

describe('htmlToText', () => {
  it('drops style/head and tags, keeps paragraphs on their own lines', () => {
    const html = '<html><head><style>p{color:red}</style></head><body><p>Hi Wei,</p><p>Thanks!</p></body></html>'
    expect(htmlToText(html)).toBe('Hi Wei,\nThanks!')
  })

  it('keeps link URLs so a button still works in a text-only client', () => {
    const html = '<a href="https://my.mmrunners.org/auth/forgot-password?email=a%40b.org" style="x">Set My Password</a>'
    expect(htmlToText(html)).toBe('Set My Password (https://my.mmrunners.org/auth/forgot-password?email=a%40b.org)')
  })

  it('does not repeat a URL that is its own label, and shows mailto labels only', () => {
    expect(htmlToText('<a href="https://x.org">https://x.org</a>')).toBe('https://x.org')
    expect(htmlToText('<a href="mailto:admin@mmrunners.org">admin@mmrunners.org</a>')).toBe('admin@mmrunners.org')
  })

  it('decodes entities and keeps Chinese text intact', () => {
    expect(htmlToText('<p>续费成功&nbsp;&amp; thanks &#8212; MMR</p>')).toBe('续费成功 & thanks — MMR')
  })

  it('lays table cells out on one line per row', () => {
    const html = '<table><tr><td>Member ID</td><td>A0001</td></tr><tr><td>Expires</td><td>March 31, 2028</td></tr></table>'
    expect(htmlToText(html)).toBe('Member ID A0001\nExpires March 31, 2028')
  })

  it('handles empty input', () => {
    expect(htmlToText('')).toBe('')
  })
})
