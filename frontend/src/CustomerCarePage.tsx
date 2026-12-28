import { Link } from 'react-router-dom';
import { ArrowUpRight, CircleHelp } from 'lucide-react';
import { User, Brand, SumvioChatbot, SupportForm } from './shared';
export default function CustomerCarePage() {
  const token = sessionStorage.getItem('sumvio_token');
  const savedUser = sessionStorage.getItem('sumvio_user');
  const user: User | null = savedUser ? JSON.parse(savedUser) : null;
  const isLoggedIn = Boolean(token);

  return (
    <main className="landing">
      <nav className="landing-nav">
        <Brand />
        <div className="landing-actions">
          {isLoggedIn ? (
            <Link to="/dashboard" className="btn btn-primary btn-sm">
              Back to Dashboard <ArrowUpRight size={16} />
            </Link>
          ) : (
            <>
              <Link to="/" className="text-link">
                Home
              </Link>
              <Link to="/login" className="btn btn-primary btn-sm">
                Log in <ArrowUpRight size={16} />
              </Link>
            </>
          )}
        </div>
      </nav>

      <section style={{ maxWidth: '720px', margin: '30px auto', padding: '0 20px' }}>
        <div className="panel" style={{ padding: '28px' }}>
          <div className="eyebrow">
            <CircleHelp size={15} /> SUMVIO CUSTOMER CARE
          </div>
          <h1 style={{ fontSize: '1.8rem', marginBottom: '6px' }}>How can we help you?</h1>
          <p style={{ color: 'var(--muted)', marginBottom: '20px', fontSize: '0.92rem' }}>
            Describe your simulation issue. Leave out personal details and credentials.
          </p>

          <SupportForm defaultUser={user} />
        </div>
      </section>
      <SumvioChatbot />
    </main>
  );
}
