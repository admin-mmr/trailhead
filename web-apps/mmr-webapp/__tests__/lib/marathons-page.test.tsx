/**
 * /portal/marathons — renders the Boston-qualifier guide in both languages.
 */

import React from 'react'
import { render, screen } from '@testing-library/react'
import MarathonsClient from '@/app/(member)/portal/marathons/MarathonsClient'
import { MARATHONS } from '@/lib/marathons'

let mockLang: 'en' | 'zh' = 'en'
jest.mock('@/lib/i18n/context', () => ({
  useLang: () => ({ lang: mockLang }),
}))

describe('MarathonsClient', () => {
  beforeEach(() => { mockLang = 'en' })

  it('shows the standards table, every race, and the reference links', () => {
    render(<MarathonsClient />)
    expect(screen.getByRole('heading', { name: 'Qualifying for Boston' })).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(12) // header + 11 age groups
    expect(screen.getByText('2:55:00')).toBeInTheDocument()
    for (const m of MARATHONS) {
      const link = screen.getByRole('link', { name: new RegExp(m.name) })
      expect(link).toHaveAttribute('href', m.url)
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    expect(screen.getByRole('link', { name: /USATF certified course search/ }))
      .toHaveAttribute('href', 'https://certifiedroadraces.com/search/')
  })

  it('labels Long Island as a Boston qualifier', () => {
    render(<MarathonsClient />)
    const li = screen.getByRole('link', { name: /Long Island Marathon/ }).closest('li')!
    expect(li).toHaveTextContent('Boston qualifier')
  })

  it('renders Chinese copy', () => {
    mockLang = 'zh'
    render(<MarathonsClient />)
    expect(screen.getByRole('heading', { name: '波士顿马拉松资格' })).toBeInTheDocument()
    expect(screen.getByText('2027年5月2日（周日）')).toBeInTheDocument()
  })
})
