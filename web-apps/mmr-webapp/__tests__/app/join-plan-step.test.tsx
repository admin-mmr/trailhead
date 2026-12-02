import { render, screen } from '@testing-library/react'
import { PlanStep } from '@/app/(public)/join/_components/PlanStep'

const base = { lang: 'en', plan: 'family' as const, setPlan: jest.fn(), nextStep: jest.fn() }

it('family-only member sees just the Family plan and why', () => {
  render(<PlanStep {...base} allowedPlans={['family']} familyMemberCount={2} />)
  expect(screen.getByText('Family Membership')).toBeInTheDocument()
  expect(screen.queryByText('Individual Membership')).toBeNull()
  expect(screen.queryByText('Family Upgrade')).toBeNull()
  expect(screen.getByText(/shared with your family \(2 people\)/)).toBeInTheDocument()
})

it('without a restriction all three plans show and no family notice', () => {
  render(<PlanStep {...base} plan="individual" />)
  expect(screen.getByText('Individual Membership')).toBeInTheDocument()
  expect(screen.getByText('Family Upgrade')).toBeInTheDocument()
  expect(screen.queryByText(/shared with your family/)).toBeNull()
})

it('Chinese notice for family-only', () => {
  render(<PlanStep {...base} lang="zh" allowedPlans={['family']} familyMemberCount={3} />)
  expect(screen.getByText(/共 3 人/)).toBeInTheDocument()
})
