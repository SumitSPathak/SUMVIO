
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import {
  Activity, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bell, ChevronDown,
  CreditCard, Eye, EyeOff, Home, Landmark, LogOut, Menu,
  RefreshCw, Send, ShieldCheck, UserRound, Wallet, X
} from 'lucide-react';

const API = 'http://localhost:4000/api';

type User = {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  role: string;
};

type Account = {
  id: string;
  accountNumber: string;
  type: string;
  status: string;
  currency: string;
  balance: string;
  createdAt: string;
};

type Transaction = {
  id: string;
  reference: string;
  type: string;
  amount: string;
  balanceBefore: string;
  balanceAfter: string;
  description?: string;
  accountId: string;
  createdAt: string;
};

async function request<T>(
  path: string,
  token?: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data?.error?.message ||
      data?.message ||
      'Something went wrong. Please try again.'
    );
  }

  return data as T;
}

const money = (value: string | number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const dateTime = (value: string) =>
  new Date(value).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark">S</span>
      <span>
        SUMVIO
        <small>SMART DIGITAL FINANCE</small>
      </span>
    </Link>
  );
}

function Field({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} />
    </label>
  );
}

function Notice({
  children,
  kind = 'error',
}: {
  children: React.ReactNode;
  kind?: 'error' | 'success';
}) {
  return <div className={`notice ${kind}`}>{children}</div>;
}

