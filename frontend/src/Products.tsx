import { useEffect, useState } from 'react';
import { request, money, type Account, type User } from './shared';
type Item = { id: string; label: string; kind: string; value: string; active: boolean; createdAt: string };
type Admin = { users: number; accounts: number; events: Item[] };
const types = [
  'SAVINGS',
  'CURRENT',
  'SALARY',
  'ZERO_BALANCE',
  'STUDENT',
  'JOINT',
  'SENIOR_CITIZEN',
  'MINOR',
  'BUSINESS',
  'NRE',
  'NRO',
];
export function Products({
  initialType,
  total,
  account: a,
  user,
  token,
  reload,
  choose,
  send,
}: {
  initialType?: string;
  total: string;
  account?: Account;
  user: User;
  token: string;
  reload: () => Promise<void>;
  choose: (v: string) => void;
  send: (v: string) => void;
}) {
  const [items, set] = useState<Item[]>([]);
  const [admin, stats] = useState<Admin>();
  const [error, warn] = useState('');
  const [busy, lock] = useState(false);
  const [type, select] = useState(initialType || 'SAVINGS');
  const [partner, email] = useState('');
  const [review, step] = useState(false);
  const shared = ['MINOR', 'JOINT'].includes(type);
  const id = a?.id;
  useEffect(() => {
    request<{ items: Item[] }>('/banking', token)
      .then((r) => set(r.items))
      .catch((e) => warn(String(e)));
    if (user.role === 'ADMIN')
      request<Admin>('/banking/admin', token)
        .then(stats)
        .catch((e) => warn(String(e)));
  }, [token, user.role]);
  async function run(action: string, data: object) {
    if (busy) return;
    lock(true);
    warn('');
    try {
      const result = await request<Item>('/banking', token, {
        method: 'POST',
        body: JSON.stringify({ action, ...data }),
      });
      if (action === 'profile') sessionStorage.setItem('sumvio_user', JSON.stringify({ ...user, ...data }));
      if (action === 'open' && !shared) choose(result.id);
      else if (action === 'open') {
        warn('Invitation sent. The account opens after consent.');
        lock(false);
        step(false);
      } else await reload();
    } catch (e) {
      warn(String(e));
      lock(false);
    }
  }
  function toggle(item: Item) {
    return (
      <button onClick={() => run('toggle', { id: item.id })}>{item.active ? 'Deactivate' : 'Restore'}</button>
    );
  }
  return (
    <fieldset disabled={busy} className="lab products">
      {error && <p role="alert">{error}</p>}
      <section className="panel">
        <h3>Open an account</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!review) {
              step(true);
              return;
            }
            void run('open', { type, partner: shared ? partner : undefined });
          }}
        >
          {review ? (
            <>
              <p>
                Review · {user.fullName} · {type} · INR · SV001 {shared && partner}
              </p>
              <button type="button" onClick={() => step(false)}>
                Back
              </button>
              <button>Confirm opening</button>
            </>
          ) : (
            <>
              <label>
                Product
                <select aria-label="Product" value={type} onChange={(e) => select(e.target.value)}>
                  {types.map((v) => (
                    <option key={v} value={v}>
                      {v.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </label>
              {shared && (
                <label>
                  {type === 'MINOR'
                    ? 'You are the guardian. Enter the view-only minor’s simulator email'
                    : 'Co-owner email. Both owners can transfer and close.'}
                  <input required type="email" value={partner} onChange={(e) => email(e.target.value)} />
                </label>
              )}
              <p>
                Use synthetic profiles only. Opening balance INR 0. Minimum after partial debits INR{' '}
                {type === 'BUSINESS' ? 5000 : ['CURRENT', 'NRE', 'NRO'].includes(type) ? 1000 : 0}.
              </p>
              <button>Review account</button>
            </>
          )}
        </form>
      </section>
      {a && (
        <section className="panel">
          <h3>
            {a.type} · {a.status}
          </h3>
          <p>
            {a.user.fullName} {a.partner && ' / ' + a.partner.fullName} · {a.branch} · {a.accountNumber} ·
            Opened {new Date(a.createdAt).toLocaleDateString()}
          </p>
          <h2>{money(a.balance)}</h2>
          <p>
            Minimum {money(a.minimum)} · Illustrative annual rate {a.rate}%
          </p>
          {a.type === 'MINOR' && a.userId !== user.id ? (
            <p>View only</p>
          ) : (
            !['PENDING', 'CLOSED'].includes(a.status) && (
              <>
                <button
                  onClick={() => run('status', { id, status: a.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE' })}
                >
                  {a.status === 'ACTIVE' ? 'Freeze' : 'Unfreeze'}
                </button>
                <button
                  onClick={() =>
                    confirm('Permanently close this empty account?') &&
                    run('status', { id, status: 'CLOSED' })
                  }
                >
                  Close account
                </button>
                {a.status === 'ACTIVE' && (
                  <>
                    <h3>Term deposits</h3>
                    <p>
                      Manual installments. Simple interest at maturity only. Early redemption returns
                      principal.
                    </p>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void run('term', {
                          id,
                          kind: f.get('kind'),
                          months: Number(f.get('months')),
                          amount: f.get('amount'),
                        });
                      }}
                    >
                      <select aria-label="Deposit product" name="kind">
                        <option value="FD">Fixed</option>
                        <option value="RD">Recurring</option>
                      </select>
                      <input
                        required
                        name="months"
                        aria-label="Term in months"
                        placeholder="Months"
                        type="number"
                        min="1"
                        max="120"
                      />
                      <input
                        name="amount"
                        aria-label="Deposit amount"
                        required
                        placeholder="INR"
                        type="number"
                        min="0.01"
                        step="0.01"
                      />
                      <button>Fund deposit</button>
                    </form>
                    {a.deposits.map((d) => (
                      <div key={d.id}>
                        {d.kind} {money(d.principal)} · {d.rate}% · Interest at maturity {money(d.interest)} ·
                        Due {new Date(d.maturity).toLocaleDateString()}{' '}
                        {d.closed ? (
                          'Redeemed'
                        ) : (
                          <>
                            {d.kind === 'RD' && (
                              <button onClick={() => run('pay', { id: d.id })}>Pay installment</button>
                            )}
                            <button onClick={() => run('redeem', { id: d.id })}>Redeem</button>
                          </>
                        )}
                      </div>
                    ))}
                    <h3>Simulated cards</h3>
                    {['DEBIT', 'CREDIT'].map((kind) => (
                      <button key={kind} onClick={() => run('card', { id, kind })}>
                        Issue {kind}
                      </button>
                    ))}
                  </>
                )}
              </>
            )
          )}
        </section>
      )}
      <section className="panel">
        <h3>Saved details</h3>
        {['beneficiary', 'goal'].map((action) => (
          <form
            key={action}
            onSubmit={(e) => {
              e.preventDefault();
              void run(action, Object.fromEntries(new FormData(e.currentTarget)));
            }}
          >
            <label>
              {action}
              <input required name="label" placeholder="Name" />
            </label>
            <input
              aria-label={action + ' value'}
              required
              name="value"
              placeholder={action === 'goal' ? 'Target INR' : 'SUMVIO number'}
            />
            <button>Save {action}</button>
          </form>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run('profile', Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <label>
            Simulator name
            <input name="fullName" required defaultValue={user.fullName} />
          </label>
          <button>Update profile</button>
        </form>
        {items.length === 0 && <p>No saved items yet</p>}
        {items.map((i) =>
          ['JOINT', 'MINOR'].includes(i.kind) ? (
            <div key={i.id}>
              {i.kind} invitation from {i.label} ·{' '}
              {i.kind === 'MINOR'
                ? 'They operate the account. You can view only.'
                : 'Both can transfer and close.'}
              {i.active ? (
                <>
                  {[true, false].map((accept) => (
                    <button key={String(accept)} onClick={() => run('respond', { id: i.id, accept })}>
                      {accept ? 'Accept' : 'Decline'}
                    </button>
                  ))}
                </>
              ) : (
                'Answered'
              )}
            </div>
          ) : (
            <div key={i.id}>
              {i.kind} · {i.label} · {i.value} · {i.active ? 'Active' : 'Inactive'}{' '}
              {i.kind === 'goal' && (
                <label>
                  {' '}
                  Progress against total balance <progress max={Number(i.value)} value={Number(total)} />
                </label>
              )}
              {toggle(i)}
              {i.kind === 'beneficiary' && i.active && <button onClick={() => send(i.value)}>Send</button>}
            </div>
          ),
        )}
      </section>
      {admin && (
        <section className="panel">
          <h3>Administration</h3>
          {admin.users} users · {admin.accounts} accounts
          {admin.events.map((i) => (
            <p key={i.id}>
              {i.createdAt} {i.kind} {i.label} {i.value} {i.kind === 'ticket' && toggle(i)}
            </p>
          ))}
        </section>
      )}
    </fieldset>
  );
}
