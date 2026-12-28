import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ShieldCheck,
  Landmark,
  Briefcase,
  Wallet,
  Users,
  GraduationCap,
  Globe,
  Heart,
  Coins,
  Building,
  Smile,
  HandCoins,
} from 'lucide-react';
import { Brand, Field, request, money, type User, type Account } from './shared';
import './opening.css';

const catalog = {
  SAVINGS: ['Savings', 'Everyday spending and saving', Wallet],
  CURRENT: ['Current', 'Frequent payments and receipts', Landmark],
  SALARY: ['Salary', 'Practice managing a monthly income', Briefcase],
  ZERO_BALANCE: ['Zero Balance', 'Start without a minimum', Coins],
  STUDENT: ['Student', 'Build a campus budget', GraduationCap],
  JOINT: ['Joint', 'Manage funds with a co-owner', Users],
  SENIOR_CITIZEN: ['Senior Citizen', 'Plan retirement spending', Heart],
  MINOR: ['Minor', 'Guardian controls with view-only access for the minor', Smile],
  BUSINESS: ['Business', 'Separate business cash flow', Building],
  NRE: ['NRE', 'Explore overseas earnings in INR', Globe],
  NRO: ['NRO', 'Explore local income as a non-resident', HandCoins],
} as const;
type Product = { type: keyof typeof catalog; minimum: number; rate: number };
const steps = [
  'Account type',
  'Customer details',
  'Synthetic verification',
  'Nominee or guardian',
  'Login credentials',
  'Review',
  'Account number',
  'Dashboard',
];
const post = <T,>(path: string, data: object) =>
  request<T>('/auth/opening' + path, undefined, { method: 'POST', body: JSON.stringify(data) });
