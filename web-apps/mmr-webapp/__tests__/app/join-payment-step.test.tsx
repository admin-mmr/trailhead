import { render, screen } from '@testing-library/react'
import { PaymentStep } from '@/app/(public)/join/_components/PaymentStep'
import { PLANS } from '@/app/(public)/join/_components/shared'

jest.mock('next/image', () => ({ __esModule: true, default: () => null }))

const props = {
  lang: 'en', currentPlan: PLANS.individual, payMethod: 'card' as const, setPayMethod: jest.fn(),
  memberId: 'A0201',
  info: { firstName: 'C', lastName: 'L', email: 'c@example.com', phone: '', wechatId: '', district: '', gender: 'Female', yearBorn: '', nyrrRunnerName: '' },
  payForm: { payerName: '', paymentDate: '', memoField: '', last4: '' }, setPayForm: jest.fn(),
  stripeTestMode: false, zelleHandle: 'z', venmoHandle: 'v', submitting: false,
  onSubmit: jest.fn(), prevStep: jest.fn(),
}

it('shows card only — no Zelle/Venmo buttons or copy', () => {
  render(<PaymentStep {...props} />)
  expect(screen.queryByRole('button', { name: /zelle/i })).toBeNull()
  expect(screen.queryByRole('button', { name: /venmo/i })).toBeNull()
  expect(screen.queryByText(/zelle|venmo/i)).toBeNull()
  expect(screen.getByText('Please pay $30 by card (Stripe).')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /continue to card payment/i })).toBeInTheDocument()
})

it('Chinese copy is card-only too', () => {
  render(<PaymentStep {...props} lang="zh" />)
  expect(screen.queryByText(/zelle|venmo/i)).toBeNull()
})
