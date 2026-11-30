import { Link } from 'react-router-dom';
import './Landing.css';

export default function LegalPage({ type }) {
  const title = type === 'privacy' ? 'Privacy Policy' : 'Terms of Service';

  return (
    <div className="landing legal-page">
      <header className="landing-header">
        <div className="landing-shell landing-nav">
          <Link className="landing-brand" to="/" aria-label="JobTracker home">
            <img className="landing-brand-logo" src="/logo.svg" alt="" />
            <span>JobTracker</span>
          </Link>
          <Link className="landing-text-link" to="/">Back to home</Link>
        </div>
      </header>
      <main className="landing-shell legal-content">
        <h1>{title}</h1>
        <p>This page is being prepared. Please check back before using JobTracker for anything beyond evaluating the application.</p>
        <Link className="landing-button" to="/">Return to home</Link>
      </main>
    </div>
  );
}
