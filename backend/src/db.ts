import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

/** Verify PostgreSQL connectivity with a lightweight query. */
export async function checkDbConnection(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
