import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Phase 1 seed foundation ready. Demo users will be added with the authentication phase.');
}

main().finally(async () => prisma.$disconnect());
