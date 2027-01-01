-- DropForeignKey
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_studentId_fkey";

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_invoiceId_fkey";

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "voidedAt" TIMESTAMP(3),
ADD COLUMN     "voidedById" TEXT;

-- CreateTable
CREATE TABLE "number_sequences" (
    "kind" TEXT NOT NULL,
    "lastValue" INTEGER NOT NULL,
    "schoolId" TEXT NOT NULL,

    CONSTRAINT "number_sequences_pkey" PRIMARY KEY ("schoolId","kind")
);

-- AddForeignKey
ALTER TABLE "number_sequences" ADD CONSTRAINT "number_sequences_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Start each counter after the highest automatic number already in use.
INSERT INTO "number_sequences" ("schoolId", "kind", "lastValue")
SELECT "schoolId", 'INVOICE', MAX(SUBSTRING("invoiceNo" FROM '[0-9]+$')::int) FROM "invoices" WHERE "invoiceNo" ~ '^INV-[0-9]{1,9}$' GROUP BY "schoolId"
UNION ALL
SELECT "schoolId", 'STUDENT', MAX(SUBSTRING("admissionNo" FROM '[0-9]+$')::int) FROM "students" WHERE "admissionNo" ~ '^ADM-[0-9]{1,9}$' GROUP BY "schoolId"
UNION ALL
SELECT "schoolId", 'TEACHER', MAX(SUBSTRING("employeeNo" FROM '[0-9]+$')::int) FROM "teachers" WHERE "employeeNo" ~ '^EMP-[0-9]{1,9}$' GROUP BY "schoolId"
UNION ALL
SELECT "schoolId", 'EMPLOYEE', MAX(SUBSTRING("employeeCode" FROM '[0-9]+$')::int) FROM "employees" WHERE "employeeCode" ~ '^STF-[0-9]{1,9}$' GROUP BY "schoolId"
UNION ALL
SELECT "schoolId", 'CERTIFICATE', MAX(SUBSTRING("serialNo" FROM '[0-9]+$')::int) FROM "certificates" WHERE "serialNo" ~ '^CERT-[0-9]{1,9}$' GROUP BY "schoolId";
