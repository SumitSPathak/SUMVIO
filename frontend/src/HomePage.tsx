import { Link } from 'react-router-dom';
import { Activity, ArrowLeftRight, ArrowUpRight, ShieldCheck, Wallet } from 'lucide-react';
import { Brand, SumvioChatbot } from './shared';
export default function HomePage() {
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
          <Link to="/login" className="text-link">
            Log in
          </Link>
          <Link to="/open-account" state={{ origin: 'home' }} className="btn btn-primary btn-sm">
            Get started <ArrowUpRight size={16} />
          </Link>
        </div>
      </nav>
      <section className="hero">
        <div className="eyebrow">
          <Activity size={15} /> A smarter way to explore digital finance
        </div>
        <h1>
          Your Money.
          <br />
          <span>Your Future.</span>
        </h1>
        <p className="hero-copy">
          A clearer view of your accounts. Thoughtful tools for everyday money management, built around you.
        </p>
        <div className="hero-actions">
          <Link to="/open-account" state={{ origin: 'home' }} className="btn btn-primary">
            Open New Account <ArrowUpRight size={17} />
          </Link>
          <Link className="text-link" to="/support">
            Contact Customer Care
          </Link>
        </div>
        <div className="hero-note">
          <ShieldCheck size={16} /> An educational banking simulation for learning and demonstration.
        </div>
        <div className="landing-preview">
          <div className="preview-top">
            <span className="window-dots">● ● ●</span>
            <span>SUMVIO / ACCOUNT OVERVIEW</span>
          </div>
          <div className="preview-cards">
            <div className="preview-balance">
              <small>LEARNING LAB</small>
              <strong>11 account types</strong>
              <span>Practice with simulated INR</span>
            </div>
            <div className="preview-side">
              <Wallet />
              <small>YOUR ACCOUNTS</small>
              <b>Everyday banking</b>
              <span>Simple. Clear. In control.</span>
            </div>
          </div>
        </div>
      </section>
      <section className="features" id="features">
        <div className="eyebrow">BUILT FOR CLARITY</div>
        <h2>
          Money management,
          <br />
          without the noise.
        </h2>
        <div className="feature-grid">
          <article>
            <Wallet />
            <h3>One clear view</h3>
            <p>Bring account activity and balances into one simple overview.</p>
          </article>
          <article>
            <ArrowLeftRight />
            <h3>Simple transfers &amp; UPI</h3>
            <p>Explore internal transfers and dummy UPI payments with instant receipts.</p>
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
          <b>Built as a simulation.</b> SUMVIO is an educational software project. It is not a licensed bank,
          does not hold deposits, and does not process real payments or move real money.
        </p>
      </section>
      <footer>
        <span>Developed by Sumit Pathak</span>
        <Brand />
        <span>
          <Link to="/support" style={{ textDecoration: 'underline', marginRight: '12px' }}>
            Customer Care
          </Link>
          © {new Date().getFullYear()} SUMVIO
        </span>
      </footer>
      <SumvioChatbot />
    </main>
  );
}
