import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { UserRole, type School, type User } from '@prisma/client';
import { prisma } from '@/db/prisma';
import { PASSWORD, createSchool, createUser, startApi, type Api } from '@/test/harness';

// These tests send hundreds of logins; real password hashing would take minutes.
vi.mock('@/utils/password', async (original) => ({
  ...(await original<typeof import('@/utils/password')>()),
  verifyPassword: (password: string) => Promise.resolve(password === PASSWORD),
}));

// Small limits, so each test can reach them with a few requests.
const USER_LIMIT = 10;
const ADDRESS_FAILURE_LIMIT = 40;
vi.mock('@/config/constants', async (original) => ({
  ...(await original<typeof import('@/config/constants')>()),
  API_LIMIT_PER_USER: 10,
  FAILED_LOGIN_LIMIT_PER_ADDRESS: 40,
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
      Array.from({ length: ADDRESS_FAILURE_LIMIT + 5 }, () => createUser(school.id, UserRole.TEACHER)),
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
    for (let i = 0; i <= ADDRESS_FAILURE_LIMIT; i += 1) {
      statuses.push(
        (await login({ ...admin, email: `guess-${i}@example.test` }, '10.2.0.1', 'x')).status,
      );
    }
    expect(statuses[ADDRESS_FAILURE_LIMIT - 1]).toBe(401);
    expect(statuses[ADDRESS_FAILURE_LIMIT]).toBe(429);
  });

  it('counts signed-in requests per user, not per address', async () => {
    const [first, second] = await Promise.all([
      createUser(school.id, UserRole.SCHOOL_ADMIN),
      createUser(school.id, UserRole.SCHOOL_ADMIN),
    ]);
    const callAs = (user: User) => api.get('/auth/me', { as: user, ip: '10.3.0.1' });
    for (let i = 0; i < USER_LIMIT; i += 1) expect((await callAs(first)).status).toBe(200);
    expect((await callAs(first)).status).toBe(429);
    expect((await callAs(second)).status).toBe(200);
  });
});