function HomePage() {
  return (
    <main className="landing">
      <nav className="landing-nav">
        <Brand />
        <div className="landing-links">
          <a href="#features">Features</a>
          <a href="#security">Security</a>
        </div>
        <div className="landing-actions">
          <Link to="/login" className="text-link">Log in</Link>
          <Link to="/register" className="btn btn-primary btn-sm">
            Get started <ArrowUpRight size={16} />
          </Link>
        </div>
      </nav>

      <section className="hero">
        <div className="eyebrow">
          <Activity size={15} /> A smarter way to explore digital finance
        </div>
        <h1>Your Money.<br /><span>Your Future.</span></h1>
        <p className="hero-copy">
          A clearer view of your accounts. Thoughtful tools for everyday money management, built around you.
        </p>
        <div className="hero-actions">
          <Link to="/register" className="btn btn-primary">
            Explore SUMVIO <ArrowUpRight size={17} />
          </Link>
          <a className="text-link" href="#features">Discover features</a>
        </div>
        <div className="hero-note">
          <ShieldCheck size={16} />
          An educational banking simulation for learning and demonstration.
        </div>

        <div className="landing-preview">
          <div className="preview-top">
            <span className="window-dots">● ● ●</span>
            <span>SUMVIO / ACCOUNT OVERVIEW</span>
          </div>
          <div className="preview-cards">
            <div className="preview-balance">
              <small>TOTAL BALANCE · DEMO</small>
              <strong>₹ 2,48,650.00</strong>
              <span>Illustrative demo data</span>
            </div>
            <div className="preview-side">
              <Wallet />
              <small>YOUR ACCOUNTS</small>
              <b>Everyday banking</b>
              <span>Simple. Clear. In control.</span>
            </div>
            <div className="preview-chart">
              <div>
                <b>Account activity</b>
                <small>DEMO</small>
              </div>
              <div className="chart-bars">
                {[34, 52, 42, 72, 48, 86, 62, 94, 58, 76, 48, 68].map((v, i) => (
                  <i key={i} style={{ height: `${v}%` }} />
                ))}
              </div>
              <div className="chart-months">
                {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map(m => (
                  <span key={m}>{m}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="features" id="features">
        <div className="eyebrow">BUILT FOR CLARITY</div>
        <h2>Money management,<br />without the noise.</h2>
        <div className="feature-grid">
          <article>
            <Wallet />
            <h3>One clear view</h3>
            <p>Bring account activity and balances into one simple overview.</p>
          </article>
          <article>
            <ArrowLeftRight />
            <h3>Simple transfers</h3>
            <p>Explore an internal transfer experience with clear confirmations.</p>
          </article>
          <article>
            <ShieldCheck />
            <h3>Security-minded</h3>
            <p>Thoughtful access controls and transparent activity history.</p>
          </article>
        </div>
      </section>

      <section className="disclosure" id="security">
        <ShieldCheck />
        <p>
          <b>Built as a simulation.</b> SUMVIO is an educational software project.
          It is not a licensed bank, does not hold deposits, and does not process
          real payments or move real money.
        </p>
      </section>

      <footer>
        <Brand />
        <span>© {new Date().getFullYear()} SUMVIO · Your Money. Your Future.</span>
      </footer>
    </main>
  );
}

function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isRegister = mode === 'register';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);

    try {
      if (isRegister) {
        await request('/auth/register', undefined, {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            phone: phone || undefined,
            password,
          }),
        });
        navigate('/login', { state: { registered: true } });
      } else {
        const result = await request<{ accessToken: string; user: User }>(
          '/auth/login',
          undefined,
          {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          }
        );

        localStorage.setItem('sumvio_token', result.accessToken);
        localStorage.setItem('sumvio_user', JSON.stringify(result.user));
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-layout">
      <div className="auth-aside">
        <Brand />
        <div>
          <div className="eyebrow">
            <ShieldCheck size={15} /> SIMPLE · CLEAR · IN CONTROL
          </div>
          <h1>Banking tools,<br /><span>made clearer.</span></h1>
          <p>
            Explore account management and transaction flows in a safe educational simulation.
          </p>
        </div>
        <div className="auth-aside-foot">SUMVIO · SMART DIGITAL FINANCE</div>
      </div>

      <main className="auth-main">
        <div className="auth-card">
          <Link to="/" className="back-link">← Back to home</Link>
          <div className="auth-icon"><Landmark /></div>
          <h2>{isRegister ? 'Create your account' : 'Welcome back'}</h2>
          <p>
            {isRegister
              ? 'Set up your SUMVIO demo profile.'
              : 'Sign in to continue to your dashboard.'}
          </p>

          {error && <Notice>{error}</Notice>}

          <form onSubmit={submit}>
            {isRegister && (
              <Field
                label="Full name"
                placeholder="Enter your full name"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                required
                minLength={2}
              />
            )}

            <Field
              label="Email address"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />

            {isRegister && (
              <Field
                label="Phone (optional)"
                placeholder="Phone number"
                value={phone}
                onChange={e => setPhone(e.target.value)}
              />
            )}

            <label className="field">
              <span>Password</span>
              <div className="password-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  minLength={isRegister ? 8 : 1}
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>

            <button className="btn btn-primary btn-full" disabled={busy}>
              {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Log in'}
              <ArrowUpRight size={17} />
            </button>
          </form>

          <div className="auth-switch">
            {isRegister ? 'Already have an account?' : "Don't have an account?"}
            {' '}
            <Link to={isRegister ? '/login' : '/register'}>
              {isRegister ? 'Log in' : 'Create one'}
            </Link>
          </div>

          <div className="auth-disclaimer">
            <ShieldCheck size={15} />
            Educational banking simulation only. No real money or payments.
          </div>
        </div>
      </main>
    </div>
  );
}

function Dashboard() {
  const navigate = useNavigate();
  const token = localStorage.getItem('sumvio_token') || '';
  const savedUser = localStorage.getItem('sumvio_user');
  const user: User | null = savedUser ? JSON.parse(savedUser) : null;

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [active, setActive] = useState('Overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [action, setAction] = useState<'deposit' | 'withdraw' | 'transfer' | null>(null);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [toAccount, setToAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('ALL');
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const [notifications, setNotifications] = useState<
    { id: string; title: string; message: string; createdAt: string }[]
  >(() => {
    try {
      return JSON.parse(localStorage.getItem('sumvio_notifications') || '[]');
    } catch {
      return [];
    }
  });

  const logout = useCallback(() => {
    localStorage.removeItem('sumvio_token');
    localStorage.removeItem('sumvio_user');
    navigate('/login');
  }, [navigate]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const data = await request<{ accounts: Account[] }>('/accounts', token);
      setAccounts(data.accounts || []);

      const current =
        data.accounts?.find(a => a.id === selected) || data.accounts?.[0];

      if (current) {
        setSelected(current.id);
        const history = await request<{ transactions: Transaction[] }>(
          `/transactions/history?accountId=${encodeURIComponent(current.id)}`,
          token
        );
        setTransactions(history.transactions || []);
      } else {
        setTransactions([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard');
    } finally {
      setLoading(false);
    }
  }, [token, selected]);

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    void load();
  }, [token, navigate]); // load on mount

  const account = accounts.find(a => a.id === selected) || accounts[0];

  const total = useMemo(
    () => accounts.reduce((sum, a) => sum + Number(a.balance), 0),
    [accounts]
  );

  const filteredTransactions = useMemo(
    () =>
      transactions.filter(t => {
        const q = searchText.trim().toLowerCase();

        const matchesText =
          !q ||
          [t.reference, t.description || '', t.type].some(v =>
            v.toLowerCase().includes(q)
          );

        const matchesType = typeFilter === 'ALL' || t.type === typeFilter;
        const age = Date.now() - new Date(t.createdAt).getTime();

        const matchesDate =
          dateFilter === 'ALL' ||
          (dateFilter === '7D' && age <= 7 * 86400000) ||
          (dateFilter === '30D' && age <= 30 * 86400000);

        return matchesText && matchesType && matchesDate;
      }),
    [transactions, searchText, typeFilter, dateFilter]
  );

  function addNotification(title: string, message: string) {
    setNotifications(previous => {
      const next = [
        {
          id: `${Date.now()}`,
          title,
          message,
          createdAt: new Date().toISOString(),
        },
        ...previous,
      ].slice(0, 12);

      localStorage.setItem('sumvio_notifications', JSON.stringify(next));
      return next;
    });
  }

  async function executeAction() {
    if (!account || !action) return;

    setError('');
    setSuccess('');
    setBusy(true);

    try {
      const body =
        action === 'transfer'
          ? {
              fromAccountId: account.id,
              toAccountNumber: toAccount.trim(),
              amount,
              description,
            }
          : {
              accountId: account.id,
              amount,
              description,
            };

      const endpoint =
        action === 'deposit'
          ? '/transactions/deposit'
          : action === 'withdraw'
            ? '/transactions/withdraw'
            : '/transactions/transfer';

      const result = await request<{ message?: string; reference?: string }>(
        endpoint,
        token,
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      );

      const label =
        action === 'deposit'
          ? 'Deposit'
          : action === 'withdraw'
            ? 'Withdrawal'
            : 'Transfer';

      const message = result.message || `${label} completed successfully`;

      setSuccess(message);
      addNotification(`${label} successful`, `${money(amount)} · ${message}`);

      setAction(null);
      setConfirmTransfer(false);
      setAmount('');
      setDescription('');
      setToAccount('');

      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transaction failed');
    } finally {
      setBusy(false);
    }
  }

  async function submitAction(e: React.FormEvent) {
    e.preventDefault();

    if (!account || !action) return;

    if (action === 'transfer') {
      setConfirmTransfer(true);
      return;
    }

    await executeAction();
  }

  const navItems = [
    { label: 'Overview', icon: Home },
    { label: 'Transactions', icon: Activity },
    { label: 'Accounts', icon: CreditCard },
    { label: 'Profile', icon: UserRound },
  ];

  if (!token) return null;

  return (
    <div className="dashboard-shell">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <Brand />
          <button
            className="icon-button mobile-close"
            onClick={() => setMobileOpen(false)}
          >
            <X />
          </button>
        </div>

        <div className="sidebar-label">WORKSPACE</div>

        <nav>
          {navItems.map(item => (
            <button
              key={item.label}
              className={`side-link ${active === item.label ? 'selected' : ''}`}
              onClick={() => {
                setActive(item.label);
                setMobileOpen(false);
              }}
            >
              <item.icon size={18} />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="simulation-tag">
            <ShieldCheck size={16} />
            <span>
              <b>Demo environment</b>
              <small>No real funds or payments</small>
            </span>
          </div>
          <button className="side-link logout-link" onClick={logout}>
            <LogOut size={18} /> Log out
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <button
          className="mobile-scrim"
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
        />
      )}

      <main className="dashboard-main">
        <header className="dash-header">
          <button
            className="icon-button mobile-menu"
            onClick={() => setMobileOpen(true)}
          >
            <Menu />
          </button>

          <div>
            <span className="breadcrumb">Workspace / {active}</span>
            <h1>{active === 'Overview' ? 'Overview' : active}</h1>
          </div>

          <div className="header-user">
            <button
              className="icon-button"
              title="Refresh"
              onClick={() => void load()}
            >
              <RefreshCw size={17} />
            </button>

            <div className="notification-wrap">
              <button
                className="icon-button notification-trigger"
                title="Notifications"
                onClick={() => setNotificationsOpen(v => !v)}
              >
                <Bell size={17} />
                {notifications.length > 0 && <i>{notifications.length}</i>}
              </button>

              {notificationsOpen && (
                <div className="notification-popover">
                  <div className="notification-heading">
                    <b>Notifications</b>
                    <button
                      onClick={() => {
                        setNotifications([]);
                        localStorage.removeItem('sumvio_notifications');
                      }}
                    >
                      Clear all
                    </button>
                  </div>

                  {notifications.length === 0 ? (
                    <p className="notification-empty">
                      You are all caught up.
                    </p>
                  ) : (
                    notifications.map(n => (
                      <div className="notification-item" key={n.id}>
                        <b>{n.title}</b>
                        <span>{n.message}</span>
                        <small>{dateTime(n.createdAt)}</small>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="avatar">
              {(user?.fullName || 'S').slice(0, 1).toUpperCase()}
            </div>
            <div className="user-meta">
              <b>{user?.fullName || 'SUMVIO Customer'}</b>
              <small>Customer account</small>
            </div>
            <ChevronDown size={15} />
          </div>
        </header>

        <div className="dash-content">
          {error && <Notice>{error}</Notice>}
          {success && <Notice kind="success">{success}</Notice>}

          {loading ? (
            <div className="loading-state">
              <RefreshCw className="spin" /> Loading your accounts…
            </div>
          ) : (
            <>
              {active === 'Overview' && (
                <>
                  <div className="welcome-row">
                    <div>
                      <div className="eyebrow">YOUR FINANCIAL SPACE</div>
                      <h2>
                        Hello, {user?.fullName?.split(' ')[0] || 'there'} 👋
                      </h2>
                      <p>Here’s your SUMVIO account snapshot.</p>
                    </div>
                    <span className="date-chip">
                      {new Date().toLocaleDateString('en-IN', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>

                  <section className="metric-grid">
                    <div className="metric-card primary-metric">
                      <div className="metric-label">
                        TOTAL DEMO BALANCE
                        <button
                          className="icon-button tiny"
                          onClick={() => setShowBalance(v => !v)}
                        >
                          {showBalance ? <Eye size={15} /> : <EyeOff size={15} />}
                        </button>
                      </div>
                      <strong>
                        {showBalance ? money(total) : '••••••'}
                      </strong>
                      <small>
                        <Wallet size={14} /> Across {accounts.length} account
                        {accounts.length === 1 ? '' : 's'}
                      </small>
                    </div>

                    <div className="metric-card">
                      <div className="metric-label">ACTIVE ACCOUNTS</div>
                      <strong>
                        {accounts.filter(a => a.status === 'ACTIVE').length}
                      </strong>
                      <small><CreditCard size={14} /> Your linked accounts</small>
                    </div>

                    <div className="metric-card">
                      <div className="metric-label">RECENT ACTIVITY</div>
                      <strong>{transactions.length}</strong>
                      <small><Activity size={14} /> Latest account entries</small>
                    </div>
                  </section>

                  <section className="quick-actions">
                    <div className="section-heading">
                      <div>
                        <h3>Quick actions</h3>
                        <p>Manage your demo account</p>
                      </div>
                    </div>

                    <div className="action-grid">
                      <button onClick={() => setAction('deposit')}>
                        <span className="action-icon green"><ArrowDownLeft /></span>
                        <b>Deposit</b>
                        <small>Add demo funds</small>
                      </button>
                      <button onClick={() => setAction('withdraw')}>
                        <span className="action-icon orange"><ArrowUpRight /></span>
                        <b>Withdraw</b>
                        <small>Simulate withdrawal</small>
                      </button>
                      <button onClick={() => setAction('transfer')}>
                        <span className="action-icon blue"><Send /></span>
                        <b>Transfer</b>
                        <small>Move demo balance</small>
                      </button>
                    </div>
                  </section>

                  <section className="panel">
                    <div className="section-heading">
                      <div>
                        <h3>My accounts</h3>
                        <p>Your SUMVIO accounts</p>
                      </div>
                      <button
                        className="subtle-button"
                        onClick={() => setActive('Accounts')}
                      >
                        View all <ArrowUpRight size={15} />
                      </button>
                    </div>

                    {accounts.map(a => (
                      <div className="account-row" key={a.id}>
                        <div className="account-icon"><Landmark /></div>
                        <div className="account-info">
                          <b>{a.type} Account</b>
                          <small>•••• {a.accountNumber.slice(-4)} · {a.status}</small>
                        </div>
                        <strong>{money(a.balance)}</strong>
                      </div>
                    ))}
                  </section>
                </>
              )}

              {active === 'Accounts' && (
                <section className="panel">
                  <div className="section-heading">
                    <div>
                      <h3>Your accounts</h3>
                      <p>Account details and available demo balances</p>
                    </div>
                  </div>

                  {accounts.map(a => (
                    <div className="account-row" key={a.id}>
                      <div className="account-icon"><Landmark /></div>
                      <div className="account-info">
                        <b>{a.type} · {a.accountNumber}</b>
                        <small>
                          {a.status} · {a.currency} · Opened{' '}
                          {new Date(a.createdAt).toLocaleDateString('en-IN')}
                        </small>
                      </div>
                      <strong>{money(a.balance)}</strong>
                    </div>
                  ))}
                </section>
              )}

              {active === 'Profile' && (
                <section className="panel profile-panel">
                  <div className="section-heading">
                    <div>
                      <h3>Personal profile</h3>
                      <p>Your SUMVIO demo account information</p>
                    </div>
                    <span className="profile-status">
                      {user?.role || 'CUSTOMER'}
                    </span>
                  </div>

                  <div className="profile-hero">
                    <div className="profile-avatar">
                      {(user?.fullName || 'S').slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <h2>{user?.fullName || 'SUMVIO Customer'}</h2>
                      <p>{user?.email || 'Email not available'}</p>
                    </div>
                  </div>

                  <div className="profile-grid">
                    <div>
                      <small>FULL NAME</small>
                      <b>{user?.fullName || '—'}</b>
                    </div>
                    <div>
                      <small>EMAIL ADDRESS</small>
                      <b>{user?.email || '—'}</b>
                    </div>
                    <div>
                      <small>PHONE NUMBER</small>
                      <b>{user?.phone || 'Not provided'}</b>
                    </div>
                    <div>
                      <small>ACCOUNT TYPE</small>
                      <b>Customer · Demo</b>
                    </div>
                  </div>

                  <div className="profile-note">
                    <ShieldCheck size={17} />
                    This profile is for an educational simulation. Personal
                    details are shown from your registered demo profile.
                  </div>

                  <button
                    className="btn btn-primary profile-logout"
                    onClick={logout}
                  >
                    <LogOut size={16} /> Log out securely
                  </button>
                </section>
              )}

              {(active === 'Transactions' || active === 'Overview') && (
                <section className="panel transactions-panel">
                  <div className="section-heading">
                    <div>
                      <h3>Recent transactions</h3>
                      <p>Your latest account activity</p>
                    </div>
                    <button
                      className="subtle-button"
                      onClick={() => void load()}
                    >
                      <RefreshCw size={14} /> Refresh
                    </button>
                  </div>

                  <div className="transaction-tools">
                    <input
                      aria-label="Search transactions"
                      placeholder="Search reference, type or description…"
                      value={searchText}
                      onChange={e => setSearchText(e.target.value)}
                    />
                    <select
                      aria-label="Filter transaction type"
                      value={typeFilter}
                      onChange={e => setTypeFilter(e.target.value)}
                    >
                      <option value="ALL">All types</option>
                      <option value="DEPOSIT">Deposit</option>
                      <option value="WITHDRAWAL">Withdrawal</option>
                      <option value="TRANSFER_IN">Transfer received</option>
                      <option value="TRANSFER_OUT">Transfer sent</option>
                    </select>
                    <select
                      aria-label="Filter transaction date"
                      value={dateFilter}
                      onChange={e => setDateFilter(e.target.value)}
                    >
                      <option value="ALL">Any time</option>
                      <option value="7D">Last 7 days</option>
                      <option value="30D">Last 30 days</option>
                    </select>
                  </div>

                  {transactions.length === 0 ? (
                    <div className="empty-state">
                      No transactions yet. Your activity will appear here.
                    </div>
                  ) : filteredTransactions.length === 0 ? (
                    <div className="empty-state">
                      No transactions match these filters. Try changing your search.
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>TRANSACTION</th>
                            <th>REFERENCE</th>
                            <th>DATE</th>
                            <th>AMOUNT</th>
                            <th>BALANCE AFTER</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredTransactions.map(t => (
                            <tr
                              key={t.id}
                              className="clickable-row"
                              onClick={() => setSelectedTransaction(t)}
                              title="View transaction details"
                            >
                              <td>
                                <span className={`type-icon ${t.type.toLowerCase()}`}>
                                  {t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN'
                                    ? <ArrowDownLeft size={16} />
                                    : <ArrowUpRight size={16} />}
                                </span>
                                <span className="transaction-name">
                                  <b>{t.type.replace('_', ' ')}</b>
                                  <small>{t.description || 'Account activity'}</small>
                                </span>
                              </td>
                              <td className="reference">{t.reference}</td>
                              <td>{dateTime(t.createdAt)}</td>
                              <td className={
                                t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN'
                                  ? 'positive'
                                  : 'negative'
                              }>
                                {t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN'
                                  ? '+'
                                  : '−'}
                                {money(t.amount)}
                              </td>
                              <td>{money(t.balanceAfter)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </main>

      {selectedTransaction && (
        <div
          className="modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setSelectedTransaction(null);
          }}
        >
          <section className="modal detail-modal">
            <button
              className="modal-close icon-button"
              onClick={() => setSelectedTransaction(null)}
            >
              <X />
            </button>
            <div className="auth-icon"><Activity /></div>
            <h2>Transaction details</h2>
            <p>
              {selectedTransaction.type.replace('_', ' ')} ·{' '}
              {dateTime(selectedTransaction.createdAt)}
            </p>

            <div className="detail-list">
              <div><span>Amount</span><b>{money(selectedTransaction.amount)}</b></div>
              <div><span>Reference</span><b className="detail-reference">{selectedTransaction.reference}</b></div>
              <div><span>Balance before</span><b>{money(selectedTransaction.balanceBefore)}</b></div>
              <div><span>Balance after</span><b>{money(selectedTransaction.balanceAfter)}</b></div>
              <div><span>Description</span><b>{selectedTransaction.description || 'No description provided'}</b></div>
              <div><span>Status</span><b className="positive">Recorded in demo ledger</b></div>
            </div>

            <div className="receipt-actions">
              <button className="btn btn-secondary" onClick={() => window.print()}>
                Print / Save receipt
              </button>
              <button
                className="btn btn-primary"
                onClick={() => setSelectedTransaction(null)}
              >
                Close details
              </button>
            </div>
          </section>
        </div>
      )}

      {action && (
        <div
          className="modal-backdrop"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setAction(null);
          }}
        >
          <section className="modal">
            <button className="modal-close icon-button" onClick={() => setAction(null)}>
              <X />
            </button>
            <div className="auth-icon">
              {action === 'deposit'
                ? <ArrowDownLeft />
                : action === 'withdraw'
                  ? <ArrowUpRight />
                  : <Send />}
            </div>

            <h2>
              {action === 'deposit'
                ? 'Add demo funds'
                : action === 'withdraw'
                  ? 'Withdraw demo funds'
                  : 'Transfer between accounts'}
            </h2>
            <p>Selected account · {account?.accountNumber}</p>

            <div className="modal-balance">
              Available demo balance <b>{money(account?.balance || 0)}</b>
            </div>

            <form onSubmit={submitAction}>
              {action === 'transfer' && (
                <Field
                  label="Receiver account number"
                  placeholder="Enter SUMVIO account number"
                  value={toAccount}
                  onChange={e => setToAccount(e.target.value)}
                  required
                />
              )}

              <Field
                label="Amount (INR)"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="0.00"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                required
              />

              <Field
                label="Description (optional)"
                placeholder="Add a note"
                value={description}
                onChange={e => setDescription(e.target.value)}
              />

              <button className="btn btn-primary btn-full" disabled={busy}>
                {busy ? 'Processing…' : `Confirm ${action}`}
                <ArrowUpRight size={16} />
              </button>
            </form>

            <div className="auth-disclaimer">
              <ShieldCheck size={14} />
              Simulation only. No real funds move.
            </div>
          </section>
        </div>
      )}

      {confirmTransfer && action === 'transfer' && (
        <div className="modal-backdrop">
          <section className="modal confirm-modal">
            <div className="auth-icon"><ShieldCheck /></div>
            <h2>Review transfer</h2>
            <p>Please verify these demo transfer details before confirming.</p>

            <div className="detail-list">
              <div><span>From account</span><b>{account?.accountNumber}</b></div>
              <div><span>To account</span><b>{toAccount}</b></div>
              <div><span>Amount</span><b>{money(amount)}</b></div>
              <div><span>Description</span><b>{description || '—'}</b></div>
            </div>

            <div className="receipt-actions">
              <button
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => setConfirmTransfer(false)}
              >
                Go back
              </button>
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void executeAction()}
              >
                {busy ? 'Processing…' : 'Confirm transfer'}
              </button>
            </div>

            <div className="auth-disclaimer">
              <ShieldCheck size={14} />
              Educational simulation only. No real funds move.
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function ProtectedDashboard() {
  return localStorage.getItem('sumvio_token')
    ? <Dashboard />
    : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/dashboard" element={<ProtectedDashboard />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
