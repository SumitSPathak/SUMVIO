import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import {
  Activity, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bell, Bot, CheckCircle2,
  ChevronDown, CircleHelp, CreditCard, Eye, EyeOff, Home, Landmark, LogOut, Mail,
  Menu, Phone, QrCode, RefreshCw, Send, ShieldCheck, Smartphone, Sparkles, UserRound, Wallet, X
} from 'lucide-react';

const RAW_API = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
const API = RAW_API.replace(/\/+$/, '');

// Customer Care Details
const SUPPORT_EMAIL = 'sumitpathak0143@gmail.com';
const SUPPORT_PHONE = '+91 7052393697';

type User = { id: string; fullName: string; email: string; phone?: string | null; role: string };
type Account = { id: string; accountNumber: string; type: string; status: string; currency: string; balance: string; createdAt: string };
type Transaction = { id: string; reference: string; type: string; amount: string; balanceBefore: string; balanceAfter: string; description?: string; accountId: string; createdAt: string };
type SupportTicket = { id: string; name: string; phone: string; email: string; address: string; problem: string; createdAt: string };
type UpiReceipt = { upiRef: string; upiId: string; receiverName: string; amount: string; note: string; paidAt: string };
type ChatMessage = {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  time: string;
  actionButton?: { label: string; type: 'deposit' | 'withdraw' | 'transfer' | 'upi' | 'support' };
};

async function request<T>(path: string, token?: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || data?.message || 'Something went wrong. Please try again.');
  return data as T;
}

const money = (value: string | number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0));

const dateTime = (value: string) =>
  new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark">S</span>
      <span>SUMVIO<small>SMART DIGITAL FINANCE</small></span>
    </Link>
  );
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} />
    </label>
  );
}

function Notice({ children, kind = 'error' }: { children: React.ReactNode; kind?: 'error' | 'success' }) {
  return <div className={`notice ${kind}`}>{children}</div>;
}

