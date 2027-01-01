import bcrypt from 'bcryptjs';
import { expect, it } from 'vitest';
import { DUMMY_HASH, hashPassword } from './password';

it('makes a check against the dummy hash cost as much as a real one', async () => {
  const real = await hashPassword('any-password');
  expect(DUMMY_HASH).toHaveLength(real.length);
  expect(bcrypt.getRounds(DUMMY_HASH)).toBe(bcrypt.getRounds(real));
});
