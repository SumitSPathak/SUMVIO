import { randomUUID, createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';

// Never use real users, hosted databases, or the normal development database.
const url = new URL(process.env.DATABASE_URL ?? '');
if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' || url.pathname !== '/sumvio_load' || url.search || process.env.NODE_ENV === 'production') {
  throw Error('Require an isolated loopback PostgreSQL database named sumvio_load');
}
const prisma = new PrismaClient();
const count = 2000;
try {
  if (process.argv[2] === 'verify') {
    const rows = await prisma.$queryRaw<Array<{ mismatches: number }>>`
      SELECT count(*)::int AS mismatches FROM "Account" a LEFT JOIN (
        SELECT ledger, sum(delta) AS total FROM "Posting" GROUP BY ledger
      ) p ON p.ledger = a.id::text WHERE a.balance <> COALESCE(p.total, 0) OR a.balance < 0`;
    const unbalanced = await prisma.$queryRaw<Array<{ count: number }>>`
      SELECT count(*)::int AS count FROM (SELECT reference FROM "Posting" GROUP BY reference HAVING sum(delta) <> 0) bad`;
    const total = await prisma.account.aggregate({ _sum: { balance: true }, _count: true });
    const entries = await prisma.transaction.count({ where: { type: 'TRANSFER_OUT' } });
    console.log(JSON.stringify({ accounts: total._count, balance: total._sum.balance?.toFixed(2), ledgerMismatches: rows[0]?.mismatches, unbalancedReferences: unbalanced[0]?.count, completedTransfers: entries }));
    if (total._count !== count || total._sum.balance?.toFixed(2) !== '2000000.00' || rows[0]?.mismatches !== 0 || unbalanced[0]?.count !== 0) throw Error('Ledger invariants failed');
  } else {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret || secret.length < 32) throw Error('Set a random test-only JWT_ACCESS_SECRET');
    if (await prisma.user.count() || await prisma.account.count()) throw Error('Load database must be empty; create a fresh disposable database');
    const fixture = [];
    for (let offset = 0; offset < count; offset += 100) {
      const users = [], accounts = [], sessions = [], entries = [];
      for (let i = offset; i < Math.min(offset + 100, count); i++) {
        const userId = randomUUID(), accountId = randomUUID(), sid = randomUUID();
        const accountNumber = `SVLOAD${String(i).padStart(6, '0')}`;
        users.push({ id: userId, fullName: `Load User ${i}`, email: `load-${i}@example.invalid`, passwordHash: 'fixture-no-password-login' });
        accounts.push({ id: accountId, userId, accountNumber, type: 'ZERO_BALANCE' as const, balance: 1000 });
        sessions.push({ id: sid, userId, digest: createHash('sha256').update(randomUUID()).digest('hex'), expires: new Date(Date.now() + 3600000) });
        entries.push({ accountId, reference: `SVLOADOPEN${i}`, type: 'DEPOSIT' as const, amount: 1000, balanceBefore: 0, balanceAfter: 1000 });
        const token = jwt.sign({ sub: userId, sid, role: 'CUSTOMER' }, secret, { expiresIn: '1h', issuer: 'sumvio-api', audience: 'sumvio-client' });
        fixture.push({ accountId, accountNumber, token });
      }
      await prisma.$transaction([
        prisma.user.createMany({ data: users }), prisma.account.createMany({ data: accounts }),
        prisma.session.createMany({ data: sessions }), prisma.transaction.createMany({ data: entries }),
      ]);
    }
    writeFileSync(new URL('./fixtures.local.json', import.meta.url), JSON.stringify(fixture), { mode: 0o600 });
    console.log(`Seeded ${fixture.length} synthetic accounts and sessions`);
  }
} finally { await prisma.$disconnect(); }
