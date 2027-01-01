import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserRole, type School, type User } from '@prisma/client';
import { env } from '@/config/env';
import { prisma } from '@/db/prisma';
import { PASSWORD, createSchool, createUser, startApi, type Api } from '@/test/harness';

let api: Api;
let school: School;
let admin: User;

beforeAll(async () => {
  api = await startApi();
  school = await createSchool();
  admin = await createUser(school.id, UserRole.SCHOOL_ADMIN);
});
afterAll(() => api.stop());

const login = (target: School, user: User, password = PASSWORD) =>
  api.post('/auth/login', {
    body: { schoolCode: target.slug, email: user.email, password },
  });

describe('school login', () => {
  it('signs in with the short school code', async () => {
    const res = await api.post('/auth/login', {
      body: { schoolCode: school.slug.toUpperCase(), email: admin.email, password: PASSWORD },
    });
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(admin.id);
  });

  it('gives the same answer for an unknown school, an unknown email and a wrong password', async () => {
    const attempts = await Promise.all([
      login({ ...school, slug: 'no-such-school' }, admin),
      login(school, { ...admin, email: 'nobody@example.test' }),
      login(school, admin, 'wrong-password'),
    ]);
    for (const res of attempts) {
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Invalid credentials');
    }
  });

  it('does not let a user of one school into another', async () => {
    const other = await createSchool();
    expect((await login(other, admin)).status).toBe(401);
  });

  it('blocks login and session refresh when the school is switched off', async () => {
    const offSchool = await createSchool();
    const user = await createUser(offSchool.id, UserRole.TEACHER);
    const session = await login(offSchool, user);
    expect(session.status).toBe(200);

    await prisma.school.update({ where: { id: offSchool.id }, data: { isActive: false } });

    expect((await login(offSchool, user)).status).toBe(403);
    expect((await api.post('/auth/refresh', { cookie: session.cookie })).status).toBe(403);

    await prisma.school.update({ where: { id: offSchool.id }, data: { isActive: true } });
    expect((await api.post('/auth/refresh', { cookie: session.cookie })).status).toBe(200);
  });
});

describe('school codes', () => {
  it('stay short enough to sign in with when two schools have the same long name', async () => {
    const owner = await createUser(null, UserRole.SUPER_ADMIN);
    const name = `${crypto.randomUUID()}-${'x'.repeat(40)}`;
    for (let i = 0; i < 2; i += 1) {
      const email = `head-${i}@long.test`;
      const created = await api.post('/schools', {
        as: owner,
        body: { name, admin: { email, password: PASSWORD, firstName: 'Head', lastName: 'Teacher' } },
      });
      expect(created.status).toBe(201);
      const saved = await prisma.school.findFirstOrThrow({
        where: { name: name.trim() === name ? name : { startsWith: name.trim() }, users: { some: { email } } },
      });
      const res = await api.post('/auth/login', {
        body: { schoolCode: saved.slug, email, password: PASSWORD },
      });
      expect(res.status).toBe(200);
    }
  });
});

describe('password reset token', () => {
  it('is never sent back in the response unless a developer switched that on', async () => {
    const before = env.RETURN_RESET_TOKEN;
    env.RETURN_RESET_TOKEN = false;
    const res = await api.post('/auth/forgot-password', {
      body: { schoolCode: school.slug, email: admin.email },
    });
    env.RETURN_RESET_TOKEN = before;
    expect(res.status).toBe(200);
    expect(res.body.data).toBeUndefined();
  });
});

describe('platform login', () => {
  it('signs in a super admin, who has no school', async () => {
    const owner = await createUser(null, UserRole.SUPER_ADMIN);
    const res = await api.post('/auth/platform/login', {
      body: { email: owner.email, password: PASSWORD },
    });
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ id: owner.id, role: 'SUPER_ADMIN', schoolId: null });
    expect((await api.post('/auth/refresh', { cookie: res.cookie })).status).toBe(200);
  });

  it('refuses a school user', async () => {
    const res = await api.post('/auth/platform/login', {
      body: { email: admin.email, password: PASSWORD },
    });
    expect(res.status).toBe(401);
  });

  it('lets a super admin reset a forgotten password', async () => {
    const owner = await createUser(null, UserRole.SUPER_ADMIN);
    const forgot = await api.post('/auth/platform/forgot-password', { body: { email: owner.email } });
    const reset = await api.post('/auth/reset-password', {
      body: { token: forgot.body.data.resetToken, password: 'a-brand-new-password' },
    });
    expect(reset.status).toBe(200);
  });
});