export default function OpenAccount() {
  const go = useNavigate();
  const existing = !!sessionStorage.getItem('sumvio_token');
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [list, setList] = useState<Product[]>([]);
  const [product, select] = useState<Product>();
  const [fullName, name] = useState(''),
    [email, mail] = useState(''),
    [partner, invite] = useState(''),
    [nominee, nominate] = useState('');
  const [challenge, setChallenge] = useState({ code: '', challenge: '' }),
    [code, enter] = useState(''),
    [verification, verify] = useState('');
  const [password, pass] = useState(''),
    [repeat, confirm] = useState('');
  const [busy, lock] = useState(false),
    [error, warn] = useState('');
  const [account, created] = useState<Account>();
  const type = product?.type;
  const minor = type === 'MINOR',
    shared = minor || type === 'JOINT';
  const label = type ? catalog[type][0] + ' Account' : 'Choose an account';
  useEffect(() => {
    request<Product[]>('/auth/opening/products')
      .then(setList)
      .catch((e) => warn(e.message));
  }, []);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo(0, 0);
  }, [step]);
  useEffect(() => {
    if (!account) return;
    const timer = setTimeout(() => setStep(7), 1700);
    const redirect = setTimeout(
      () =>
        go('/dashboard', {
          replace: true,
          state: {
            openingMessage:
              label +
              ' · ' +
              account.accountNumber +
              (account.status === 'PENDING' ? ' · Awaiting consent' : ' · Opened successfully'),
          },
        }),
      2300,
    );
    return () => {
      clearTimeout(timer);
      clearTimeout(redirect);
    };
  }, [account, go, label]);
  async function next(e: React.FormEvent) {
    e.preventDefault();
    if (busy || account || !product) return;
    warn('');
    lock(true);
    try {
      const identity = { type, fullName: fullName.trim(), email: email.trim().toLowerCase() };
      if (step === 0 && existing) {
        go('/dashboard', { state: { additionalType: type } });
        return;
      }
      if (step === 1) {
        const issued = await post<typeof challenge>('/challenge', identity);
        setChallenge(issued);
        enter('');
        verify('');
      }
      if (step === 2)
        verify(
          (await post<{ verification: string }>('/verify', { challenge: challenge.challenge, code }))
            .verification,
        );
      if (step === 3 && shared && partner.trim().toLowerCase() === identity.email)
        throw Error('Use a different registered simulator email.');
      if (step === 4) {
        if (password !== repeat) throw Error('The passwords do not match.');
        if (
          !/[a-z]/.test(password) ||
          !/[A-Z]/.test(password) ||
          !/[0-9]/.test(password) ||
          !/[\W_]/.test(password) ||
          new TextEncoder().encode(password).length > 72
        )
          throw Error('Use uppercase, lowercase, a digit and a symbol within 72 bytes.');
      }
      if (step === 5) {
        const r = await post<{ accessToken: string; user: User; account: Account }>('', {
          ...identity,
          password,
          verification,
          nominee: (!minor && nominee.trim()) || undefined,
          partner: shared ? partner.trim() : undefined,
          accepted: true,
        });
        pass('');
        confirm('');
        sessionStorage.setItem('sumvio_token', r.accessToken);
        sessionStorage.setItem('sumvio_user', JSON.stringify(r.user));
        created(r.account);
      }
      setStep(step + 1);
    } catch (err) {
      warn(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      lock(false);
    }
  }
  return (
    <main className="opening">
      <header>
        <Brand />
        <Link to={existing ? '/dashboard' : '/login'}>{existing ? 'Dashboard' : 'Log in'} →</Link>
      </header>
      <div className="opening-layout">
        <aside>
          <span className="eyebrow">
            <ShieldCheck size={16} /> Educational simulation
          </span>
          <h1>
            Open a new <br />
            account.
          </h1>
          <p>
            Use fictional details and a unique demo password. Never enter real banking or identity
            information.
          </p>
          <ol>
            {steps.map((title, i) => (
              <li
                key={title}
                aria-current={step === i ? 'step' : undefined}
                className={step > i ? 'done' : ''}
              >
                <b>{step > i ? <Check size={14} /> : i + 1}</b>
                {title}
              </li>
            ))}
          </ol>
        </aside>
        <form onSubmit={next}>
          <div className="opening-meta">
            <span>STEP {step + 1} / 8</span>
            <span>INR · SV001</span>
          </div>
          <progress aria-label="Application progress" max={8} value={step + 1} />
          <h2 ref={heading} tabIndex={-1}>
            {
              [
                'Choose your account',
                minor ? 'Guardian details' : 'Customer details',
                'Match your demo code',
                minor ? 'Guardian and minor' : shared ? 'Co-owner and nominee' : 'Add a nominee',
                'Secure your login',
                'Review your application',
                account?.status === 'PENDING' ? 'Number reserved' : 'Account opened',
                'Opening your dashboard',
              ][step]
            }
          </h2>
          {step > 0 && step < 6 && (
            <p className="chosen">
              {label} · {product?.rate}% illustrative annual rate · {money(product!.minimum)} minimum
            </p>
          )}
          {step === 0 && (
            <>
              <p>
                Choose one product to start. Rates are illustrative. Fixed and recurring deposits can be
                funded from an active account later.
              </p>
              {!list.length && !error && <p role="status">Loading products…</p>}
              <div className="opening-grid">
                {list.map((p) => {
                  const [title, description, Icon] = catalog[p.type];
                  return (
                    <button
                      type="button"
                      key={p.type}
                      aria-pressed={type === p.type}
                      onClick={() => {
                        select(p);
                        invite('');
                        nominate('');
                        warn('');
                      }}
                    >
                      <Icon size={19} />
                      <strong>{title}</strong>
                      {type === p.type && <Check size={16} />}
                      <small>{description}</small>
                      <span>
                        {p.rate}% · ₹{p.minimum.toLocaleString('en-IN')} minimum
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <p>
                {minor
                  ? 'Register as the guardian. You control transactions. The invited minor can view the account.'
                  : 'Create a fictional profile for this simulation.'}
              </p>
              <Field
                label={minor ? 'Guardian full name' : 'Full name'}
                required
                minLength={2}
                maxLength={80}
                value={fullName}
                autoComplete="off"
                onChange={(e) => name(e.target.value)}
              />
              <Field
                label="Simulator email"
                type="email"
                required
                maxLength={254}
                placeholder="alex@example.invalid"
                autoComplete="off"
                value={email}
                onChange={(e) => mail(e.target.value)}
              />
            </>
          )}
          {step === 2 && (
            <>
              <p>
                Copy the synthetic code below to confirm the profile for {fullName}. This practice check
                expires in 15 minutes. No email or SMS is sent.
              </p>
              <output className="sim-code">{challenge.code}</output>
              <Field
                label="Synthetic verification code"
                placeholder="SIM-000000"
                required
                value={code}
                autoComplete="off"
                onChange={(e) => enter(e.target.value)}
              />
            </>
          )}
          {step === 3 && (
            <>
              {shared && (
                <>
                  <p>
                    {minor
                      ? 'Guardian · ' + fullName + '. The minor has view-only access.'
                      : 'Both owners can transfer, freeze and close the account.'}{' '}
                    The invited customer must accept in their dashboard before activation.
                  </p>
                  <Field
                    label={minor ? 'Registered minor email' : 'Registered co-owner email'}
                    required
                    type="email"
                    maxLength={254}
                    value={partner}
                    onChange={(e) => invite(e.target.value)}
                  />
                </>
              )}
              {!minor && (
                <>
                  <p>
                    A nominee is recorded for practice only and has no account access. You can skip this
                    field.
                  </p>
                  <Field
                    label="Nominee full name (optional)"
                    minLength={2}
                    maxLength={80}
                    value={nominee}
                    onChange={(e) => nominate(e.target.value)}
                  />
                </>
              )}
            </>
          )}
          {step === 4 && (
            <>
              <p>
                Sign in with {email}. Use at least eight characters including uppercase, lowercase, a number
                and a symbol.
              </p>
              <Field
                label="New demo password"
                type="password"
                required
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                value={password}
                onChange={(e) => pass(e.target.value)}
              />
              <Field
                label="Confirm demo password"
                type="password"
                required
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => confirm(e.target.value)}
              />
            </>
          )}
          {step === 5 && (
            <>
              <dl>
                {[
                  [minor ? 'Guardian' : 'Holder', fullName],
                  ['Login', email],
                  ['Synthetic check', 'Matched'],
                  ...(shared ? [[minor ? 'Minor' : 'Co-owner', partner]] : []),
                  ...(!minor ? [['Nominee', nominee || 'None']] : []),
                  ['Opening balance', '₹0.00'],
                  ['Activation', shared ? 'After invitation acceptance' : 'On confirmation'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <label className="agreement">
                <input required type="checkbox" /> I confirm these details are fictional and understand this
                is an educational simulation.
              </label>
            </>
          )}
          {account && (
            <div role="status">
              <p>{label}</p>
              <output className="sim-code">{account.accountNumber}</output>
              <p>
                {account.status === 'PENDING'
                  ? 'Awaiting invitation acceptance.'
                  : 'Your simulator account is active.'}
              </p>
              <Link to="/dashboard" replace>
                Go to dashboard →
              </Link>
            </div>
          )}
          {error && (
            <div className="notice error" role="alert">
              {error}{' '}
              {step === 0 ? (
                <button type="button" onClick={() => location.reload()}>
                  Retry
                </button>
              ) : (
                step === 5 && <Link to="/login">Log in</Link>
              )}
            </div>
          )}
          {!account && (
            <div className="opening-actions">
              {step === 0 && product && <small aria-live="polite">Selected · {label}</small>}
              {step > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    warn('');
                    setStep(step - 1);
                  }}
                >
                  Back
                </button>
              )}
              <button type="submit" className="btn btn-primary" disabled={busy || !product}>
                {busy
                  ? 'Please wait…'
                  : step === 5
                    ? 'Confirm and open'
                    : step === 2
                      ? 'Verify code'
                      : step === 0 && existing
                        ? 'Continue in dashboard'
                        : 'Continue'}
                <ArrowRight size={16} />
              </button>
            </div>
          )}
        </form>
      </div>
    </main>
  );
}
