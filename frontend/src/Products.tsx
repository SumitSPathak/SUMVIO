import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { request, money, type Account, type User } from './shared';
type Item = { id: string; label: string; kind: string; value: string; active: boolean; createdAt: string };
type Admin = { users: number; accounts: number; events: Item[] };
export function Products({
  total,
  account: a,
  user,
  token,
  reload,
  send,
}: {
  total: string;
  account?: Account;
  user: User;
  token: string;
  reload: () => Promise<void>;
  send: (v: string) => void;
}) {
  const [items, set] = useState<Item[]>([]);
  const [admin, stats] = useState<Admin>();
  const [error, warn] = useState('');
  const [busy, lock] = useState(false);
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
      await request<Item>('/banking', token, {
        method: 'POST',
        body: JSON.stringify({ action, ...data }),
      });
      if (action === 'profile') sessionStorage.setItem('sumvio_user', JSON.stringify({ ...user, ...data }));
      await reload();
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
        <Link to="/open-account" state={{ origin: 'accounts' }} className="btn btn-primary">
          Open New Account
        </Link>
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
            Minimum {money(a.minimum)} · Fictional annual rate {a.rate}%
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
