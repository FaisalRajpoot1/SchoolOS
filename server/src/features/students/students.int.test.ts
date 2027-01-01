import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UserRole, type School, type User } from '@prisma/client';
import { prisma } from '@/db/prisma';
import { PASSWORD, createSchool, createStudent, createUser, startApi, type Api } from '@/test/harness';

let api: Api;
let school: School;
let admin: User;

beforeAll(async () => {
  api = await startApi();
});
beforeEach(async () => {
  school = await createSchool();
  admin = await createUser(school.id, UserRole.SCHOOL_ADMIN);
});
afterAll(() => api.stop());

const admit = (admissionNo?: string) =>
  api.post('/students', { as: admin, body: { firstName: 'Ali', lastName: 'Raza', admissionNo } });

describe('removing a student', () => {
  it('refuses when the student has invoices, and keeps the payment history', async () => {
    const student = await createStudent(school.id);
    const invoice = await prisma.invoice.create({
      data: { schoolId: school.id, studentId: student.id, invoiceNo: 'X-1', title: 'Fee', total: 500 },
    });
    await prisma.payment.create({
      data: { schoolId: school.id, invoiceId: invoice.id, amount: 500 },
    });

    const res = await api.delete(`/students/${student.id}`, { as: admin });
    expect(res.status).toBe(409);
    expect(await prisma.payment.count({ where: { invoiceId: invoice.id } })).toBe(1);
  });

  it('has the same protection in the database itself', async () => {
    const student = await createStudent(school.id);
    await prisma.invoice.create({
      data: { schoolId: school.id, studentId: student.id, invoiceNo: 'X-2', title: 'Fee' },
    });
    await expect(prisma.student.delete({ where: { id: student.id } })).rejects.toThrow();
  });

  it('refuses when the student has certificates', async () => {
    const student = await createStudent(school.id);
    await api.post('/certificates', { as: admin, body: { studentId: student.id, type: 'BONAFIDE' } });
    expect((await api.delete(`/students/${student.id}`, { as: admin })).status).toBe(409);
  });

  it('refuses when the student has a hostel bed', async () => {
    const student = await createStudent(school.id);
    const hostel = await prisma.hostel.create({
      data: { schoolId: school.id, name: 'Boys', rooms: { create: { roomNumber: '1', capacity: 2 } } },
      include: { rooms: true },
    });
    await prisma.hostelAllocation.create({
      data: {
        schoolId: school.id,
        roomId: hostel.rooms[0]!.id,
        studentId: student.id,
      },
    });
    expect((await api.delete(`/students/${student.id}`, { as: admin })).status).toBe(409);
  });

  it('still removes a student who was added by mistake', async () => {
    const student = await createStudent(school.id);
    expect((await api.delete(`/students/${student.id}`, { as: admin })).status).toBe(204);
  });
});

describe('automatic numbers', () => {
  it('keeps admitting students after one is removed', async () => {
    const first = (await admit()).body.data.student;
    await admit();
    await api.delete(`/students/${first.id}`, { as: admin });
    const next = await admit();
    expect(next.status).toBe(201);
    expect(next.body.data.student.admissionNo).toBe('ADM-00003');
  });

  it('skips a number someone already typed in by hand', async () => {
    await admit('ADM-00001');
    await admit('ADM-00002');
    expect((await admit()).body.data.student.admissionNo).toBe('ADM-00003');
  });

  it('steps to the next free number, in the preview as well as the real import', async () => {
    await admit('ADM-00001');
    await admit('ADM-00900');
    const rows = [{ firstName: 'A', lastName: 'One' }, { firstName: 'B', lastName: 'Two' }];
    const run = async (dryRun: boolean) =>
      (await api.post('/students/bulk-import', { as: admin, body: { rows, dryRun } })).body.data.results.map(
        (r: { admissionNo: string }) => r.admissionNo,
      );
    expect(await run(true)).toEqual(['ADM-00002', 'ADM-00003']);
    expect(await run(false)).toEqual(['ADM-00002', 'ADM-00003']);
  });

  it('numbers each school separately', async () => {
    await admit();
    const other = await createSchool();
    const otherAdmin = await createUser(other.id, UserRole.SCHOOL_ADMIN);
    const res = await api.post('/students', {
      as: otherAdmin,
      body: { firstName: 'Zara', lastName: 'Malik' },
    });
    expect(res.body.data.student.admissionNo).toBe('ADM-00001');
  });

  it('keeps bulk import working after a student is removed', async () => {
    const first = (await admit()).body.data.student;
    await admit();
    await api.delete(`/students/${first.id}`, { as: admin });
    const rows = [
      { firstName: 'A', lastName: 'One' },
      { firstName: 'B', lastName: 'Two', admissionNo: 'ADM-00004' },
      { firstName: 'C', lastName: 'Three' },
    ];
    const preview = await api.post('/students/bulk-import', { as: admin, body: { rows, dryRun: true } });
    const real = await api.post('/students/bulk-import', { as: admin, body: { rows, dryRun: false } });
    const numbers = (r: typeof real) => r.body.data.results.map((x: { admissionNo: string }) => x.admissionNo);
    expect(real.body.data.failed).toBe(0);
    expect(numbers(real)).toEqual(['ADM-00003', 'ADM-00004', 'ADM-00005']);
    expect(numbers(preview)).toEqual(numbers(real));
  });

  it('keeps numbering staff and teachers after one is removed', async () => {
    const employee = (firstName: string) =>
      api.post('/hr/employees', {
        as: admin,
        body: { firstName, lastName: 'Shah', employmentType: 'FULL_TIME', joiningDate: '2026-01-01' },
      });
    const teacher = (email: string) =>
      api.post('/teachers', {
        as: admin,
        body: { firstName: 'T', lastName: 'Shah', email, password: PASSWORD },
      });
    const e1 = (await employee('One')).body.data.employee;
    await employee('Two');
    await prisma.employee.delete({ where: { id: e1.id } });
    expect((await employee('Three')).status).toBe(201);

    const t1 = (await teacher('t1@example.test')).body.data.teacher;
    await teacher('t2@example.test');
    await api.delete(`/teachers/${t1.id}`, { as: admin });
    expect((await teacher('t3@example.test')).status).toBe(201);
  });
});
