import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Download, Landmark, RefreshCw, Repeat2 } from 'lucide-react';
import { money, request, type Account, type Transaction } from './shared';
import { download } from './statement';
import './deposits.css';

type Rules = {
  kinds: string[];
  bonus: string;
  minMonths: number;
  penalty: string;
  lateFee: string;
  graceDays: number;
  fd: string;
  rd: string;
};
type Projection = { interest: string; principal: string; total: string; atMaturity: string };
type Quote = Projection & { monthly: string | null; rate: string; maturity: string };
type Plan = {
  id: string;
  kind: string;
  nominee: string | null;
  automatic: boolean;
  periodsPaid: number;
  paidInterest: string;
  months: number;
  rate: string;
  status: string;
  closed: boolean;
  principal: string;
  earned: string;
  fundedMaturity: string;
  monthly: string | null;
  installment: string;
  payout: string;
  maturity: string;
  createdAt: string;
  settledAt: string | null;
  penalty: string;
  lateFee: string;
  graceDays: number;
  renewedFrom: string | null;
  closing: { net: string; penaltyAmount: string } | null;
  projection: Projection | null;
  schedule: {
    period: number;
    status: string;
    fee: string;
    paidAt: string | null;
    due: string;
    canPay: boolean;
  }[];
  entries: Transaction[];
};
type Data = { worker: boolean; canManage: boolean; rules: Rules; plans: Plan[] };
const date = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
const post = <T,>(token: string, body: object) =>
  request<T>('/deposits', token, { method: 'POST', body: JSON.stringify(body) });

