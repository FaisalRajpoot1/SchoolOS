import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import { UserRole, type School, type User } from '@prisma/client';
import { createApp } from '@/app';
import { prisma } from '@/db/prisma';
import { signAccessToken } from '@/utils/jwt';

export const PASSWORD = 'correct-horse-battery';
// The lowest bcrypt cost: these accounts only exist to be logged into by tests.
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);

interface ApiResponse {
  status: number;
  // Each test asserts on the exact shape it expects.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  cookie: string | undefined;
}

interface RequestOptions {
  body?: unknown;
  as?: User;
  cookie?: string;
  ip?: string;
}

/** Starts the real Express app on a free port and returns a tiny JSON client. */
export const startApi = async () => {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

  const request = async (
    method: string,
    path: string,
    { body, as, cookie, ip }: RequestOptions = {},
  ): Promise<ApiResponse> => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(as ? { Authorization: `Bearer ${tokenFor(as)}` } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(ip ? { 'X-Forwarded-For': ip } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return {
      status: res.status,
      body: text ? JSON.parse(text) : null,
      cookie: res.headers.getSetCookie()[0]?.split(';')[0],
    };
  };

  return {
    get: (path: string, options?: RequestOptions) => request('GET', path, options),
    post: (path: string, options?: RequestOptions) => request('POST', path, options),
    patch: (path: string, options?: RequestOptions) => request('PATCH', path, options),
    delete: (path: string, options?: RequestOptions) => request('DELETE', path, options),
    stop: async () => {
      await new Promise((resolve) => server.close(resolve));
      await prisma.$disconnect();
    },
  };
};

export type Api = Awaited<ReturnType<typeof startApi>>;

export const tokenFor = (user: User): string =>
  signAccessToken({ sub: user.id, role: user.role, schoolId: user.schoolId });

export const createSchool = (): Promise<School> =>
  prisma.school.create({ data: { name: 'Test School', slug: `test-${randomUUID()}` } });

export const createUser = (schoolId: string | null, role: UserRole): Promise<User> =>
  prisma.user.create({
    data: {
      schoolId,
      role,
      email: `${randomUUID()}@example.test`,
      passwordHash: PASSWORD_HASH,
      firstName: 'Test',
      lastName: role,
    },
  });

export const createStudent = (schoolId: string) =>
  prisma.student.create({
    data: { schoolId, admissionNo: randomUUID(), firstName: 'Sara', lastName: 'Khan' },
  });
