import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, CircleHelp, Eye, EyeOff, Landmark, ShieldCheck } from 'lucide-react';
import { User, request, Brand, Field, Notice } from './shared';
export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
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
        sessionStorage.setItem('sumvio_token', result.accessToken);
        sessionStorage.setItem('sumvio_user', JSON.stringify(result.user));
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
          <h1>
            Banking tools,
            <br />
            <span>made clearer.</span>
          </h1>
          <p>Explore account management and transaction flows in a safe educational simulation.</p>
        </div>
        <div className="auth-aside-foot">SUMVIO · SMART DIGITAL FINANCE</div>
      </div>
      <main className="auth-main">
        <div className="auth-card">
          <Link to="/" className="back-link">
            ← Back to home
          </Link>
          <div className="auth-icon">
            <Landmark />
          </div>
          <h2>{isRegister ? 'Create your account' : 'Welcome back'}</h2>
          <p>
            {isRegister
              ? 'Use synthetic details only. Choose 8+ characters with uppercase, lowercase, number and symbol.'
              : 'Sign in to continue to your dashboard.'}
          </p>
          {error && <Notice>{error}</Notice>}
          <form onSubmit={submit}>
            {isRegister && (
              <Field
                label="Full name"
                placeholder="Enter your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                minLength={2}
              />
            )}
            <Field
              label="Email address"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            {isRegister && (
              <Field
                label="Phone (optional)"
                placeholder="Phone number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            )}
            <label className="field">
              <span>Password</span>
              <div className="password-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={isRegister ? 8 : 1}
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
            <button className="btn btn-primary btn-full" disabled={busy}>
              {busy ? 'Please wait…' : isRegister ? 'Create account' : 'Log in'} <ArrowUpRight size={17} />
            </button>
          </form>
          {!isRegister && (
            <Link className="btn btn-primary btn-full" to="/open-account" state={{ origin: 'login' }}>
              Open New Account <ArrowUpRight size={17} />
            </Link>
          )}
          {isRegister && (
            <div className="auth-switch">
              Already have an account? <Link to="/login">Log in</Link>
            </div>
          )}
          <div className="auth-disclaimer">
            <CircleHelp size={15} /> Need help?{' '}
            <Link to="/support" style={{ textDecoration: 'underline', fontWeight: 600 }}>
              Contact Customer Care
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
