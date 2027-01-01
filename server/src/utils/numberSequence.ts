import { Prisma } from '@prisma/client';

type Db = Prisma.TransactionClient;

const SEQUENCES = {
  INVOICE: { prefix: 'INV', table: Prisma.sql`"invoices"`, column: Prisma.sql`"invoiceNo"` },
  STUDENT: { prefix: 'ADM', table: Prisma.sql`"students"`, column: Prisma.sql`"admissionNo"` },
  TEACHER: { prefix: 'EMP', table: Prisma.sql`"teachers"`, column: Prisma.sql`"employeeNo"` },
  EMPLOYEE: { prefix: 'STF', table: Prisma.sql`"employees"`, column: Prisma.sql`"employeeCode"` },
  CERTIFICATE: { prefix: 'CERT', table: Prisma.sql`"certificates"`, column: Prisma.sql`"serialNo"` },
} as const;

export type SequenceKind = keyof typeof SEQUENCES;

const format = (kind: SequenceKind, value: number): string =>
  `${SEQUENCES[kind].prefix}-${String(value).padStart(5, '0')}`;

/** Atomically moves the counter to one past the larger of its last value and `floor`. */
const advance = async (
  db: Db,
  schoolId: string,
  kind: SequenceKind,
  floor: number,
): Promise<number> => {
  const rows = await db.$queryRaw<{ lastValue: number }[]>`
    INSERT INTO "number_sequences" ("schoolId", "kind", "lastValue")
    VALUES (${schoolId}, ${kind}, ${floor + 1})
    ON CONFLICT ("schoolId", "kind")
    DO UPDATE SET "lastValue" = GREATEST("number_sequences"."lastValue", ${floor}) + 1
    RETURNING "lastValue"`;
  return rows[0]!.lastValue;
};

/** Numbers can also be typed in by hand, so the counter's next value may be in use. */
const isTaken = async (db: Db, schoolId: string, kind: SequenceKind, value: number) => {
  const { table, column } = SEQUENCES[kind];
  const rows = await db.$queryRaw<unknown[]>`
    SELECT 1 FROM ${table} WHERE "schoolId" = ${schoolId} AND ${column} = ${format(kind, value)}`;
  return rows.length > 0;
};

/** The first number after `value` that no record in the school uses. */
const nextFree = async (db: Db, schoolId: string, kind: SequenceKind, value: number): Promise<number> => {
  const { prefix, table, column } = SEQUENCES[kind];
  const rows = await db.$queryRaw<{ free: number }[]>`
    WITH used AS (
      SELECT SUBSTRING(${column} FROM '[0-9]+$')::int AS n FROM ${table}
      WHERE "schoolId" = ${schoolId} AND ${column} ~ ${`^${prefix}-[0-9]{1,9}$`}
    )
    SELECT MIN(start.n) + 1 AS free
    FROM (SELECT ${value}::int AS n UNION SELECT n FROM used WHERE n > ${value}::int) AS start
    WHERE NOT EXISTS (SELECT 1 FROM used WHERE used.n = start.n + 1)`;
  return rows[0]!.free;
};

/**
 * Hands out the next automatic number for a school, e.g. INV-00042. Safe when
 * several are requested at once, and never reuses a number after a delete.
 */
export const nextNumber = async (db: Db, schoolId: string, kind: SequenceKind): Promise<string> => {
  let value = await advance(db, schoolId, kind, 0);
  if (await isTaken(db, schoolId, kind, value)) {
    value = await advance(db, schoolId, kind, (await nextFree(db, schoolId, kind, value)) - 1);
  }
  return format(kind, value);
};

/** Returns a function that lists the numbers `nextNumber` would give, without using them up. */
export const previewNumbers = async (db: Db, schoolId: string, kind: SequenceKind) => {
  const sequence = await db.numberSequence.findUnique({
    where: { schoolId_kind: { schoolId, kind } },
  });
  let value = sequence?.lastValue ?? 0;
  return async (): Promise<string> => {
    value += 1;
    if (await isTaken(db, schoolId, kind, value)) {
      value = await nextFree(db, schoolId, kind, value);
    }
    return format(kind, value);
  };
};
