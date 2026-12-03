import { PrismaClient } from '@prisma/client';

export class PrismaService extends PrismaClient {
  constructor(databaseUrl?: string) {
    super(
      databaseUrl
        ? {
            datasources: {
              db: { url: databaseUrl },
            },
          }
        : undefined,
    );
  }

  public async connect(): Promise<void> {
    await this.$connect();
  }

  public async disconnect(): Promise<void> {
    await this.$disconnect();
  }
}