function SumvioChatbot({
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

  const token = localStorage.getItem('sumvio_token') || '';
  const savedUser = localStorage.getItem('sumvio_user');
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
          token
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
          ? 'Kisi bhi UPI ID (jaise name@okaxis ya number@ybl) par instant dummy UPI payment karne ke liye niche button dabao.'
          : 'Log in karke Dashboard mein "UPI Pay" se kisi bhi UPI ID par payment simulate kar sakte ho.',
        actionButton: isLoggedIn && onTriggerAction ? { label: 'Open UPI Pay', type: 'upi' } : undefined,
      };
    }

    if (q.includes('balance') || q.includes('paisa') || q.includes('paise') || q.includes('kitna') || q.includes('amount')) {
      if (!isLoggedIn) {
        return { text: 'Apna live balance dekhne ke liye pehle SUMVIO account mein log in karo.' };
      }
      const { accounts } = await fetchFreshData();
      if (accounts.length === 0) {
        return { text: 'Abhi koi active account load nahi hua. Dashboard refresh karke check karo.' };
      }
      const totalBal = accounts.reduce((s, a) => s + Number(a.balance), 0);
      const primary = accounts[0];
      return {
        text: `Tumhara total available balance **${money(totalBal)}** hai.\n• Primary Account (${primary.type}): ${primary.accountNumber} — ${money(primary.balance)}`,
        actionButton: onTriggerAction ? { label: '+ Add Demo Funds', type: 'deposit' } : undefined,
      };
    }

    if (q.includes('account number') || q.includes('account no') || q.includes('my account') || q.includes('mera account')) {
      if (!isLoggedIn) {
        return { text: 'Account number dekhne ke liye pehle log in karo.' };
      }
      const { accounts } = await fetchFreshData();
      if (accounts.length === 0) {
        return { text: 'Account details abhi available nahi hain.' };
      }
      const list = accounts.map(a => `• ${a.type}: ${a.accountNumber} (${a.status})`).join('\n');
      return { text: `Tumhare SUMVIO account details:\n${list}` };
    }

    if (q.includes('transaction') || q.includes('history') || q.includes('last') || q.includes('recent') || q.includes('entry') || q.includes('statement')) {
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
      const top3 = transactions.slice(0, 3).map(t => {
        const sign = t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN' ? '+' : '−';
        return `• ${t.type.replace('_', ' ')}: ${sign}${money(t.amount)} (${t.description || t.reference})`;
      }).join('\n');
      return { text: `Tumhari last ${Math.min(3, transactions.length)} transactions:\n${top3}` };
    }

    if (q.includes('transfer') || q.includes('send') || q.includes('bhejna')) {
      return {
        text: isLoggedIn
          ? 'Kisi bhi SUMVIO account mein paise bhejne ke liye niche button dabao.'
          : 'Log in karne ke baad Dashboard ke Quick Actions se instant transfer kar sakte ho.',
        actionButton: isLoggedIn && onTriggerAction ? { label: 'Open Bank Transfer', type: 'transfer' } : undefined,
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

    if (q.includes('care') || q.includes('support') || q.includes('help') || q.includes('phone') || q.includes('number') || q.includes('contact') || q.includes('complaint')) {
      return {
        text: isLoggedIn
          ? `SUMVIO Customer Care:\n• Helpline: ${SUPPORT_PHONE}\n• Email: ${SUPPORT_EMAIL}\nYa niche button se apni problem aur address submit karo.`
          : `SUMVIO Support Email: ${SUPPORT_EMAIL}\nApni query aur address bhejne ke liye niche button par click karo.`,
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
        : `Main accounts, transfers, aur customer care ke sawalon ka jawab de sakta hoon. Direct support ke liye: ${SUPPORT_EMAIL}`,
    };
  }

  async function sendMessage(textToSend?: string) {
    const clean = (textToSend ?? input).trim();
    if (!clean || typing) return;

    const now = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, sender: 'user', text: clean, time: now };
    setMessages(prev => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setTyping(true);

    await new Promise(r => setTimeout(r, 300));
    const replyData = await buildSmartReply(clean);
    const botMsg: ChatMessage = {
      id: `b-${Date.now() + 1}`,
      sender: 'bot',
      text: replyData.text,
      actionButton: replyData.actionButton,
      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };
    setTyping(false);
    setMessages(prev => [...prev, botMsg]);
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
              style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: '4px' }}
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
            {messages.map(m => (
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
                <div style={{ fontSize: '0.65rem', opacity: 0.6, marginTop: '4px', textAlign: 'right' }}>{m.time}</div>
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
            {quickChips.map(q => (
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
            onSubmit={e => {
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
              onChange={e => setInput(e.target.value)}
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
        onClick={() => setOpen(v => !v)}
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
        {open ? <X size={20} /> : <><Bot size={20} /><span>Ask AI</span></>}
      </button>
    </>
  );
}

function SupportContactBox({ showPhone }: { showPhone: boolean }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: '16px',
        background: '#111827',
        padding: '18px 20px',
        borderRadius: '12px',
        border: '1px solid #1f2937',
        marginBottom: '20px',
      }}
    >
      <div>
        <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#9ca3af', letterSpacing: '0.06em' }}>
          SUPPORT EMAIL
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
          <Mail size={16} color="#38bdf8" />
          <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: '#38bdf8', fontWeight: 600, fontSize: '0.95rem' }}>
            {SUPPORT_EMAIL}
          </a>
        </div>
      </div>

      {showPhone && (
        <div>
          <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#9ca3af', letterSpacing: '0.06em' }}>
            CUSTOMER CARE HELPLINE
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
            <Phone size={16} color="#34d399" />
            <a href={`tel:${SUPPORT_PHONE}`} style={{ color: '#34d399', fontWeight: 600, fontSize: '0.95rem' }}>
              {SUPPORT_PHONE}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

function SupportForm({ defaultUser }: { defaultUser?: User | null }) {
  const [name, setName] = useState(defaultUser?.fullName || '');
  const [phone, setPhone] = useState(defaultUser?.phone || '');
  const [email, setEmail] = useState(defaultUser?.email || '');
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<SupportTicket | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const ticket: SupportTicket = {
      id: `TKT-${Date.now().toString().slice(-6)}`,
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      problem: problem.trim(),
      createdAt: new Date().toISOString(),
    };
    try {
      const existing = JSON.parse(localStorage.getItem('sumvio_support_tickets') || '[]');
      localStorage.setItem('sumvio_support_tickets', JSON.stringify([ticket, ...existing]));
    } catch {
      // ignore storage errors
    }
    setSubmittedTicket(ticket);
    setAddress('');
    setProblem('');
  }

  if (submittedTicket) {
    return (
      <div
        style={{
          padding: '20px',
          background: '#064e3b',
          border: '1px solid #059669',
          borderRadius: '12px',
          color: '#ecfdf5',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#6ee7b7', fontWeight: 700, marginBottom: '8px' }}>
          <CheckCircle2 size={20} /> Query Submitted Successfully
        </div>
        <p style={{ fontSize: '0.9rem', marginBottom: '12px', color: '#d1fae5' }}>
          Thank you, <b>{submittedTicket.name}</b>. Our support team has received your request and will contact you on{' '}
          <b style={{ color: '#38bdf8' }}>{submittedTicket.phone}</b>.
        </p>
        <div
          style={{
            background: '#090d16',
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '14px',
            border: '1px solid #1f2937',
            display: 'grid',
            gap: '8px',
            fontSize: '0.88rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#9ca3af' }}>Ticket ID</span><b style={{ color: '#38bdf8' }}>{submittedTicket.id}</b></div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#9ca3af' }}>Contact Number</span><b>{submittedTicket.phone}</b></div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#9ca3af' }}>Address</span><b>{submittedTicket.address}</b></div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#9ca3af' }}>Issue</span><b>{submittedTicket.problem}</b></div>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setSubmittedTicket(null)}>
          Raise Another Query
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <Field label="Full Name" placeholder="Enter your full name" value={name} onChange={e => setName(e.target.value)} required />
      <Field label="Phone Number" type="tel" placeholder="Enter your mobile number" value={phone} onChange={e => setPhone(e.target.value)} required />
      <Field label="Email Address" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required />
      <Field label="Address" placeholder="Enter your city / full address" value={address} onChange={e => setAddress(e.target.value)} required />
      <label className="field">
        <span>Describe Your Problem / Query</span>
        <textarea
          rows={4}
          placeholder="Write your query or issue in detail..."
          value={problem}
          onChange={e => setProblem(e.target.value)}
          required
          style={{
            width: '100%',
            padding: '12px 14px',
            background: '#111827',
            color: '#f9fafb',
            border: '1px solid #374151',
            borderRadius: '10px',
            fontSize: '0.92rem',
            fontFamily: 'inherit',
            resize: 'vertical',
            outline: 'none',
          }}
        />
      </label>
      <button type="submit" className="btn btn-primary btn-full">
        Submit Query <Send size={16} />
      </button>
    </form>
  );
}

function CustomerCarePage() {
  const token = localStorage.getItem('sumvio_token');
  const savedUser = localStorage.getItem('sumvio_user');
  const user: User | null = savedUser ? JSON.parse(savedUser) : null;
  const isLoggedIn = Boolean(token);

  return (
    <main className="landing">
      <nav className="landing-nav">
        <Brand />
        <div className="landing-actions">
          {isLoggedIn ? (
            <Link to="/dashboard" className="btn btn-primary btn-sm">Back to Dashboard <ArrowUpRight size={16} /></Link>
          ) : (
            <>
              <Link to="/" className="text-link">Home</Link>
              <Link to="/login" className="btn btn-primary btn-sm">Log in <ArrowUpRight size={16} /></Link>
            </>
          )}
        </div>
      </nav>

      <section style={{ maxWidth: '720px', margin: '30px auto', padding: '0 20px' }}>
        <div className="panel" style={{ padding: '28px' }}>
          <div className="eyebrow"><CircleHelp size={15} /> SUMVIO CUSTOMER CARE</div>
          <h1 style={{ fontSize: '1.8rem', marginBottom: '6px' }}>How can we help you?</h1>
          <p style={{ color: 'var(--muted)', marginBottom: '20px', fontSize: '0.92rem' }}>
            Send us your query along with your contact number and address, or reach out directly using the details below.
          </p>

          <SupportContactBox showPhone={isLoggedIn} />
          <SupportForm defaultUser={user} />
        </div>
      </section>
      <SumvioChatbot />
    </main>
  );
}

function HomePage() {
  return (
    <main className="landing">
      <nav className="landing-nav">
        <Brand />
        <div className="landing-links">
          <a href="#features">Features</a>
          <a href="#security">Security</a>
          <Link to="/support">Customer Care</Link>
        </div>
        <div className="landing-actions">
          <Link to="/login" className="text-link">Log in</Link>
          <Link to="/register" className="btn btn-primary btn-sm">Get started <ArrowUpRight size={16} /></Link>
        </div>
      </nav>
      <section className="hero">
        <div className="eyebrow"><Activity size={15} /> A smarter way to explore digital finance</div>
        <h1>Your Money.<br /><span>Your Future.</span></h1>
        <p className="hero-copy">A clearer view of your accounts. Thoughtful tools for everyday money management, built around you.</p>
        <div className="hero-actions">
          <Link to="/register" className="btn btn-primary">Explore SUMVIO <ArrowUpRight size={17} /></Link>
          <Link className="text-link" to="/support">Contact Customer Care</Link>
        </div>
        <div className="hero-note"><ShieldCheck size={16} /> An educational banking simulation for learning and demonstration.</div>
        <div className="landing-preview">
          <div className="preview-top"><span className="window-dots">● ● ●</span><span>SUMVIO / ACCOUNT OVERVIEW</span></div>
          <div className="preview-cards">
            <div className="preview-balance"><small>TOTAL BALANCE · DEMO</small><strong>₹ 2,48,650.00</strong><span>Illustrative demo data</span></div>
            <div className="preview-side"><Wallet /><small>YOUR ACCOUNTS</small><b>Everyday banking</b><span>Simple. Clear. In control.</span></div>
            <div className="preview-chart">
              <div><b>Account activity</b><small>DEMO</small></div>
              <div className="chart-bars">{[34, 52, 42, 72, 48, 86, 62, 94, 58, 76, 48, 68].map((v, i) => <i key={i} style={{ height: `${v}%` }} />)}</div>
              <div className="chart-months"><span>Jan</span><span>Feb</span><span>Mar</span><span>Apr</span><span>May</span><span>Jun</span></div>
            </div>
          </div>
        </div>
      </section>
      <section className="features" id="features">
        <div className="eyebrow">BUILT FOR CLARITY</div>
        <h2>Money management,<br />without the noise.</h2>
        <div className="feature-grid">
          <article><Wallet /><h3>One clear view</h3><p>Bring account activity and balances into one simple overview.</p></article>
          <article><ArrowLeftRight /><h3>Simple transfers &amp; UPI</h3><p>Explore internal transfers and dummy UPI payments with instant receipts.</p></article>
          <article><ShieldCheck /><h3>Security-minded</h3><p>Thoughtful access controls and transparent activity history.</p></article>
        </div>
      </section>
      <section className="disclosure" id="security">
        <ShieldCheck />
        <p><b>Built as a simulation.</b> SUMVIO is an educational software project. It is not a licensed bank, does not hold deposits, and does not process real payments or move real money.</p>
      </section>
      <footer>
        <Brand />
        <span>
          <Link to="/support" style={{ textDecoration: 'underline', marginRight: '12px' }}>Customer Care</Link>
          {SUPPORT_EMAIL} · © {new Date().getFullYear()} SUMVIO
        </span>
      </footer>
      <SumvioChatbot />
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
          body: JSON.stringify({ fullName, email, phone: phone || undefined, password }),
        });
        navigate('/login', { state: { registered: true } });
      } else {
        const result = await request<{ accessToken: string; user: User }>('/auth/login', undefined, {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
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
          <div className="eyebrow"><ShieldCheck size={15} /> SIMPLE · CLEAR · IN CONTROL</div>
          <h1>Banking tools,<br /><span>made clearer.</span></h1>
          <p>Explore account management and transaction flows in a safe educational simulation.</p>
        </div>
        <div className="auth-aside-foot">SUMVIO · SMART DIGITAL FINANCE</div>
      </div>
      <main className="auth-main">
        <div className="auth-card">
          <Link to="/" className="back-link">← Back to home</Link>
          <div className="auth-icon"><Landmark /></div>
          <h2>{isRegister ? 'Create your account' : 'Welcome back'}</h2>
          <p>{isRegister ? 'Set up your SUMVIO demo profile.' : 'Sign in to continue to your dashboard.'}</p>
          {error && <Notice>{error}</Notice>}
          <form onSubmit={submit}>
            {isRegister && (
              <Field label="Full name" placeholder="Enter your full name" value={fullName} onChange={e => setFullName(e.target.value)} required minLength={2} />
            )}
            <Field label="Email address" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required />
            {isRegister && (
              <Field label="Phone (optional)" placeholder="Phone number" value={phone} onChange={e => setPhone(e.target.value)} />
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
                <button type="button" className="icon-button" onClick={() => setShowPassword(v => !v)} aria-label="Toggle password visibility">
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
            <button className="btn btn-primary btn-full" disabled={busy}>
              {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Log in'} <ArrowUpRight size={17} />
            </button>
          </form>
          <div className="auth-switch">
            {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
            <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Log in' : 'Create one'}</Link>
          </div>
          <div className="auth-disclaimer">
            <CircleHelp size={15} /> Need help? <Link to="/support" style={{ textDecoration: 'underline', fontWeight: 600 }}>Contact Customer Care</Link>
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

  // Actions: deposit | withdraw | transfer | upi
  const [action, setAction] = useState<'deposit' | 'withdraw' | 'transfer' | 'upi' | null>(null);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [toAccount, setToAccount] = useState('');
  const [upiId, setUpiId] = useState('');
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
  const [notifications, setNotifications] = useState<{ id: string; title: string; message: string; createdAt: string }[]>(() => {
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
      const current = data.accounts?.find(a => a.id === selected) || data.accounts?.[0];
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
  }, [token, navigate]);

  const account = accounts.find(a => a.id === selected) || accounts[0];
  const total = useMemo(() => accounts.reduce((sum, a) => sum + Number(a.balance), 0), [accounts]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => {
      const q = searchText.trim().toLowerCase();
      const matchesText = !q || [t.reference, t.description || '', t.type].some(v => v.toLowerCase().includes(q));
      const matchesType = typeFilter === 'ALL' || t.type === typeFilter;
      const age = Date.now() - new Date(t.createdAt).getTime();
      const matchesDate =
        dateFilter === 'ALL' ||
        (dateFilter === '7D' && age <= 7 * 86400000) ||
        (dateFilter === '30D' && age <= 30 * 86400000);
      return matchesText && matchesType && matchesDate;
    });
  }, [transactions, searchText, typeFilter, dateFilter]);

  function addNotification(title: string, message: string) {
    setNotifications(previous => {
      const next = [{ id: `${Date.now()}`, title, message, createdAt: new Date().toISOString() }, ...previous].slice(0, 12);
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
      if (action === 'upi') {
        const cleanUpi = upiId.trim();
        const cleanReceiver = receiverName.trim() || cleanUpi.split('@')[0];
        const upiRef = `UPI-${Date.now().toString().slice(-8)}`;
        const upiDesc = `UPI to ${cleanReceiver} (${cleanUpi})${description ? ` · ${description}` : ''} [${upiRef}]`;

        await request('/transactions/withdraw', token, {
          method: 'POST',
          body: JSON.stringify({
            accountId: account.id,
            amount,
            description: upiDesc,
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
        addNotification('UPI Payment Sent', `${money(amount)} paid to ${cleanReceiver} (${cleanUpi})`);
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
          ? { fromAccountId: account.id, toAccountNumber: toAccount.trim(), amount, description }
          : { accountId: account.id, amount, description };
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
    if (action === 'upi' && !upiId.includes('@')) {
      setError('Please enter a valid UPI ID (example: rahul@okaxis or 9876543210@ybl)');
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
          <button className="icon-button mobile-close" onClick={() => setMobileOpen(false)}><X /></button>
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
            <Phone size={16} />
            <span><b>Customer Care</b><small>{SUPPORT_PHONE}</small></span>
          </div>
          <button className="side-link logout-link" onClick={logout}><LogOut size={18} />Log out</button>
        </div>
      </aside>

      {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Close menu" />}

      <main className="dashboard-main">
        <header className="dash-header">
          <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)}><Menu /></button>
          <div>
            <span className="breadcrumb">Workspace / {active}</span>
            <h1>{active === 'Overview' ? 'Overview' : active}</h1>
          </div>
          <div className="header-user">
            <button className="icon-button" title="Refresh" onClick={() => void load()}><RefreshCw size={17} /></button>
            <div className="notification-wrap">
              <button className="icon-button notification-trigger" title="Notifications" onClick={() => setNotificationsOpen(v => !v)}>
                <Bell size={17} />
                {notifications.length > 0 && <i>{notifications.length}</i>}
              </button>
              {notificationsOpen && (
                <div className="notification-popover">
                  <div className="notification-heading">
                    <b>Notifications</b>
                    <button onClick={() => { setNotifications([]); localStorage.removeItem('sumvio_notifications'); }}>Clear all</button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="notification-empty">You are all caught up.</p>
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
            <div className="avatar">{(user?.fullName || 'S').slice(0, 1).toUpperCase()}</div>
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
            <div className="loading-state"><RefreshCw className="spin" /> Loading your accounts…</div>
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
                      {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>

                  <section className="metric-grid">
                    <div className="metric-card primary-metric">
                      <div className="metric-label">
                        TOTAL DEMO BALANCE{' '}
                        <button className="icon-button tiny" onClick={() => setShowBalance(v => !v)}>
                          {showBalance ? <Eye size={15} /> : <EyeOff size={15} />}
                        </button>
                      </div>
                      <strong>{showBalance ? money(total) : '••••••'}</strong>
                      <small><Wallet size={14} /> Across {accounts.length} account{accounts.length === 1 ? '' : 's'}</small>
                    </div>
                    <div className="metric-card">
                      <div className="metric-label">ACTIVE ACCOUNTS</div>
                      <strong>{accounts.filter(a => a.status === 'ACTIVE').length}</strong>
                      <small><CreditCard size={14} /> Your linked accounts</small>
                    </div>
                    <div className="metric-card">
                      <div className="metric-label">RECENT ACTIVITY</div>
                      <strong>{transactions.length}</strong>
                      <small><Activity size={14} /> Latest account entries</small>
                    </div>
                  </section>

                  <section className="quick-actions">
                    <div className="section-heading"><div><h3>Quick actions</h3><p>Manage your demo account &amp; UPI</p></div></div>
                    <div className="action-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                      <button onClick={() => setAction('upi')}><span className="action-icon blue"><QrCode /></span><b>UPI Pay</b><small>Pay any UPI ID (Dummy)</small></button>
                      <button onClick={() => setAction('deposit')}><span className="action-icon green"><ArrowDownLeft /></span><b>Deposit</b><small>Add demo funds</small></button>
                      <button onClick={() => setAction('transfer')}><span className="action-icon blue"><Send /></span><b>Bank Transfer</b><small>Account-to-account</small></button>
                      <button onClick={() => setAction('withdraw')}><span className="action-icon orange"><ArrowUpRight /></span><b>Withdraw</b><small>Simulate withdrawal</small></button>
                    </div>
                  </section>

                  <section className="panel">
                    <div className="section-heading">
                      <div><h3>My accounts</h3><p>Your SUMVIO accounts</p></div>
                      <button className="subtle-button" onClick={() => setActive('Accounts')}>View all <ArrowUpRight size={15} /></button>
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
                  <div className="section-heading"><div><h3>Your accounts</h3><p>Account details and available demo balances</p></div></div>
                  {accounts.map(a => (
                    <div className="account-row" key={a.id}>
                      <div className="account-icon"><Landmark /></div>
                      <div className="account-info">
                        <b>{a.type} · {a.accountNumber}</b>
                        <small>{a.status} · {a.currency} · Opened {new Date(a.createdAt).toLocaleDateString('en-IN')}</small>
                      </div>
                      <strong>{money(a.balance)}</strong>
                    </div>
                  ))}
                </section>
              )}

              {active === 'Profile' && (
                <section className="panel profile-panel">
                  <div className="section-heading">
                    <div><h3>Personal profile</h3><p>Your SUMVIO demo account information</p></div>
                    <span className="profile-status">{user?.role || 'CUSTOMER'}</span>
                  </div>
                  <div className="profile-hero">
                    <div className="profile-avatar">{(user?.fullName || 'S').slice(0, 1).toUpperCase()}</div>
                    <div><h2>{user?.fullName || 'SUMVIO Customer'}</h2><p>{user?.email || 'Email not available'}</p></div>
                  </div>
                  <div className="profile-grid">
                    <div><small>FULL NAME</small><b>{user?.fullName || '—'}</b></div>
                    <div><small>EMAIL ADDRESS</small><b>{user?.email || '—'}</b></div>
                    <div><small>PHONE NUMBER</small><b>{user?.phone || 'Not provided'}</b></div>
                    <div><small>UPI HANDLE (DEMO)</small><b>{(user?.email?.split('@')[0] || 'sumvio')}@sumvio</b></div>
                  </div>
                  <div className="profile-note"><ShieldCheck size={17} /> This profile is for an educational simulation. Personal details are shown from your registered demo profile.</div>
                  <button className="btn btn-primary profile-logout" onClick={logout}><LogOut size={16} /> Log out securely</button>
                </section>
              )}

              {active === 'Customer Care' && (
                <section className="panel profile-panel">
                  <div className="section-heading">
                    <div><h3>Customer Care &amp; Support</h3><p>Send us your problem, contact number, and address</p></div>
                    <Link to="/support" target="_blank" className="subtle-button">Open in new tab <ArrowUpRight size={15} /></Link>
                  </div>
                  <SupportContactBox showPhone={true} />
                  <SupportForm defaultUser={user} />
                </section>
              )}

              {(active === 'Transactions' || active === 'Overview') && (
                <section className="panel transactions-panel">
                  <div className="section-heading">
                    <div><h3>Recent transactions</h3><p>Your latest account &amp; UPI activity</p></div>
                    <button className="subtle-button" onClick={() => void load()}><RefreshCw size={14} /> Refresh</button>
                  </div>
                  <div className="transaction-tools">
                    <input
                      aria-label="Search transactions"
                      placeholder="Search UPI ID, reference, type or description…"
                      value={searchText}
                      onChange={e => setSearchText(e.target.value)}
                    />
                    <select aria-label="Filter transaction type" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
                      <option value="ALL">All types</option>
                      <option value="DEPOSIT">Deposit</option>
                      <option value="WITHDRAWAL">Withdrawal / UPI</option>
                      <option value="TRANSFER_IN">Transfer received</option>
                      <option value="TRANSFER_OUT">Transfer sent</option>
                    </select>
                    <select aria-label="Filter transaction date" value={dateFilter} onChange={e => setDateFilter(e.target.value)}>
                      <option value="ALL">Any time</option>
                      <option value="7D">Last 7 days</option>
                      <option value="30D">Last 30 days</option>
                    </select>
                  </div>
                  {transactions.length === 0 ? (
                    <div className="empty-state">No transactions yet. Try a Deposit or UPI Pay!</div>
                  ) : filteredTransactions.length === 0 ? (
                    <div className="empty-state">No transactions match these filters. Try changing your search.</div>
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
                          {filteredTransactions.map(t => {
                            const isUpi = (t.description || '').startsWith('UPI to ');
                            return (
                              <tr key={t.id} className="clickable-row" onClick={() => setSelectedTransaction(t)} title="View transaction details">
                                <td>
                                  <span className={`type-icon ${t.type.toLowerCase()}`}>
                                    {t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN' ? <ArrowDownLeft size={16} /> : isUpi ? <Smartphone size={16} /> : <ArrowUpRight size={16} />}
                                  </span>
                                  <span className="transaction-name">
                                    <b>{isUpi ? 'UPI PAYMENT' : t.type.replace('_', ' ')}</b>
                                    <small>{t.description || 'Account activity'}</small>
                                  </span>
                                </td>
                                <td className="reference">{t.reference}</td>
                                <td>{dateTime(t.createdAt)}</td>
                                <td className={t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN' ? 'positive' : 'negative'}>
                                  {t.type === 'DEPOSIT' || t.type === 'TRANSFER_IN' ? '+' : '−'}{money(t.amount)}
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
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setUpiReceipt(null); }}>
          <section className="modal detail-modal">
            <button className="modal-close icon-button" onClick={() => setUpiReceipt(null)}><X /></button>
            <div className="auth-icon" style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#34d399' }}>
              <CheckCircle2 />
            </div>
            <h2>UPI Payment Successful</h2>
            <p>{dateTime(upiReceipt.paidAt)}</p>
            <div style={{ textAlign: 'center', margin: '12px 0 18px' }}>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: '#34d399' }}>{money(upiReceipt.amount)}</div>
              <small style={{ color: '#94a3b8' }}>Paid to {upiReceipt.receiverName}</small>
            </div>
            <div className="detail-list">
              <div><span>UPI ID</span><b>{upiReceipt.upiId}</b></div>
              <div><span>UPI Ref No.</span><b className="detail-reference">{upiReceipt.upiRef}</b></div>
              <div><span>From Account</span><b>{account?.accountNumber}</b></div>
              <div><span>Remark</span><b>{upiReceipt.note}</b></div>
              <div><span>Mode</span><b className="positive">Simulated UPI · Instant</b></div>
            </div>
            <div className="receipt-actions">
              <button className="btn btn-secondary" onClick={() => window.print()}>Save / Print Slip</button>
              <button className="btn btn-primary" onClick={() => setUpiReceipt(null)}>Done</button>
            </div>
          </section>
        </div>
      )}

      {selectedTransaction && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setSelectedTransaction(null); }}>
          <section className="modal detail-modal">
            <button className="modal-close icon-button" onClick={() => setSelectedTransaction(null)}><X /></button>
            <div className="auth-icon"><Activity /></div>
            <h2>Transaction details</h2>
            <p>{selectedTransaction.type.replace('_', ' ')} · {dateTime(selectedTransaction.createdAt)}</p>
            <div className="detail-list">
              <div><span>Amount</span><b>{money(selectedTransaction.amount)}</b></div>
              <div><span>Reference</span><b className="detail-reference">{selectedTransaction.reference}</b></div>
              <div><span>Balance before</span><b>{money(selectedTransaction.balanceBefore)}</b></div>
              <div><span>Balance after</span><b>{money(selectedTransaction.balanceAfter)}</b></div>
              <div><span>Description</span><b>{selectedTransaction.description || 'No description provided'}</b></div>
              <div><span>Status</span><b className="positive">Recorded in demo ledger</b></div>
            </div>
            <div className="receipt-actions">
              <button className="btn btn-secondary" onClick={() => window.print()}>Print / Save receipt</button>
              <button className="btn btn-primary" onClick={() => setSelectedTransaction(null)}>Close details</button>
            </div>
          </section>
        </div>
      )}

      {action && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setAction(null); }}>
          <section className="modal">
            <button className="modal-close icon-button" onClick={() => setAction(null)}><X /></button>
            <div className="auth-icon">
              {action === 'upi' ? <QrCode /> : action === 'deposit' ? <ArrowDownLeft /> : action === 'withdraw' ? <ArrowUpRight /> : <Send />}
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
            <div className="modal-balance">Available demo balance <b>{money(account?.balance || 0)}</b></div>
            <form onSubmit={submitAction}>
              {action === 'upi' && (
                <>
                  <Field
                    label="Recipient UPI ID"
                    placeholder="e.g. rahul@okaxis or 9876543210@ybl"
                    value={upiId}
                    onChange={e => setUpiId(e.target.value)}
                    required
                  />
                  <Field
                    label="Recipient Name"
                    placeholder="Enter person or shop name"
                    value={receiverName}
                    onChange={e => setReceiverName(e.target.value)}
                    required
                  />
                </>
              )}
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
                label={action === 'upi' ? 'Payment note (optional)' : 'Description (optional)'}
                placeholder={action === 'upi' ? 'e.g. Chai, Rent, Split bill' : 'Add a note'}
                value={description}
                onChange={e => setDescription(e.target.value)}
              />
              <button className="btn btn-primary btn-full" disabled={busy}>
                {busy ? 'Processing…' : action === 'upi' ? `Pay ${amount ? money(amount) : 'via UPI'}` : `Confirm ${action}`} <ArrowUpRight size={16} />
              </button>
            </form>
            <div className="auth-disclaimer"><ShieldCheck size={14} /> Simulation only. Balance updates in your demo ledger; no real bank money moves.</div>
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
              <button className="btn btn-secondary" disabled={busy} onClick={() => setConfirmTransfer(false)}>Go back</button>
              <button className="btn btn-primary" disabled={busy} onClick={() => void executeAction()}>
                {busy ? 'Processing…' : 'Confirm transfer'}
              </button>
            </div>
            <div className="auth-disclaimer"><ShieldCheck size={14} /> Educational simulation only. No real funds move.</div>
          </section>
        </div>
      )}

      <SumvioChatbot
        liveAccounts={accounts}
        liveTransactions={transactions}
        onTriggerAction={act => setAction(act)}
      />
    </div>
  );
}

function ProtectedDashboard() {
  return localStorage.getItem('sumvio_token') ? <Dashboard /> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/support" element={<CustomerCarePage />} />
      <Route path="/dashboard" element={<ProtectedDashboard />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}