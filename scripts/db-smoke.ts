import assert from "node:assert/strict";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

const connectionString = assertDisposableDatabaseUrl(process.env.DATABASE_URL);

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 5_000,
    options: "-c timezone=UTC",
    max: 2,
  }),
});
const id = crypto.randomUUID();
try {
  await prisma.$connect();
  await prisma.$queryRaw`SELECT 1`;
  const probe = await prisma.foundationProbe.create({ data: { id } });
  const found = await prisma.foundationProbe.findUnique({ where: { id } });
  assert.equal(found?.id, probe.id);
  assert.ok(found?.createdAt instanceof Date);
  console.log(
    "Database smoke passed: connected, inserted, read and removed one disposable probe row.",
  );
} finally {
  await prisma.foundationProbe
    .deleteMany({ where: { id } })
    .catch(() => undefined);
  await prisma.$disconnect();
}
