import { DepositHub } from './DepositHub';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  CreditCard,
  Eye,
  EyeOff,
  Home,
  Landmark,
  LogOut,
  Menu,
  Phone,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import {
  User,
  Account,
  Transaction,
  UpiReceipt,
  request,
  endSession,
  money,
  sumBalances,
  dateTime,
  Brand,
  Field,
  Notice,
  SumvioChatbot,
  SupportForm,
} from './shared';
import { Products } from './Products';
import { download, totalAmount } from './statement';
export default function Dashboard() {
  const navigate = useNavigate();
  const token = sessionStorage.getItem('sumvio_token') || '';
  const savedUser = sessionStorage.getItem('sumvio_user');
  const user: User | null = savedUser ? JSON.parse(savedUser) : null;

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<string>(() => history.state?.usr?.openingMessage || '');
  useEffect(() => {
    if (history.state?.usr?.openingMessage) history.replaceState({ ...history.state, usr: null }, '');
  }, []);
  const [additionalType] = useState<string | undefined>(() => history.state?.usr?.additionalType);
  const [active, setActive] = useState(additionalType ? 'Accounts' : 'Overview');
  const [mobileOpen, setMobileOpen] = useState(false);

  // Actions: deposit | withdraw | transfer | upi
  const [action, setAction] = useState<'deposit' | 'withdraw' | 'transfer' | 'upi' | null>(null);
  const [category, setCategory] = useState('OTHER');
  const [categoryFilter, filterCategory] = useState('');
  useEffect(() => {
    setCategory('OTHER');
    filterCategory('');
  }, [selected]);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [page, setPage] = useState(0);
  const [rail, setRail] = useState('INTERNAL');
  const key = useRef(crypto.randomUUID());
  const [toAccount, setToAccount] = useState('');
  const [upiId, setUpiId] = useState('');
  useEffect(() => {
    key.current = crypto.randomUUID();
  }, [action, amount, selected, rail, upiId, toAccount]);
  const [receiverName, setReceiverName] = useState('');
  const [upiReceipt, setUpiReceipt] = useState<UpiReceipt | null>(null);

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
  >([]);

  const logout = useCallback(async () => {
    try {
      await endSession();
    } catch {
      setError('Server logout unavailable. Please retry.');
      return;
    }
    navigate('/login');
  }, [navigate]);

  const revision = useRef(0);
  const load = useCallback(async () => {
    const currentRevision = ++revision.current;
    setLoading(true);
    setError('');
    try {
      const data = await request<{ accounts: Account[] }>('/accounts', token);
      if (currentRevision !== revision.current) return;
      void request<typeof notifications>('/banking/notifications', token)
        .then((messages) => {
          if (currentRevision === revision.current) setNotifications(messages);
        })
        .catch(() => setError('Notifications unavailable'));
      setAccounts(data.accounts || []);
      const current = data.accounts?.find((a) => a.id === selected) || data.accounts?.[0];
      if (current) {
        if (selected !== current.id) {
          setSelected(current.id);
          return;
        }
        const entries: Transaction[] = [];
        for (let page = 0; ; page++) {
          const history = await request<{ transactions: Transaction[] }>(
            '/transactions/history?accountId=' + current.id + '&page=' + page,
            token,
          );
          entries.push(...history.transactions);
          if (history.transactions.length < 100) break;
        }
        if (currentRevision === revision.current) setTransactions(entries);
      } else {
        setTransactions([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard');
    } finally {
      if (currentRevision === revision.current) setLoading(false);
    }
  }, [token, selected]);

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    void load();
  }, [token, navigate, selected]);

  const account = accounts.find((a) => a.id === selected) || accounts[0];
  const business = ['BUSINESS', 'CURRENT'].includes(account?.type);
  const categoryValue = business
    ? category
    : action === 'deposit' && account?.type === 'NRE'
      ? 'OVERSEAS'
      : action === 'deposit' && account?.type === 'SALARY' && category === 'SALARY'
        ? 'SALARY'
        : undefined;
  const total = useMemo(() => sumBalances(accounts), [accounts]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      const q = searchText.trim().toLowerCase();
      const matchesText =
        !q || [t.reference, t.description || '', t.type].some((v) => v.toLowerCase().includes(q));
      const matchesType = typeFilter === 'ALL' || t.type === typeFilter;
      const age = Date.now() - new Date(t.createdAt).getTime();
      const matchesDate =
        dateFilter === 'ALL' ||
        (dateFilter === '7D' && age <= 7 * 86400000) ||
        (dateFilter === '30D' && age <= 30 * 86400000);
      return matchesText && matchesType && matchesDate && (!categoryFilter || t.category === categoryFilter);
    });
  }, [transactions, searchText, typeFilter, dateFilter, categoryFilter]);

  useEffect(() => setPage(0), [selected, searchText, typeFilter, dateFilter, categoryFilter]);
  async function clearNotifications() {
    try {
      await request('/banking/notifications', token, { method: 'DELETE' });
      setNotifications([]);
    } catch (e) {
      setError(String(e));
    }
  }
  async function executeAction() {
    if (!account || !action) return;
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      if (action === 'upi') {
        const cleanUpi = upiId.trim();
        const cleanReceiver = receiverName.trim() || cleanUpi.split('@')[0];
        const { reference: upiRef } = await request<{ reference: string }>('/transactions/transfer', token, {
          method: 'POST',
          body: JSON.stringify({
            fromAccountId: account.id,
            category: categoryValue,
            toAccountNumber: cleanUpi.split('@')[0],
            rail: 'UPI',
            requestId: key.current,
            amount,
            description,
          }),
        });
        const receiptData: UpiReceipt = {
          upiRef,
          upiId: cleanUpi,
          receiverName: cleanReceiver,
          amount,
          note: description || 'UPI Instant Transfer (Simulated)',
          paidAt: new Date().toISOString(),
        };

        setUpiReceipt(receiptData);
        setSuccess(`UPI payment of ${money(amount)} sent to ${cleanUpi}`);
        setAction(null);
        setAmount('');
        setDescription('');
        setUpiId('');
        setReceiverName('');
        await load();
        return;
      }

      const body =
        action === 'transfer'
          ? {
              rail,
              requestId: key.current,
              fromAccountId: account.id,
              category: categoryValue,
              toAccountNumber: toAccount.trim(),
              amount,
              description,
            }
          : { accountId: account.id, amount, description, category: categoryValue, requestId: key.current };
      const endpoint =
        action === 'deposit'
          ? '/transactions/deposit'
          : action === 'withdraw'
            ? '/transactions/withdraw'
            : '/transactions/transfer';
      const result = await request<{ message?: string; reference?: string }>(endpoint, token, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      const label = action === 'deposit' ? 'Deposit' : action === 'withdraw' ? 'Withdrawal' : 'Transfer';
      const message = result.message || `${label} completed successfully`;
      setSuccess(message);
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
    if (action === 'upi' && !/^SV[A-Z0-9]+@sumvio$/i.test(upiId)) {
      setError('Please enter a valid UPI ID (example: SVaccountnumber@sumvio)');
      return;
    }
    if (action === 'transfer') {
      setConfirmTransfer(true);
      return;
    }
    await executeAction();
  }

  const navItems = [
    { label: 'Overview', icon: Home },
    { label: 'Transactions', icon: Activity },
    { label: 'Deposits', icon: Landmark },
    { label: 'Accounts', icon: CreditCard },
    { label: 'Profile', icon: UserRound },
    { label: 'Customer Care', icon: CircleHelp },
  ];

  if (!token) return null;

  return (
    <div className="dashboard-shell">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <Brand />
          <button className="icon-button mobile-close" onClick={() => setMobileOpen(false)}>
            <X />
          </button>
        </div>
        <div className="sidebar-label">WORKSPACE</div>
        <nav>
          {navItems.map((item) => (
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
            <Phone size={16} />
            <span>
              <b>Customer Care</b>
              <small>Support tickets</small>
            </span>
          </div>
          <button className="side-link logout-link" onClick={logout}>
            <LogOut size={18} />
            Log out
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Close menu" />
      )}

      <main className="dashboard-main">
        <header className="dash-header">
          <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)}>
            <Menu />
          </button>
          <div>
            <span className="breadcrumb">Workspace / {active}</span>
            <h1>{active === 'Overview' ? 'Overview' : active}</h1>
          </div>
          <div className="header-user">
            <button className="icon-button" title="Refresh" onClick={() => void load()}>
              <RefreshCw size={17} />
            </button>
            <div className="notification-wrap">
              <button
                className="icon-button notification-trigger"
                title="Notifications"
                onClick={() => setNotificationsOpen((v) => !v)}
              >
                <Bell size={17} />
                {notifications.length > 0 && <i>{notifications.length}</i>}
              </button>
              {notificationsOpen && (
                <div className="notification-popover">
                  <div className="notification-heading">
                    <b>Notifications</b>
                    <button onClick={clearNotifications}>Clear all</button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="notification-empty">You are all caught up.</p>
                  ) : (
                    notifications.map((n) => (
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
            <div className="avatar">{(user?.fullName || 'S').slice(0, 1).toUpperCase()}</div>
            <div className="user-meta">
              <b>{user?.fullName || 'SUMVIO Customer'}</b>
              <small>Customer account</small>
            </div>
            <ChevronDown size={15} />
          </div>
        </header>

        <div className="dash-content">
          <div className="lab">
            <label>
              Working account{' '}
              <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                {accounts.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.type} / {v.accountNumber} / {v.status}
                  </option>
                ))}
              </select>
            </label>
            <button onClick={() => setActive('Accounts')}>Open or manage</button>
            <button
              onClick={() => {
                document.body.classList.toggle('light');
                sessionStorage.setItem('light', String(document.body.classList.contains('light')));
              }}
            >
              Switch theme
            </button>
          </div>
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
                      <h2>Hello, {user?.fullName?.split(' ')[0] || 'there'} 👋</h2>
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
                        TOTAL DEMO BALANCE{' '}
                        <button className="icon-button tiny" onClick={() => setShowBalance((v) => !v)}>
                          {showBalance ? <Eye size={15} /> : <EyeOff size={15} />}
                        </button>
                      </div>
                      <strong>{showBalance ? money(total) : '••••••'}</strong>
                      <small>
                        <Wallet size={14} /> Across {accounts.length} account
                        {accounts.length === 1 ? '' : 's'}
                      </small>
                    </div>
                    <div className="metric-card">
                      <div className="metric-label">ACTIVE ACCOUNTS</div>
                      <strong>{accounts.filter((a) => a.status === 'ACTIVE').length}</strong>
                      <small>
                        <CreditCard size={14} /> Your linked accounts
                      </small>
                    </div>
                    <div className="metric-card">
                      <div className="metric-label">RECENT ACTIVITY</div>
                      <strong>{transactions.length}</strong>
                      <small>
                        <Activity size={14} /> Latest account entries
                      </small>
                    </div>
                  </section>

                  {transactions.length > 0 && showBalance && (
                    <section className="panel">
                      <h3>Closing balance · latest 12 entries</h3>
                      <div className="chart-bars">
                        {transactions
                          .slice(0, 12)
                          .reverse()
                          .map((t) => (
                            <i
                              key={t.id}
                              title={dateTime(t.createdAt) + ' ' + money(t.balanceAfter)}
                              style={{
                                height:
                                  (100 * Number(t.balanceAfter)) /
                                    Math.max(
                                      1,
                                      ...transactions.slice(0, 12).map((x) => Number(x.balanceAfter)),
                                    ) +
                                  '%',
                              }}
                            />
                          ))}
                      </div>
                    </section>
                  )}
                  {account?.status === 'PENDING' && (
                    <div className="notice success">
                      Invitation sent. This account becomes active once the invited customer accepts in
                      Accounts.
                    </div>
                  )}
                  <section className="quick-actions">
                    <div className="section-heading">
                      <div>
                        <h3>Quick actions</h3>
                        <p>
                          {
                            {
                              SAVINGS: 'Daily closing-balance interest',
                              CURRENT: 'Tag trading activity and export statements',
                              SALARY: 'Record pay separately from other credits',
                              ZERO_BALANCE: 'No minimum balance',
                              STUDENT: 'Student term bonus and reduced late fee',
                              JOINT: 'Each consenting owner can operate this account',
                              MINOR: 'Guardian operated · minor has view-only access',
                              SENIOR_CITIZEN: 'Senior term rate bonus',
                              BUSINESS: 'Categorize receipts and expenses for business statements',
                              NRE: 'Overseas simulator credits · FD from 12 months',
                              NRO: 'Domestic income credits · no transfers into NRE',
                            }[account?.type as string]
                          }{' '}
                          · {money(account?.minimum || '0')} minimum
                        </p>
                        <button className="subtle-button" onClick={() => setActive('Deposits')}>
                          Explore term deposits →
                        </button>
                      </div>
                    </div>
                    <fieldset
                      disabled={
                        account?.status !== 'ACTIVE' ||
                        (account?.type === 'MINOR' && account.userId !== user?.id)
                      }
                      className="action-grid"
                      style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}
                    >
                      <button onClick={() => setAction('upi')}>
                        <span className="action-icon blue">
                          <QrCode />
                        </span>
                        <b>UPI Pay</b>
                        <small>SUMVIO IDs only</small>
                      </button>
                      <button onClick={() => setAction('deposit')}>
                        <span className="action-icon green">
                          <ArrowDownLeft />
                        </span>
                        <b>Deposit</b>
                        <small>
                          {account?.type === 'NRE'
                            ? 'Overseas credit'
                            : account?.type === 'SALARY'
                              ? 'Record pay or deposit'
                              : account?.type === 'NRO'
                                ? 'Domestic credit'
                                : 'Add demo funds'}
                        </small>
                      </button>
                      <button onClick={() => setAction('transfer')}>
                        <span className="action-icon blue">
                          <Send />
                        </span>
                        <b>Bank Transfer</b>
                        <small>Account-to-account</small>
                      </button>
                      <button onClick={() => setAction('withdraw')}>
                        <span className="action-icon orange">
                          <ArrowUpRight />
                        </span>
                        <b>Withdraw</b>
                        <small>Simulate withdrawal</small>
                      </button>
                    </fieldset>
                  </section>

                  <section className="panel">
                    <div className="section-heading">
                      <div>
                        <h3>My accounts</h3>
                        <p>Your SUMVIO accounts</p>
                      </div>
                      <button className="subtle-button" onClick={() => setActive('Accounts')}>
                        View all <ArrowUpRight size={15} />
                      </button>
                    </div>
                    {accounts.map((a) => (
                      <div className="account-row" key={a.id}>
                        <div className="account-icon">
                          <Landmark />
                        </div>
                        <div className="account-info">
                          <b>{a.type} Account</b>
                          <small>
                            •••• {a.accountNumber.slice(-4)} · {a.status}
                          </small>
                        </div>
                        <strong>{money(a.balance)}</strong>
                      </div>
                    ))}
                  </section>
                </>
              )}

              {active === 'Deposits' &&
                (account ? (
                  <DepositHub key={account.id} account={account} token={token} reload={load} />
                ) : (
                  <p>Open an account to fund a deposit.</p>
                ))}
              {active === 'Accounts' && user && (
                <Products
                  initialType={additionalType}
                  account={account}
                  total={String(total)}
                  user={user}
                  token={token}
                  reload={load}
                  choose={setSelected}
                  send={(v) => {
                    setToAccount(v);
                    setAction('transfer');
                  }}
                />
              )}
              {active === 'Profile' && (
                <section className="panel profile-panel">
                  <div className="section-heading">
                    <div>
                      <h3>Personal profile</h3>
                      <p>Your SUMVIO demo account information</p>
                    </div>
                    <span className="profile-status">{user?.role || 'CUSTOMER'}</span>
                  </div>
                  <div className="profile-hero">
                    <div className="profile-avatar">{(user?.fullName || 'S').slice(0, 1).toUpperCase()}</div>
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
                      <small>UPI HANDLE (DEMO)</small>
                      <b>{user?.email?.split('@')[0] || 'sumvio'}@sumvio</b>
                    </div>
                  </div>
                  <div className="profile-note">
                    <ShieldCheck size={17} /> This profile is for an educational simulation. Personal details
                    are shown from your registered demo profile.
                  </div>
                  <button className="btn btn-primary profile-logout" onClick={logout}>
                    <LogOut size={16} /> Log out securely
                  </button>
                </section>
              )}

              {active === 'Customer Care' && (
                <section className="panel profile-panel">
                  <div className="section-heading">
                    <div>
                      <h3>Customer Care &amp; Support</h3>
                      <p>Describe your issue using synthetic information only</p>
                    </div>
                    <Link to="/support" target="_blank" className="subtle-button">
                      Open in new tab <ArrowUpRight size={15} />
                    </Link>
                  </div>
                  <SupportForm defaultUser={user} />
                </section>
              )}

              {(active === 'Transactions' || active === 'Overview') && (
                <section className="panel transactions-panel">
                  <div className="section-heading">
                    <div>
                      <h3>{business ? 'Business statement' : 'Recent transactions'}</h3>
                      {business && (
                        <p>
                          Filtered receipts{' '}
                          {money(
                            totalAmount(
                              filteredTransactions.filter((t) => ['TRANSFER_IN', 'DEPOSIT'].includes(t.type)),
                            ),
                          )}{' '}
                          · Payments{' '}
                          {money(
                            totalAmount(
                              filteredTransactions.filter((t) =>
                                ['TRANSFER_OUT', 'WITHDRAWAL'].includes(t.type),
                              ),
                            ),
                          )}
                        </p>
                      )}
                      {account?.type === 'SALARY' && (
                        <p>
                          Salary credits to date{' '}
                          {money(totalAmount(transactions.filter((t) => t.category === 'SALARY')))}
                        </p>
                      )}
                      {account?.type === 'SALARY' && (
                        <button
                          className="subtle-button"
                          onClick={() => filterCategory(categoryFilter ? '' : 'SALARY')}
                        >
                          {categoryFilter ? 'Show all' : 'Salary credits'} ·{' '}
                          {transactions.filter((t) => t.category === 'SALARY').length}
                        </button>
                      )}
                      {business && (
                        <label className="lab">
                          Filter category
                          <select value={categoryFilter} onChange={(e) => filterCategory(e.target.value)}>
                            <option value="">All categories</option>
                            {Array.from(new Set(transactions.map((t) => t.category)))
                              .filter(Boolean)
                              .map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                          </select>
                        </label>
                      )}
                      <p>Your latest account &amp; UPI activity</p>
                    </div>
                    <button className="subtle-button" onClick={() => void load()}>
                      <RefreshCw size={14} /> Refresh
                    </button>
                  </div>
                  <div className="lab">
                    <button
                      disabled={!account}
                      onClick={() => download(account.accountNumber, filteredTransactions, 'csv')}
                    >
                      CSV statement
                    </button>
                    <button
                      disabled={!account}
                      onClick={() => download(account.accountNumber, filteredTransactions, 'pdf')}
                    >
                      PDF statement
                    </button>
                    <button disabled={!page} onClick={() => setPage(page - 1)}>
                      Previous
                    </button>{' '}
                    {page + 1}{' '}
                    <button
                      disabled={filteredTransactions.length <= (page + 1) * 10}
                      onClick={() => setPage(page + 1)}
                    >
                      Next
                    </button>
                  </div>
                  <div className="transaction-tools">
                    <input
                      aria-label="Search transactions"
                      placeholder="Search UPI ID, reference, type or description…"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                    />
                    <select
                      aria-label="Filter transaction type"
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value)}
                    >
                      <option value="ALL">All types</option>
                      <option value="DEPOSIT">Deposit</option>
                      <option value="WITHDRAWAL">Withdrawal / UPI</option>
                      <option value="TRANSFER_IN">Transfer received</option>
                      <option value="TRANSFER_OUT">Transfer sent</option>
                    </select>
                    <select
                      aria-label="Filter transaction date"
                      value={dateFilter}
                      onChange={(e) => setDateFilter(e.target.value)}
                    >
                      <option value="ALL">Any time</option>
                      <option value="7D">Last 7 days</option>
                      <option value="30D">Last 30 days</option>
                    </select>
                  </div>
                  {transactions.length === 0 ? (
                    <div className="empty-state">No transactions yet. Try a Deposit or UPI Pay!</div>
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
                          {filteredTransactions.slice(page * 10, page * 10 + 10).map((t) => {
                            const isUpi = (t.description || '').startsWith('UPI to ');
                            return (
                              <tr
                                key={t.id}
                                className="clickable-row"
                                onClick={() => setSelectedTransaction(t)}
                                title="View transaction details"
                              >
                                <td>
                                  <span className={`type-icon ${t.type.toLowerCase()}`}>
                                    {t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN' ? (
                                      <ArrowDownLeft size={16} />
                                    ) : isUpi ? (
                                      <Smartphone size={16} />
                                    ) : (
                                      <ArrowUpRight size={16} />
                                    )}
                                  </span>
                                  <span className="transaction-name">
                                    <b>{isUpi ? 'UPI PAYMENT' : t.type.replace('_', ' ')}</b>
                                    <small>
                                      {t.category && t.category + ' · '}
                                      {t.description || 'Account activity'}
                                    </small>
                                  </span>
                                </td>
                                <td className="reference">{t.reference}</td>
                                <td>{dateTime(t.createdAt)}</td>
                                <td
                                  className={
                                    t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN' ? 'positive' : 'negative'
                                  }
                                >
                                  {t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN' ? '+' : '−'}
                                  {money(t.amount)}
                                </td>
                                <td>{money(t.balanceAfter)}</td>
                              </tr>
                            );
                          })}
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

      {/* UPI Receipt Modal */}
      {upiReceipt && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setUpiReceipt(null);
          }}
        >
          <section className="modal detail-modal">
            <button className="modal-close icon-button" onClick={() => setUpiReceipt(null)}>
              <X />
            </button>
            <div className="auth-icon" style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#34d399' }}>
              <CheckCircle2 />
            </div>
            <h2>UPI Payment Successful</h2>
            <p>{dateTime(upiReceipt.paidAt)}</p>
            <div style={{ textAlign: 'center', margin: '12px 0 18px' }}>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: '#34d399' }}>
                {money(upiReceipt.amount)}
              </div>
              <small style={{ color: '#94a3b8' }}>Paid to {upiReceipt.receiverName}</small>
            </div>
            <div className="detail-list">
              <div>
                <span>UPI ID</span>
                <b>{upiReceipt.upiId}</b>
              </div>
              <div>
                <span>UPI Ref No.</span>
                <b className="detail-reference">{upiReceipt.upiRef}</b>
              </div>
              <div>
                <span>From Account</span>
                <b>{account?.accountNumber}</b>
              </div>
              <div>
                <span>Remark</span>
                <b>{upiReceipt.note}</b>
              </div>
              <div>
                <span>Mode</span>
                <b className="positive">Simulated UPI · Instant</b>
              </div>
            </div>
            <div className="receipt-actions">
              <button className="btn btn-secondary" onClick={() => window.print()}>
                Save / Print Slip
              </button>
              <button className="btn btn-primary" onClick={() => setUpiReceipt(null)}>
                Done
              </button>
            </div>
          </section>
        </div>
      )}

      {selectedTransaction && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedTransaction(null);
          }}
        >
          <section className="modal detail-modal">
            <button className="modal-close icon-button" onClick={() => setSelectedTransaction(null)}>
              <X />
            </button>
            <div className="auth-icon">
              <Activity />
            </div>
            <h2>Transaction details</h2>
            <p>
              {selectedTransaction.type.replace('_', ' ')} · {dateTime(selectedTransaction.createdAt)}
            </p>
            <div className="detail-list">
              <div>
                <span>Amount</span>
                <b>{money(selectedTransaction.amount)}</b>
              </div>
              <div>
                <span>Reference</span>
                <b className="detail-reference">{selectedTransaction.reference}</b>
              </div>
              <div>
                <span>Balance before</span>
                <b>{money(selectedTransaction.balanceBefore)}</b>
              </div>
              <div>
                <span>Balance after</span>
                <b>{money(selectedTransaction.balanceAfter)}</b>
              </div>
              <div>
                <span>Description</span>
                <b>{selectedTransaction.description || 'No description provided'}</b>
              </div>
              <div>
                <span>Status</span>
                <b className="positive">Recorded in demo ledger</b>
              </div>
            </div>
            <div className="receipt-actions">
              <button
                className="btn btn-secondary"
                onClick={() => download(account.accountNumber, [selectedTransaction], 'pdf', true)}
              >
                Download receipt
              </button>
              <button className="btn btn-primary" onClick={() => setSelectedTransaction(null)}>
                Close details
              </button>
            </div>
          </section>
        </div>
      )}

      {action && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setAction(null);
          }}
        >
          <section className="modal">
            <button className="modal-close icon-button" onClick={() => setAction(null)}>
              <X />
            </button>
            <div className="auth-icon">
              {action === 'upi' ? (
                <QrCode />
              ) : action === 'deposit' ? (
                <ArrowDownLeft />
              ) : action === 'withdraw' ? (
                <ArrowUpRight />
              ) : (
                <Send />
              )}
            </div>
            <h2>
              {action === 'upi'
                ? 'Pay via UPI (Simulated)'
                : action === 'deposit'
                  ? 'Add demo funds'
                  : action === 'withdraw'
                    ? 'Withdraw demo funds'
                    : 'Transfer between accounts'}
            </h2>
            <p>Selected account · {account?.accountNumber}</p>
            {error && <Notice>{error}</Notice>}
            <div className="modal-balance">
              Available demo balance <b>{money(account?.balance || 0)}</b>
            </div>
            <form onSubmit={submitAction}>
              {business && (
                <label className="lab">
                  Business category
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {['OTHER', 'SALES', 'SUPPLIES', 'PAYROLL', 'SERVICES'].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              )}
              {action === 'deposit' && account?.type === 'SALARY' && (
                <label className="lab">
                  Credit type
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="OTHER">Cash deposit</option>
                    <option value="SALARY">Salary credit</option>
                  </select>
                </label>
              )}
              {action === 'deposit' && account?.type === 'NRE' && <p>Simulated overseas remittance in INR</p>}
              {action === 'upi' && (
                <>
                  <Field
                    label="Recipient UPI ID"
                    placeholder="e.g. SVaccountnumber@sumvio"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    required
                  />
                  <Field
                    label="Recipient Name"
                    placeholder="Enter person or shop name"
                    value={receiverName}
                    onChange={(e) => setReceiverName(e.target.value)}
                    required
                  />
                </>
              )}
              {action === 'transfer' && (
                <label className="lab">
                  Simulated transfer
                  <select value={rail} onChange={(e) => setRail(e.target.value)}>
                    {['INTERNAL', 'NEFT', 'IMPS', 'RTGS'].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              )}
              {action === 'transfer' && (
                <Field
                  label="Receiver account number"
                  placeholder="Enter SUMVIO account number"
                  value={toAccount}
                  onChange={(e) => setToAccount(e.target.value)}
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
                onChange={(e) => setAmount(e.target.value)}
                required
              />
              <Field
                label={action === 'upi' ? 'Payment note (optional)' : 'Description (optional)'}
                placeholder={action === 'upi' ? 'e.g. Chai, Rent, Split bill' : 'Add a note'}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <button className="btn btn-primary btn-full" disabled={busy}>
                {busy
                  ? 'Processing…'
                  : action === 'upi'
                    ? `Pay ${amount ? money(amount) : 'via UPI'}`
                    : `Confirm ${action}`}{' '}
                <ArrowUpRight size={16} />
              </button>
            </form>
            <div className="auth-disclaimer">
              <ShieldCheck size={14} /> Simulation only. Balance updates in your demo ledger; no real bank
              money moves.
            </div>
          </section>
        </div>
      )}

      {confirmTransfer && action === 'transfer' && (
        <div className="modal-backdrop">
          <section className="modal confirm-modal">
            <div className="auth-icon">
              <ShieldCheck />
            </div>
            <h2>Review transfer</h2>
            {error && <Notice>{error}</Notice>}
            <p>Check the {rail} simulator transfer before confirming.</p>
            <div className="detail-list">
              <div>
                <span>From account</span>
                <b>{account?.accountNumber}</b>
              </div>
              <div>
                <span>To account</span>
                <b>{toAccount}</b>
              </div>
              <div>
                <span>Amount</span>
                <b>{money(amount)}</b>
              </div>
              <div>
                <span>Description</span>
                <b>{description || '—'}</b>
              </div>
            </div>
            <div className="receipt-actions">
              <button className="btn btn-secondary" disabled={busy} onClick={() => setConfirmTransfer(false)}>
                Go back
              </button>
              <button className="btn btn-primary" disabled={busy} onClick={() => void executeAction()}>
                {busy ? 'Processing…' : 'Confirm transfer'}
              </button>
            </div>
            <div className="auth-disclaimer">
              <ShieldCheck size={14} /> Educational simulation only. No real funds move.
            </div>
          </section>
        </div>
      )}

      <SumvioChatbot
        liveAccounts={accounts}
        liveTransactions={transactions}
        onTriggerAction={(act) => setAction(act)}
      />
    </div>
  );
}
