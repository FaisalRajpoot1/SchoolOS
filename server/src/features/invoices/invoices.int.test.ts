import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UserRole, type School, type Student, type User } from '@prisma/client';
import { prisma } from '@/db/prisma';
import { createSchool, createStudent, createUser, startApi, type Api } from '@/test/harness';

let api: Api;
let school: School;
let accountant: User;
let student: Student;

beforeAll(async () => {
  api = await startApi();
});
beforeEach(async () => {
  school = await createSchool();
  accountant = await createUser(school.id, UserRole.ACCOUNTANT);
  student = await createStudent(school.id);
});
afterAll(() => api.stop());

const createInvoice = (amount = 1000) =>
  api.post('/invoices', {
    as: accountant,
    body: { studentId: student.id, title: 'Tuition', items: [{ description: 'Fee', amount }] },
  });

const pay = (invoiceId: string, amount: number) =>
  api.post(`/invoices/${invoiceId}/payments`, { as: accountant, body: { amount } });

describe('payments', () => {
  it('never accepts more than the balance when payments arrive together', async () => {
    const { id } = (await createInvoice(1000)).body.data.invoice;
    const results = await Promise.all(Array.from({ length: 8 }, () => pay(id, 1000)));

    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 400)).toHaveLength(7);
    const invoice = (await api.get(`/invoices/${id}`, { as: accountant })).body.data.invoice;
    expect(invoice).toMatchObject({ status: 'PAID', totals: { paid: 1000, balance: 0 } });
  });

  it('keeps a removed payment on record as voided and stops counting it everywhere', async () => {
    const { id } = (await createInvoice(1000)).body.data.invoice;
    const paymentId = (await pay(id, 1000)).body.data.invoice.payments[0].id;

    const removed = await api.delete(`/invoices/${id}/payments/${paymentId}`, { as: accountant });
    expect(removed.status).toBe(200);
    expect(removed.body.data.invoice).toMatchObject({
      status: 'PENDING',
      totals: { paid: 0, balance: 1000 },
    });

    const row = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(row).toMatchObject({ amount: 1000, voidedById: accountant.id });
    expect(row?.voidedAt).toBeInstanceOf(Date);

    const admin = await createUser(school.id, UserRole.SCHOOL_ADMIN);
    const [list, dashboard, report, insights] = await Promise.all([

      api.get('/invoices', { as: accountant }),
      api.get('/dashboard/accountant', { as: accountant }),
      api.get('/reports/finance', { as: admin }),
      api.get('/ai/insights', { as: admin }),
    ]);
    expect(list.body.data[0].totals.paid).toBe(0);
    expect(dashboard.body.data.finance).toMatchObject({ collected: 0, outstanding: 1000, collectedThisMonth: 0 });
    expect(dashboard.body.data.recentPayments).toEqual([]);
    expect(report.body.data).toMatchObject({ collected: 0, outstanding: 1000 });
    expect(report.body.data.topDefaulters[0].balance).toBe(1000);
    expect(insights.body.data.summary.feeRisk).toBe(1);
  });

  it('refuses to cancel an invoice that still holds money, so income never disappears', async () => {
    const { id } = (await createInvoice(1000)).body.data.invoice;
    const paymentId = (await pay(id, 400)).body.data.invoice.payments[0].id;
    const cancel = () => api.post(`/invoices/${id}/cancel`, { as: accountant });

    expect((await cancel()).status).toBe(409);
    await api.delete(`/invoices/${id}/payments/${paymentId}`, { as: accountant });
    expect((await cancel()).body.data.invoice.status).toBe('CANCELLED');
  });

  it('never adds a late fee to an invoice that is being paid off at the same moment', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { id } = (await createInvoice(1000)).body.data.invoice;
      await prisma.invoice.update({ where: { id }, data: { dueDate: new Date('2026-01-01') } });
      const [payment] = await Promise.all([
        pay(id, 1000),
        api.post('/invoices/apply-late-fees', { as: accountant, body: { amount: 50 } }),
      ]);
      expect(payment.status).toBe(201);
      const { status, totals } = (await api.get(`/invoices/${id}`, { as: accountant })).body.data.invoice;
      expect(totals.paid).toBe(1000);
      expect(status).toBe(totals.balance === 0 ? 'PAID' : 'PARTIAL');
    }
  });

  it('cannot void the same payment twice', async () => {
    const { id } = (await createInvoice()).body.data.invoice;
    const paymentId = (await pay(id, 400)).body.data.invoice.payments[0].id;
    const path = `/invoices/${id}/payments/${paymentId}`;
    expect((await api.delete(path, { as: accountant })).status).toBe(200);
    expect((await api.delete(path, { as: accountant })).status).toBe(404);
  });
});

describe('invoice numbers and history', () => {
  it('gives every invoice its own number when many are created together', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => createInvoice()));
    expect(results.map((r) => r.status)).toEqual(results.map(() => 201));
    expect(new Set(results.map((r) => r.body.data.invoice.invoiceNo)).size).toBe(10);
  });

  it('keeps creating invoices after an older one is gone', async () => {
    const first = (await createInvoice()).body.data.invoice;
    await createInvoice();
    await prisma.invoice.delete({ where: { id: first.id } });
    const next = await createInvoice();
    expect(next.status).toBe(201);
    expect(next.body.data.invoice.invoiceNo).toBe('INV-00003');
  });

  it('has no way to erase an invoice', async () => {
    const { id } = (await createInvoice()).body.data.invoice;
    expect((await api.delete(`/invoices/${id}`, { as: accountant })).status).toBe(404);
    expect(await prisma.invoice.count({ where: { id } })).toBe(1);
  });
});

describe('school separation', () => {
  it("hides one school's invoices from another", async () => {
    const { id } = (await createInvoice()).body.data.invoice;
    const outsider = await createUser((await createSchool()).id, UserRole.ACCOUNTANT);

    expect((await api.get(`/invoices/${id}`, { as: outsider })).status).toBe(404);
    expect((await api.get('/invoices', { as: outsider })).body.data).toEqual([]);
    const payment = await api.post(`/invoices/${id}/payments`, { as: outsider, body: { amount: 1 } });
    expect(payment.status).toBe(404);
    expect(await prisma.payment.count({ where: { invoiceId: id } })).toBe(0);
  });
});
