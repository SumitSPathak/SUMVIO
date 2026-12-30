import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { randomBytes } from 'k6/crypto';
import exec from 'k6/execution';

// Deliberately fixed loopback destination: do not point this script at production.
const base = 'http://127.0.0.1:4000/api';
if (__ENV.BASE_URL && __ENV.BASE_URL !== base) throw new Error('Only the isolated loopback API is supported');
const fixture = new SharedArray('synthetic users', () => JSON.parse(open('./fixtures.local.json')));
const target = Number(__ENV.VUS || 2000);
if (!Number.isInteger(target) || target < 1 || target > 2000 || fixture.length < target) throw new Error('VUS must be 1–2000, with enough fixtures');
const smoke = __ENV.SMOKE === 'true';
export const options = {
  scenarios: { authenticated: { executor: 'ramping-vus', startVUs: 0, stages: smoke ? [
    { duration: '10s', target }, { duration: '30s', target }, { duration: '5s', target: 0 },
  ] : [{ duration: '1m', target: Math.min(200, target) }, { duration: '1m', target }, { duration: '2m', target }, { duration: '20s', target: 0 }], gracefulRampDown: '20s' } },
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<500'], checks: ['rate>0.99'] },
  discardResponseBodies: true,
};
function uuid() {
  const bytes = new Uint8Array(randomBytes(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
export default function () {
  const i = exec.vu.idInTest - 1, user = fixture[i], recipient = fixture[(i + 1) % fixture.length];
  const headers = { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' };
  const params = (name) => ({ headers, tags: { name }, timeout: '10s' });
  const responses = http.batch([
    ['GET', `${base}/accounts`, null, params('accounts')],
    ['GET', `${base}/transactions/history?accountId=${user.accountId}`, null, params('history')],
    ['GET', `${base}/banking/notifications`, null, params('notifications')],
  ]);
  for (const r of responses) check(r, { 'authenticated read is 200': r => r.status === 200 });
  if ((exec.vu.iterationInScenario + i) % 10 === 0) {
    const r = http.post(`${base}/transactions/transfer`, JSON.stringify({ fromAccountId: user.accountId, toAccountNumber: recipient.accountNumber, amount: '1.00', requestId: uuid() }), params('transfer'));
    check(r, { 'transfer is 200': r => r.status === 200 });
  }
  sleep(15 + Math.random() * 3);
}
