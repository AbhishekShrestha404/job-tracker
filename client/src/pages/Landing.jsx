import { useState } from 'react';
import { Link } from 'react-router-dom';
import './Landing.css';

const features = [
  {
    title: 'One place for every application',
    description: 'Keep roles, companies, links, locations, salary details, and notes together.',
    symbol: '▣',
  },
  {
    title: 'See your progress',
    description: 'Follow each opportunity across a visual board and move cards as things change.',
    symbol: '↗',
  },
  {
    title: 'Keep details close',
    description: 'Save the job posting and your notes so you can pick up where you left off.',
    symbol: '≡',
  },
  {
    title: 'Work your way',
    description: 'Move an application between stages whenever your hiring process calls for it.',
    symbol: '⇄',
  },
  {
    title: 'Watch your deadlines',
    description: 'Spot upcoming and overdue application deadlines on the board.',
    symbol: '◷',
  },
  {
    title: 'Your own workspace',
    description: 'Sign in to view and manage the applications saved to your account.',
    symbol: '◉',
  },
];

const previewColumns = [
  { name: 'Wishlist', cards: [{ role: 'Product Designer', company: 'Northstar Studio', tag: 'Save for later' }] },
  { name: 'Applied', cards: [{ role: 'Frontend Engineer', company: 'Fieldwork', tag: 'Due in 3 days' }, { role: 'UX Researcher', company: 'Open Canvas', tag: 'Notes added' }] },
  { name: 'Interview', cards: [{ role: 'Design Engineer', company: 'Common Ground', tag: 'In progress' }] },
];
const copyrightYear = new Date().getFullYear();

function Brand() {
  return (
    <Link className="landing-brand" to="/" aria-label="JobTracker home">
      <img className="landing-brand-logo" src="/logo.svg" alt="" />
      <span>JobTracker</span>
    </Link>
  );
}

export default function Landing() {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-shell landing-nav">
          <Brand />
          <button
            className="landing-menu-toggle"
            type="button"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-controls="landing-navigation"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span /><span /><span />
          </button>
          <nav id="landing-navigation" className={`landing-links${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
            <a href="#features" onClick={closeMenu}>Features</a>
            <a href="#how-it-works" onClick={closeMenu}>How it works</a>
            <span className="landing-nav-spacer" />
            <Link to="/login" onClick={closeMenu}>Log in</Link>
            <Link className="landing-button landing-button-small" to="/register" onClick={closeMenu}>Get started</Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="landing-hero landing-shell" aria-labelledby="hero-title">
          <div className="landing-hero-copy">
            <p className="landing-overline">The job search, organized</p>
            <h1 id="hero-title">Your next career move starts here.</h1>
            <p className="landing-lede">Organize applications, follow your progress, and keep the details that matter in one place.</p>
            <div className="landing-hero-actions">
              <Link className="landing-button" to="/register">Get started for free</Link>
              <a className="landing-text-link" href="#features">Explore features <span aria-hidden="true">↓</span></a>
            </div>
            <p className="landing-hero-note">From the first saved role to the final decision.</p>
          </div>

          <div className="landing-preview-wrap">
            <div className="landing-preview" role="img" aria-label="Sample JobTracker board with applications in Wishlist, Applied, and Interview columns">
              <div className="landing-preview-top">
                <span className="landing-preview-dots" aria-hidden="true"><i /><i /><i /></span>
                <span>My applications</span>
                <span className="landing-preview-add" aria-hidden="true">＋</span>
              </div>
              <div className="landing-preview-board">
                {previewColumns.map((column) => (
                  <div className="landing-preview-column" key={column.name}>
                    <div className="landing-preview-column-head"><span>{column.name}</span><span>{column.cards.length}</span></div>
                    {column.cards.map((card) => (
                      <div className="landing-preview-card" key={card.role}>
                        <strong>{card.role}</strong>
                        <span>{card.company}</span>
                        <small>{card.tag}</small>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <span className="landing-preview-caption">An example of your workspace</span>
          </div>
        </section>

        <section className="landing-section landing-features" id="features" aria-labelledby="features-title">
          <div className="landing-shell">
            <div className="landing-section-heading">
              <h2 id="features-title">Keep the whole search in view.</h2>
              <p>All the small details add up. Give each opportunity a place on the board.</p>
            </div>
            <div className="landing-feature-grid">
              {features.map((feature) => (
                <article className="landing-feature" key={feature.title}>
                  <span className="landing-feature-symbol" aria-hidden="true">{feature.symbol}</span>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-benefits landing-shell" aria-labelledby="benefits-title">
          <div className="landing-benefit-intro">
            <p className="landing-overline">Less to keep in your head</p>
            <h2 id="benefits-title">Know where things stand, without another spreadsheet.</h2>
          </div>
          <div className="landing-benefit-list">
            <p><span aria-hidden="true">✓</span> Find the status of any application at a glance.</p>
            <p><span aria-hidden="true">✓</span> Keep deadlines and notes with the role they belong to.</p>
            <p><span aria-hidden="true">✓</span> Stay organized as the hiring process changes.</p>
          </div>
        </section>

        <section className="landing-section landing-steps" id="how-it-works" aria-labelledby="steps-title">
          <div className="landing-shell">
            <div className="landing-section-heading">
              <h2 id="steps-title">A simple way to keep moving.</h2>
              <p>Start with one application. Keep the board current as your search grows.</p>
            </div>
            <ol className="landing-step-list">
              <li><span>1</span><div><h3>Add an application</h3><p>Save the role, company, posting link, and details you want to remember.</p></div></li>
              <li><span>2</span><div><h3>Track its progress</h3><p>Move the card when you apply, interview, or hear back.</p></div></li>
              <li><span>3</span><div><h3>Stay on top of what is next</h3><p>Return to your board to check deadlines and keep notes up to date.</p></div></li>
            </ol>
          </div>
        </section>

        <section className="landing-final" aria-labelledby="final-title">
          <div className="landing-shell landing-final-inner">
            <div><h2 id="final-title">A better way to manage your job search.</h2><p>Bring your applications together and make the next step easier to see.</p></div>
            <Link className="landing-button landing-button-light" to="/register">Get started for free</Link>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-shell landing-footer-inner">
          <div><Brand /><p>Your applications, all in one view.</p></div>
          <nav aria-label="Footer navigation">
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
          </nav>
        </div>
        <div className="landing-shell landing-footer-bottom">© {copyrightYear} JobTracker</div>
      </footer>
    </div>
  );
}
