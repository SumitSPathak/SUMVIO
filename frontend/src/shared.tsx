import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Bot, Send, Sparkles, X } from 'lucide-react';
const RAW_API = import.meta.env.VITE_API_URL || '/api';
const API = RAW_API.replace(/\/+$/, '');

export type User = { id: string; fullName: string; email: string; phone?: string | null; role: string };
export type Account = {
  userId: string;
  user: { fullName: string };
  partner?: { fullName: string };
  branch: string;
  minimum: string;
  rate: string;
  deposits: {
    kind: string;
    id: string;
    principal: string;
    interest: string;
    rate: string;
    maturity: string;
    closed: boolean;
  }[];
  id: string;
  accountNumber: string;
  type: string;
  status: string;
  currency: string;
  balance: string;
  createdAt: string;
};
export type Transaction = {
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
export type UpiReceipt = {
  upiRef: string;
  upiId: string;
  receiverName: string;
  amount: string;
  note: string;
  paidAt: string;
};
export type ChatMessage = {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  time: string;
  actionButton?: { label: string; type: 'deposit' | 'withdraw' | 'transfer' | 'upi' | 'support' };
};

let generation = 0;
let signingOut = false;
export async function endSession() {
  if (signingOut) return;
  signingOut = true;
  generation++;
  try {
    // Finish any cookie rotation before revoking the server session.
    await refreshing?.catch(() => {});
    await request('/auth/logout', undefined, { method: 'POST', body: '{}' });
    sessionStorage.removeItem('sumvio_token');
    sessionStorage.removeItem('sumvio_user');
  } finally {
    signingOut = false;
  }
}
let refreshing: Promise<void> | undefined;
export async function request<T>(path: string, token?: string, options: RequestInit = {}): Promise<T> {
  const started = generation;
  if (token && (signingOut || !sessionStorage.getItem('sumvio_token'))) throw Error('Session ended');
  const response = await fetch(`${API}${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${sessionStorage.getItem('sumvio_token') || token}` } : {}),
      ...options.headers,
    },
  }).catch(() => {
    throw Error('Cannot reach SUMVIO. Check the API connection.');
  });
  if (token && (started !== generation || signingOut)) throw Error('Session ended');
  if (response.status === 401 && token && path !== '/auth/logout') {
    refreshing ??= request<{ accessToken: string; user: User }>('/auth/refresh', undefined, {
      method: 'POST',
      body: '{}',
    })
      .then((r) => {
        if (r.user.id !== JSON.parse(sessionStorage.getItem('sumvio_user') || '{}').id)
          throw Error('Session changed');
        sessionStorage.setItem('sumvio_token', r.accessToken);
      })
      .catch(() => {
        if (started !== generation || signingOut) throw Error('Session ended');
        sessionStorage.removeItem('sumvio_token');
        sessionStorage.removeItem('sumvio_user');
        location.assign('/login');
        throw Error('Sign in again');
      })
      .finally(() => (refreshing = undefined));
    await refreshing;
    if (started !== generation || signingOut) throw Error('Session ended');
    return request<T>(path, undefined, {
      ...options,
      headers: { ...options.headers, Authorization: 'Bearer ' + sessionStorage.getItem('sumvio_token') },
    });
  }
  if (response.status === 429) throw Error('Too many attempts. Try again in 15 minutes.');
  const data = await response.json().catch(() => {
    throw Error('API unavailable. Check the server and database.');
  });
  if (data.error?.details)
    throw Error(Object.values(data.error.details).flat().join(' ') || data.error.message);
  if (!response.ok)
    throw new Error(data?.error?.message || data?.message || 'Something went wrong. Please try again.');
  return data as T;
}

export const money = (value: string | number) => {
  if (!/^\d*(\.\d*)?$/.test(String(value))) return 'Invalid amount';
  const [whole, fraction = ''] = String(value || 0).split('.');
  return '₹' + BigInt(whole).toLocaleString('en-IN') + '.' + fraction.padEnd(2, '0').slice(0, 2);
};
export function sumBalances(accounts: Account[]) {
  const paise = accounts.reduce((sum, a) => {
    const [whole, fraction = ''] = a.balance.split('.');
    return sum + 100n * BigInt(whole) + BigInt(fraction.padEnd(2, '0'));
  }, 0n);
  return String(paise / 100n) + '.' + String(paise % 100n).padStart(2, '0');
}

