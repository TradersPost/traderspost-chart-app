import { expect, test } from 'vitest'
import { expirationText } from '../src/desk/text.ts'

test('an expiration has its year when the same day of this year is in the list too', () => {
    expect(expirationText('2027-01-15', 16)).not.toMatch(/2027/)
    expect(expirationText('2028-01-21', 387)).toMatch(/2028/)
})
