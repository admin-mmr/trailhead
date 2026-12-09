/**
 * Render test for the dashboard "My family membership" card.
 */
import React from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { FamilyCard } from '@/app/(member)/portal/_components/FamilyCard'

const FAMILY = {
  canAdd: true, reason: null, familyId: 'B087', expiration: '2027-03-31',
  members: [{ memberId: 'A0639', firstName: 'Xinle', lastName: 'Zhang', district: 'Queens', isMe: true }],
}
const fetchMock = jest.fn()
beforeEach(() => { fetchMock.mockReset(); global.fetch = fetchMock as unknown as typeof fetch })
const reply = (body: unknown, ok = true) => Promise.resolve({ ok, json: async () => body })

it('shows nothing for an individual member', async () => {
  fetchMock.mockReturnValue(reply({ ok: true, data: { ...FAMILY, canAdd: false, reason: 'not_family', members: [] } }))
  const { container } = render(<FamilyCard lang="en" />)
  await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  expect(container).toBeEmptyDOMElement()
})

it('lists the family, adds a person, and shows their new member ID', async () => {
  fetchMock.mockReturnValueOnce(reply({ ok: true, data: FAMILY }))
  render(<FamilyCard lang="en" />)
  expect(await screen.findByText('A0639')).toBeInTheDocument()
  expect(screen.getByText('1 / 4')).toBeInTheDocument()

  fireEvent.click(screen.getByText('Add a family member'))
  // district defaults to the adder's
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('Queens')
  const [first, last, email] = screen.getAllByRole('textbox')
  fireEvent.change(first, { target: { value: 'Jason' } })
  fireEvent.change(last, { target: { value: 'Wang' } })
  fireEvent.change(email, { target: { value: 'jason@example.com' } })

  const after = { ...FAMILY, members: [...FAMILY.members, { memberId: 'A0700', firstName: 'Jason', lastName: 'Wang', district: 'Queens', isMe: false }] }
  fetchMock.mockReturnValueOnce(reply({ ok: true, data: { memberId: 'A0700', mode: 'created', family: after } }))
  fireEvent.click(screen.getByText('Add to my family'))

  expect(await screen.findByText(/Jason Wang was added \(member ID A0700\)/)).toBeInTheDocument()
  const [, init] = fetchMock.mock.calls[1]
  expect(init.method).toBe('POST')
  expect(JSON.parse(init.body)).toEqual({ firstName: 'Jason', lastName: 'Wang', email: 'jason@example.com', district: 'Queens' })
  expect(screen.getByText('2 / 4')).toBeInTheDocument()
})

it('shows the server message when the add is refused', async () => {
  fetchMock.mockReturnValueOnce(reply({ ok: true, data: FAMILY }))
  render(<FamilyCard lang="en" />)
  fireEvent.click(await screen.findByText('Add a family member'))
  fetchMock.mockReturnValueOnce(reply({ ok: false, code: 'contact_admin', error: 'Please write to admin@mmrunners.org.' }, false))
  fireEvent.click(screen.getByText('Add to my family'))
  expect(await screen.findByText('Please write to admin@mmrunners.org.')).toBeInTheDocument()
})
