import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12;

/**
 * The hash of a random, discarded password. Comparing against it when no real
 * check is possible keeps the response time the same, so timing doesn't reveal
 * which accounts exist. bcrypt rejects a malformed hash instantly, so this must
 * be a real one with the same cost as SALT_ROUNDS.
 */
export const DUMMY_HASH = '$2a$12$evYzqK2d.6HILCSX11ziie5m4Axp6MbvSu82Blxn8t6uxOEW7WIgW';

/** Hashes a plaintext password. */
export const hashPassword = (password: string): Promise<string> =>
  bcrypt.hash(password, SALT_ROUNDS);

/** Verifies a plaintext password against a stored hash. */
export const verifyPassword = (password: string, hash: string): Promise<boolean> =>
  bcrypt.compare(password, hash);