async function certificate(d: Plan, account: Account) {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1600;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f3f8ff';
  ctx.fillRect(0, 0, 1200, 1600);
  ctx.fillStyle = '#0b2039';
  ctx.fillRect(0, 0, 1200, 290);
  ctx.fillStyle = '#7bf4de';
  ctx.font = 'bold 32px sans-serif';
  ctx.fillText('SUMVIO   /   EDUCATIONAL SIMULATION', 70, 90);
  ctx.fillStyle = 'white';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText(d.kind + ' deposit certificate', 70, 205);
  const lines = [
    ['Simulation ID', d.id],
    ['Account', account.accountNumber],
    ['Customer', account.user.fullName + (account.partner ? ' / ' + account.partner.fullName : '')],
    ['Status', d.status],
    ['Funded principal', money(d.principal)],
    ['Interest rate', d.rate + '% per year · ' + (d.months ? d.payout : 'Legacy simple interest')],
    ['Opened', date(d.createdAt)],
    ['Maturity', date(d.maturity)],
    ['Nominee', d.nominee || '—'],
    ['Earned at issue', money(d.earned)],
    [d.kind === 'FD' ? 'Renewal' : 'Auto-debit', d.automatic && !d.closed ? 'Authorized' : 'Off'],
    ['Issued', date(new Date().toISOString())],
  ];
  lines.forEach(([label, value], i) => {
    const y = 375 + i * 88;
    ctx.fillStyle = '#426181';
    ctx.font = '28px sans-serif';
    ctx.fillText(label, 70, y);
    ctx.fillStyle = '#0b2039';
    ctx.font = 'bold 29px sans-serif';
    ctx.fillText(value, 425, y, 710);
  });
  ctx.font = '25px sans-serif';
  ctx.fillText('Practice record only. No real funds, bank guarantee or financial value.', 70, 1510);
  const page = pdf.addPage([600, 800]);
  page.drawImage(await pdf.embedPng(canvas.toDataURL()), { x: 0, y: 0, width: 600, height: 800 });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' }));
  link.download = d.kind + '-' + d.id + '.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function DepositHub({
  account: a,
  token,
  reload,
}: {
  account: Account;
  token: string;
  reload: () => Promise<void>;
}) {
  const [data, setData] = useState<Data>();
  const [kind, pick] = useState('FD'),
    [amount, sum] = useState(''),
    [months, term] = useState('12'),
    [rate, annual] = useState('');
  const [automatic, authorize] = useState(false),
    [payout, mode] = useState('CUMULATIVE'),
    [nominee, name] = useState('');
  const [quote, show] = useState<Quote>();
  const [error, warn] = useState(''),
    [busy, lock] = useState(false);
  const key = useRef(crypto.randomUUID());
  const rules = data?.rules;
  const fd = kind === 'FD';
  const body = {
    accountId: a.id,
    kind,
    amount,
    months: Number(months),
    rate,
    payout,
    automatic,
    nominee: nominee.trim() || null,
  };
  useEffect(() => {
    let live = true;
    request<Data>('/deposits/' + a.id, token)
      .then((r) => {
        if (live) {
          setData(r);
          annual(r.rules.fd);
        }
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [a.id, token]);
  async function run(command: object) {
    if (busy) return;
    lock(true);
    warn('');
    try {
      await post(token, { accountId: a.id, ...command });
      await reload();
    } catch (e) {
      warn(String(e));
      lock(false);
    }
  }
  function reset() {
    show(undefined);
    warn('');
    key.current = crypto.randomUUID();
  }
  async function calculate(e: React.FormEvent) {
    e.preventDefault();
    if (quote) {
      await run({ ...body, action: 'open', requestId: key.current });
      return;
    }
    lock(true);
    warn('');
    try {
      show(await post<Quote>(token, { ...body, action: 'quote' }));
    } catch (e) {
      warn(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section className="vault">
      <div className="vault-title">
        <div>
          <span>SUMVIO · EDUCATIONAL SIMULATOR</span>
          <h2>Deposits</h2>
          <p>
            {a.type.replaceAll('_', ' ')} · {a.accountNumber} · {money(a.balance)} available before minimum
          </p>
        </div>
        <button onClick={() => void reload()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>
      {error && <div role="alert">{error}</div>}
      {!data && !error && <p role="status">Loading deposit records…</p>}
      {data && rules && (
        <>
          {!data.worker && (
            <p role="status">
              Scheduled processing is paused. Automatic instructions are saved. Installments and maturity can
              be settled manually.
            </p>
          )}
          {data.canManage ? (
            <fieldset disabled={busy} className="vault-book">
              <form onSubmit={calculate} onChange={reset}>
                <div className="vault-tabs">
                  {rules.kinds.map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={kind === v}
                      onClick={() => {
                        if (v !== kind) {
                          pick(v);
                          annual(v === 'FD' ? rules.fd : rules.rd);
                          authorize(false);
                          mode('CUMULATIVE');
                          reset();
                        }
                      }}
                    >
                      {v === 'FD' ? <Landmark size={18} /> : <Repeat2 size={18} />}
                      {v === 'FD' ? 'Fixed deposit' : 'Recurring deposit'}
                    </button>
                  ))}
                </div>
                <div className="vault-inputs">
                  <label>
                    {fd ? 'Principal (INR)' : 'Monthly installment (INR)'}
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      max="999999999999.99"
                      value={amount}
                      onChange={(e) => sum(e.target.value)}
                    />
                  </label>
                  <label>
                    Tenure in months
                    <input
                      required
                      type="number"
                      min={rules.minMonths}
                      max="120"
                      value={months}
                      onChange={(e) => term(e.target.value)}
                    />
                  </label>
                  <label>
                    Fictional annual rate (%)
                    <input
                      type="number"
                      required
                      min="0"
                      max="20"
                      step="0.01"
                      value={rate}
                      onChange={(e) => annual(e.target.value)}
                    />
                  </label>
                  {fd && (
                    <label>
                      Interest payout
                      <select value={payout} onChange={(e) => mode(e.target.value)}>
                        <option value="CUMULATIVE">Cumulative · monthly compounding</option>
                        <option value="MONTHLY">Monthly · linked account</option>
                      </select>
                    </label>
                  )}
                  <label>
                    Nominee (fictional, optional)
                    <input
                      value={nominee}
                      minLength={2}
                      maxLength={80}
                      onChange={(e) => name(e.target.value)}
                    />
                  </label>
                </div>
                <label className="vault-check">
                  <input type="checkbox" checked={automatic} onChange={(e) => authorize(e.target.checked)} />
                  {fd
                    ? 'Renew proceeds at the same terms on maturity'
                    : 'Authorize monthly simulated debits from this account'}
                </label>
                <button className="vault-go">
                  {busy
                    ? 'Processing…'
                    : quote
                      ? 'Confirm ' + kind + ' · debit ' + money(amount)
                      : 'Calculate maturity'}
                </button>
              </form>
              <aside>
                <CalendarDays size={24} />
                <h3>Maturity estimate</h3>
                {quote ? (
                  <>
                    <strong>{money(quote.atMaturity)}</strong>
                    <p>
                      Due {date(quote.maturity)} · {quote.rate}% per year
                    </p>
                    {quote.monthly && (
                      <p>
                        Principal returned at maturity plus a separate {money(quote.monthly)} monthly coupon.
                      </p>
                    )}
                    <dl>
                      <div>
                        <dt>Total contributions</dt>
                        <dd>{money(quote.principal)}</dd>
                      </div>
                      <div>
                        <dt>Total interest</dt>
                        <dd>{money(quote.interest)}</dd>
                      </div>
                      <div>
                        <dt>Overall proceeds</dt>
                        <dd>{money(quote.total)}</dd>
                      </div>
                    </dl>
                  </>
                ) : (
                  <p>Calculate before confirming. No money moves until you confirm.</p>
                )}
                <p>
                  Fictional rates only.{' '}
                  {Number(rules.bonus) > 0 &&
                    'Includes a ' + rules.bonus + ' percentage point product bonus. '}
                  Early closure reduces the annual rate by {rules.penalty} percentage points, floored at zero.
                  Prior payouts are offset.
                </p>
                {!fd && (
                  <p>
                    First installment today. Projection assumes on-time payments. After the due day and{' '}
                    {rules.graceDays} grace days, missed dues require manual payment with a{' '}
                    {money(rules.lateFee)} fee.
                  </p>
                )}
                {rules.kinds.length === 1 && (
                  <p>
                    {a.type} supports FD only. Minimum tenure {rules.minMonths} months.
                  </p>
                )}
              </aside>
            </fieldset>
          ) : (
            <p>View only. An active account and operating permission are required to manage deposits.</p>
          )}
          <h3>Your portfolio · {data.plans.length}</h3>
          {!data.plans.length && <p>No deposits linked to this account yet.</p>}
          {data.plans.map((d) => {
            const nextDue = d.schedule.find((r) => !r.paidAt);
            const rd = d.kind === 'RD';
            const progress =
              (100 * (Date.now() - Date.parse(d.createdAt))) /
              (Date.parse(d.maturity) - Date.parse(d.createdAt));
            return (
              <article key={d.id} className="vault-card">
                <header>
                  <div>
                    <span>
                      {rd ? 'RECURRING' : 'FIXED'} · {d.rate}% PA · {d.months ? d.payout : 'LEGACY'}
                    </span>
                    <h3>
                      {d.kind} / {d.id.slice(0, 8).toUpperCase()}
                    </h3>
                  </div>
                  <b>{d.status}</b>
                </header>
                <div className="vault-metrics">
                  <div>
                    Principal<strong>{money(d.principal)}</strong>
                  </div>
                  <div>
                    Interest earned<strong>{money(d.earned)}</strong>
                  </div>
                  <div>
                    Maturity<strong>{date(d.maturity)}</strong>
                  </div>
                </div>
                <progress
                  aria-label="Tenure progress"
                  max={100}
                  value={
                    d.closed && d.status === 'MATURED'
                      ? 100
                      : Math.min(
                          100,
                          Math.max(
                            0,
                            d.settledAt
                              ? (100 * (Date.parse(d.settledAt) - Date.parse(d.createdAt))) /
                                  (Date.parse(d.maturity) - Date.parse(d.createdAt))
                              : progress,
                          ),
                        )
                  }
                />
                <p>
                  Opened {date(d.createdAt)} · {d.months ? d.months + ' months' : 'Original booked terms'} ·
                  Paid interest {money(d.paidInterest)} {d.renewedFrom && ' · Renewed FD'}
                </p>
                {d.projection && !d.closed && (
                  <p>
                    Projected maturity {money(d.projection.atMaturity)}{' '}
                    {rd ? 'with all dues paid on time' : ''} ·{' '}
                    {d.automatic ? (rd ? 'Auto-debit on' : 'Renewal on') : 'Manual'} · Nominee{' '}
                    {d.nominee || '—'}
                  </p>
                )}
                {!d.closed && (
                  <p>
                    Funded maturity {money(d.fundedMaturity)}{' '}
                    {d.monthly && ' · Monthly coupon ' + money(d.monthly)}{' '}
                    {nextDue && ' · Next unpaid installment ' + date(nextDue.due) + ' UTC'} · Early rate
                    reduction {d.penalty} pp
                  </p>
                )}
                {d.schedule.length > 0 && (
                  <details>
                    <summary>
                      Installments · {d.schedule.filter((r) => r.paidAt).length}/{d.months} paid ·{' '}
                      {money(d.installment)} each
                    </summary>
                    {d.schedule.map((r) => (
                      <div className="vault-line" key={r.period}>
                        <span>
                          #{r.period} · {date(r.due)}
                        </span>
                        <span>
                          {r.status} {r.paidAt && date(r.paidAt)}{' '}
                          {Number(r.fee) > 0 && ' · Fee ' + money(r.fee)}
                        </span>
                        {r.canPay && (
                          <button
                            disabled={busy}
                            onClick={() => run({ action: 'pay', id: d.id, period: r.period })}
                          >
                            Pay {money(d.installment)}{' '}
                            {r.status === 'MISSED' && '+ ' + money(d.lateFee) + ' fee'}
                          </button>
                        )}
                      </div>
                    ))}
                  </details>
                )}
                <details>
                  <summary>Receipts · {d.entries.length}</summary>
                  {!d.entries.length && <p>See account statements for historical bookings.</p>}
                  {d.entries.map((t) => (
                    <div className="vault-line" key={t.reference}>
                      <span>
                        {date(t.createdAt)} · {t.description}
                      </span>
                      <button onClick={() => download(a.accountNumber, [t], 'pdf', true)}>
                        <Download size={15} />
                        {money(t.amount)}
                      </button>
                    </div>
                  ))}
                </details>
                {data.canManage && !d.closed && d.status === 'ACTIVE' && (
                  <details>
                    <summary>Nominee and instructions</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void run({
                          action: 'settings',
                          id: d.id,
                          nominee: String(f.get('name')).trim() || null,
                          automatic: f.has('automatic'),
                        });
                      }}
                    >
                      <label>
                        Fictional nominee
                        <input name="name" defaultValue={d.nominee || ''} maxLength={80} minLength={2} />
                      </label>
                      {!!d.months && (
                        <label className="vault-check">
                          <input name="automatic" type="checkbox" defaultChecked={d.automatic} />
                          {rd ? 'Authorize monthly auto-debit' : 'Renew at maturity'}
                        </label>
                      )}
                      <button disabled={busy}>Save instructions</button>
                    </form>
                  </details>
                )}
                <div className="vault-line">
                  <button onClick={() => certificate(d, a).catch(() => warn('Certificate download failed.'))}>
                    <Download size={15} /> {d.kind} certificate
                  </button>
                  {data.canManage && d.closing && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            'Settle for approximately ' +
                              money(d.closing!.net) +
                              '? Interest reduction ' +
                              money(d.closing!.penaltyAmount) +
                              '. This ends any automatic instructions.',
                          )
                        )
                          void run({ action: 'close', id: d.id });
                      }}
                    >
                      {d.status === 'ACTIVE' ? 'Close early' : 'Collect maturity'} · {money(d.closing.net)}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </>
      )}
    </section>
  );
}
