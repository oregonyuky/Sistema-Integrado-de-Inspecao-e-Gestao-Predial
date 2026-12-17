import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

export type Tx = Prisma.TransactionClient;
export { Prisma };

const g = globalThis as unknown as { __siigpPrisma?: PrismaClient };

function create(): PrismaClient {
  // Durante o `next build` não há consulta ao banco; o build não depende de DATABASE_URL.
  const url = process.env.DATABASE_URL || (process.env.NEXT_PHASE === "phase-production-build" ? "postgresql://build:build@127.0.0.1:1/build" : "");
  if (!url) throw new Error("DATABASE_URL não definido");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

export const db: PrismaClient = g.__siigpPrisma ?? (g.__siigpPrisma = create());
