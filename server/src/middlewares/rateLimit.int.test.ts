import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { UserRole, type School, type User } from '@prisma/client';
import { prisma } from '@/db/prisma';
import { PASSWORD, createSchool, createUser, startApi, type Api } from '@/test/harness';

// These tests send hundreds of logins; real password hashing would take minutes.
vi.mock('@/utils/password', async (original) => ({
  ...(await original<typeof import('@/utils/password')>()),
  verifyPassword: (password: string) => Promise.resolve(password === PASSWORD),
}));

let api: Api;
let school: School;
let admin: User;

beforeAll(async () => {
  api = await startApi();
  school = await createSchool();
  admin = await createUser(school.id, UserRole.SCHOOL_ADMIN);
});
afterAll(() => api.stop());

const login = (user: User, ip: string, password = PASSWORD) =>
  api.post('/auth/login', {
    ip,
    body: { schoolCode: school.slug, email: user.email, password },
  });

describe('rate limits', () => {
  it('lets many people in one school sign in from the same address', async () => {
    const users = await Promise.all(
      Array.from({ length: 30 }, () => createUser(school.id, UserRole.TEACHER)),
    );
    const results = [];
    for (const user of users) results.push((await login(user, '10.0.0.1')).status);
    expect(results).toEqual(users.map(() => 200));
  });

  it('still slows down repeated attempts on one account, even from different addresses', async () => {
    const target = await createUser(school.id, UserRole.TEACHER);
    await prisma.user.update({ where: { id: target.id }, data: { isActive: false } });
    const statuses = [];
    for (let i = 0; i < 21; i += 1) {
      statuses.push((await login(target, `10.1.0.${i}`, 'wrong')).status);
    }
    expect(statuses.slice(0, 20)).not.toContain(429);
    expect(statuses[20]).toBe(429);
  });

  it('still blocks one address that keeps guessing across many accounts', async () => {
    const statuses = [];
    for (let i = 0; i < 101; i += 1) {
      statuses.push(
        (await login({ ...admin, email: `guess-${i}@example.test` }, '10.2.0.1', 'x')).status,
      );
    }
    expect(statuses[99]).toBe(401);
    expect(statuses[100]).toBe(429);
  });

  it('counts signed-in requests per user, not per address', async () => {
    const [first, second] = await Promise.all([
      createUser(school.id, UserRole.SCHOOL_ADMIN),
      createUser(school.id, UserRole.SCHOOL_ADMIN),
    ]);
    const a = await Promise.all(
      Array.from({ length: 200 }, () => api.get('/auth/me', { as: first, ip: '10.3.0.1' })),
    );
    const b = await Promise.all(
      Array.from({ length: 200 }, () => api.get('/auth/me', { as: second, ip: '10.3.0.1' })),
    );
    expect([...a, ...b].filter((r) => r.status === 429)).toHaveLength(0);
  });
});