export const dateTime = (value: string) =>
  new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark">S</span>
      <span>
        SUMVIO<small>SMART DIGITAL FINANCE</small>
      </span>
    </Link>
  );
}

export function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} />
    </label>
  );
}

export function Notice({
  children,
  kind = 'error',
}: {
  children: React.ReactNode;
  kind?: 'error' | 'success';
}) {
  return <div className={`notice ${kind}`}>{children}</div>;
}

export function SumvioChatbot({
  liveAccounts = [],
  liveTransactions = [],
  onTriggerAction,
}: {
  liveAccounts?: Account[];
  liveTransactions?: Transaction[];
  onTriggerAction?: (act: 'deposit' | 'withdraw' | 'transfer' | 'upi') => void;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const token = sessionStorage.getItem('sumvio_token') || '';
  const savedUser = sessionStorage.getItem('sumvio_user');
  const user: User | null = savedUser ? JSON.parse(savedUser) : null;
  const isLoggedIn = Boolean(token);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      sender: 'bot',
      text: user?.fullName
        ? `Hey ${user.fullName.split(' ')[0]}! 👋 Main tumhara SUMVIO Smart Banking Assistant hoon. Balance, UPI payment, ya last transactions pooch sakte ho!`
        : 'Hello! 👋 Main SUMVIO Smart Assistant hoon. Accounts, UPI transfers, ya customer care ke baare mein kuch bhi poocho!',
      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open, typing]);

  async function fetchFreshData() {
    if (!token) return { accounts: [] as Account[], transactions: [] as Transaction[] };
    if (liveAccounts.length > 0) {
      return { accounts: liveAccounts, transactions: liveTransactions };
    }
    try {
      const accRes = await request<{ accounts: Account[] }>('/accounts', token);
      const accs = accRes.accounts || [];
      let txns: Transaction[] = [];
      if (accs[0]) {
        const txRes = await request<{ transactions: Transaction[] }>(
          `/transactions/history?accountId=${encodeURIComponent(accs[0].id)}`,
          token,
        );
        txns = txRes.transactions || [];
      }
      return { accounts: accs, transactions: txns };
    } catch {
      return { accounts: [] as Account[], transactions: [] as Transaction[] };
    }
  }

  async function buildSmartReply(query: string): Promise<Omit<ChatMessage, 'id' | 'sender' | 'time'>> {
    const q = query.toLowerCase();

    if (q.includes('upi') || q.includes('pay') || q.includes('qr')) {
      return {
        text: isLoggedIn
          ? 'Use a SUMVIO account number followed by @sumvio.'
          : 'Sign in and use a simulator account number followed by @sumvio.',
        actionButton: isLoggedIn && onTriggerAction ? { label: 'Open UPI Pay', type: 'upi' } : undefined,
      };
    }

    if (
      q.includes('balance') ||
      q.includes('paisa') ||
      q.includes('paise') ||
      q.includes('kitna') ||
      q.includes('amount')
    ) {
      if (!isLoggedIn) {
        return { text: 'Apna live balance dekhne ke liye pehle SUMVIO account mein log in karo.' };
      }
      const { accounts } = await fetchFreshData();
      if (accounts.length === 0) {
        return { text: 'Abhi koi active account load nahi hua. Dashboard refresh karke check karo.' };
      }
      const totalBal = sumBalances(accounts);
      const primary = accounts[0];
      return {
        text: `Tumhara total available balance **${money(totalBal)}** hai.\n• Primary Account (${primary.type}): ${primary.accountNumber} — ${money(primary.balance)}`,
        actionButton: onTriggerAction ? { label: '+ Add Demo Funds', type: 'deposit' } : undefined,
      };
    }

    if (
      q.includes('account number') ||
      q.includes('account no') ||
      q.includes('my account') ||
      q.includes('mera account')
    ) {
      if (!isLoggedIn) {
        return { text: 'Account number dekhne ke liye pehle log in karo.' };
      }
      const { accounts } = await fetchFreshData();
      if (accounts.length === 0) {
        return { text: 'Account details abhi available nahi hain.' };
      }
      const list = accounts.map((a) => `• ${a.type}: ${a.accountNumber} (${a.status})`).join('\n');
      return { text: `Tumhare SUMVIO account details:\n${list}` };
    }

    if (
      q.includes('transaction') ||
      q.includes('history') ||
      q.includes('last') ||
      q.includes('recent') ||
      q.includes('entry') ||
      q.includes('statement')
    ) {
      if (!isLoggedIn) {
        return { text: 'Transaction history dekhne ke liye pehle log in karo.' };
      }
      const { transactions } = await fetchFreshData();
      if (transactions.length === 0) {
        return {
          text: 'Abhi tak koi transaction record nahi hui hai. Pehla deposit try karo!',
          actionButton: onTriggerAction ? { label: 'Make First Deposit', type: 'deposit' } : undefined,
        };
      }
      const top3 = transactions
        .slice(0, 3)
        .map((t) => {
          const sign = t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN' ? '+' : '−';
          return `• ${t.type.replace('_', ' ')}: ${sign}${money(t.amount)} (${t.description || t.reference})`;
        })
        .join('\n');
      return { text: `Tumhari last ${Math.min(3, transactions.length)} transactions:\n${top3}` };
    }

    if (q.includes('transfer') || q.includes('send') || q.includes('bhejna')) {
      return {
        text: isLoggedIn
          ? 'Kisi bhi SUMVIO account mein paise bhejne ke liye niche button dabao.'
          : 'Log in karne ke baad Dashboard ke Quick Actions se instant transfer kar sakte ho.',
        actionButton:
          isLoggedIn && onTriggerAction ? { label: 'Open Bank Transfer', type: 'transfer' } : undefined,
      };
    }

    if (q.includes('deposit') || q.includes('add') || q.includes('jama')) {
      return {
        text: isLoggedIn
          ? 'Apne demo account mein turant funds add karne ke liye niche button par click karo.'
          : 'Log in karke Dashboard mein "Deposit" par click karke demo funds add kar sakte ho.',
        actionButton: isLoggedIn && onTriggerAction ? { label: 'Deposit Now', type: 'deposit' } : undefined,
      };
    }

    if (
      q.includes('care') ||
      q.includes('support') ||
      q.includes('help') ||
      q.includes('phone') ||
      q.includes('number') ||
      q.includes('contact') ||
      q.includes('complaint')
    ) {
      return {
        text: 'Sign in to open a support ticket. Use synthetic details only.',
        actionButton: { label: 'Open Customer Care Form', type: 'support' },
      };
    }

    if (q.includes('hi') || q.includes('hello') || q.includes('hey') || q.includes('namaste')) {
      return {
        text: isLoggedIn
          ? `Hello ${user?.fullName?.split(' ')[0] || 'there'}! Poocho: "Mera balance kya hai?", "UPI pay karo", ya "Last transactions dikhao"`
          : 'Hello! Main SUMVIO accounts, UPI transfers, aur customer care mein tumhari help kar sakta hoon.',
      };
    }

    return {
      text: isLoggedIn
        ? 'Main tumhara live balance, UPI payment, account number, ya last transactions check kar sakta hoon. Niche diye quick buttons try karo!'
        : `Main accounts, transfers, aur customer care ke sawalon ka jawab de sakta hoon. Use the support form for help.`,
    };
  }

  async function sendMessage(textToSend?: string) {
    const clean = (textToSend ?? input).trim();
    if (!clean || typing) return;

    const now = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, sender: 'user', text: clean, time: now };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setTyping(true);

    await new Promise((r) => setTimeout(r, 300));
    const replyData = await buildSmartReply(clean);
    const botMsg: ChatMessage = {
      id: `b-${Date.now() + 1}`,
      sender: 'bot',
      text: replyData.text,
      actionButton: replyData.actionButton,
      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };
    setTyping(false);
    setMessages((prev) => [...prev, botMsg]);
  }

  const quickChips = isLoggedIn
    ? ['Mera balance kitna hai?', 'UPI Pay', 'Last transactions dikhao', 'Customer Care']
    : ['How to transfer?', 'Customer Care', 'Is this real money?'];

  return (
    <>
      {open && (
        <div
          style={{
            position: 'fixed',
            bottom: '88px',
            right: '24px',
            width: '360px',
            maxWidth: 'calc(100vw - 32px)',
            background: '#0f172a',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: '18px',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.75)',
            zIndex: 99999,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              background: 'linear-gradient(135deg, #0f766e, #0369a1)',
              padding: '14px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              color: '#fff',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'rgba(255,255,255,0.18)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <Sparkles size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>SUMVIO Smart AI</div>
                <div style={{ fontSize: '0.72rem', opacity: 0.9 }}>
                  {isLoggedIn ? '● Connected to Live Account' : '● Virtual Banking Assistant'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#fff',
                cursor: 'pointer',
                padding: '4px',
              }}
              aria-label="Close chat"
            >
              <X size={18} />
            </button>
          </div>

          <div
            style={{
              padding: '14px',
              height: '285px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              background: '#090d16',
            }}
          >
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '86%',
                  background: m.sender === 'user' ? '#0284c7' : '#1e293b',
                  color: '#f8fafc',
                  padding: '10px 13px',
                  borderRadius: m.sender === 'user' ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                  fontSize: '0.84rem',
                  lineHeight: 1.5,
                  border: m.sender === 'bot' ? '1px solid #334155' : 'none',
                  whiteSpace: 'pre-line',
                }}
              >
                <div>{m.text}</div>
                {m.actionButton && (
                  <button
                    type="button"
                    onClick={() => {
                      if (m.actionButton?.type === 'support') {
                        setOpen(false);
                        navigate('/support');
                      } else if (onTriggerAction && m.actionButton) {
                        setOpen(false);
                        onTriggerAction(m.actionButton.type);
                      }
                    }}
                    style={{
                      marginTop: '8px',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#22d3ee',
                      color: '#090d16',
                      fontWeight: 700,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    {m.actionButton.label} <ArrowUpRight size={13} />
                  </button>
                )}
                <div style={{ fontSize: '0.65rem', opacity: 0.6, marginTop: '4px', textAlign: 'right' }}>
                  {m.time}
                </div>
              </div>
            ))}
            {typing && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  background: '#1e293b',
                  color: '#94a3b8',
                  padding: '8px 12px',
                  borderRadius: '12px',
                  fontSize: '0.8rem',
                  border: '1px solid #334155',
                }}
              >
                Checking account data…
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div
            style={{
              padding: '8px 12px',
              display: 'flex',
              gap: '6px',
              overflowX: 'auto',
              background: '#0f172a',
              borderTop: '1px solid #1e293b',
            }}
          >
            {quickChips.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                style={{
                  whiteSpace: 'nowrap',
                  fontSize: '0.72rem',
                  padding: '5px 10px',
                  borderRadius: '99px',
                  background: 'rgba(34, 211, 238, 0.12)',
                  color: '#22d3ee',
                  border: '1px solid rgba(34, 211, 238, 0.3)',
                  cursor: 'pointer',
                }}
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            style={{
              display: 'flex',
              gap: '8px',
              padding: '10px 12px',
              background: '#0f172a',
              borderTop: '1px solid #1e293b',
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Poocho: balance, UPI, transactions..."
              style={{
                flex: 1,
                padding: '9px 12px',
                borderRadius: '10px',
                border: '1px solid #334155',
                background: '#090d16',
                color: '#f8fafc',
                fontSize: '0.84rem',
                outline: 'none',
              }}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              style={{ padding: '8px 12px' }}
              aria-label="Send message"
            >
              <Send size={15} />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Ask SUMVIO Smart AI"
        style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          height: '52px',
          padding: open ? '0 15px' : '0 18px',
          borderRadius: '99px',
          background: 'linear-gradient(135deg, #22d3ee, #0284c7)',
          color: '#090d16',
          fontWeight: 700,
          fontSize: '0.88rem',
          border: '2px solid rgba(255,255,255,0.25)',
          boxShadow: '0 10px 30px rgba(34, 211, 238, 0.45)',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          zIndex: 99999,
        }}
      >
        {open ? (
          <X size={20} />
        ) : (
          <>
            <Bot size={20} />
            <span>Ask AI</span>
          </>
        )}
      </button>
    </>
  );
}

export function SupportForm({ defaultUser }: { defaultUser?: User | null }) {
  const [message, set] = useState('');
  if (!defaultUser) return <Link to="/login">Log in to open a support ticket</Link>;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        try {
          const t = await request<{ id: string }>('/banking', sessionStorage.getItem('sumvio_token') || '', {
            method: 'POST',
            body: JSON.stringify({ action: 'ticket', value: new FormData(form).get('issue') }),
          });
          set('Saved ticket ' + t.id);
          form.reset();
        } catch (e) {
          set(String(e));
        }
      }}
    >
      <Field
        label="Describe the issue using synthetic details only"
        name="issue"
        required
        minLength={3}
        maxLength={1000}
      />
      <button className="btn btn-primary">Submit ticket</button>
      <p role="status">{message}</p>
    </form>
  );
}
