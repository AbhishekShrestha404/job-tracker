import { Link } from 'react-router-dom';
import './Landing.css';
import './LegalPage.css';

const lastUpdated = '30 November 2026';

function PrivacyContent() {
  return (
    <>
      <section id="privacy-overview">
        <h2>What this policy covers</h2>
        <p>This policy explains how JobTracker handles information when you visit the site, create an account, and track job applications. JobTracker is a personal application organizer; it does not submit applications to employers for you.</p>
        <p className="legal-review-note">Before this policy is finalized, the service operator must add a name, contact address, and a confirmed retention schedule.</p>
      </section>
      <section id="privacy-data">
        <h2>Information we collect</h2>
        <ul>
          <li><strong>Account information:</strong> your name and email address. Your password is stored as a hash, rather than as readable text.</li>
          <li><strong>Application information:</strong> the roles, companies, links, locations, salary details, statuses, deadlines, and notes you choose to save.</li>
          <li><strong>Technical information:</strong> the server and hosting providers may process request details such as IP address, browser information, and error or access logs when you use the service.</li>
        </ul>
      </section>
      <section id="privacy-use">
        <h2>How we use information</h2>
        <p>JobTracker uses your information to create and secure your account, show and update your application board, respond to requests about the service, troubleshoot problems, and protect the service from misuse. The current application does not contain advertising or analytics integrations.</p>
      </section>
      <section id="privacy-storage">
        <h2>Storage and service providers</h2>
        <p>Application and account records are stored in MongoDB. The project currently uses Vercel for the website and Render for the API, with MongoDB Atlas as its database host. These providers may process information needed to deliver and operate the service. JobTracker does not send your application records to employers or job boards.</p>
        <p>Provider infrastructure may process data in countries other than your own. The operator needs to confirm the configured hosting regions and any applicable transfer details before this policy is finalized.</p>
      </section>
      <section id="privacy-device">
        <h2>Sign-in storage on your device</h2>
        <p>After you log in, JobTracker saves a sign-in token in your browser’s local storage so you can stay signed in. The token is set to expire after seven days. Logging out removes the token from that browser. The current application code does not set advertising or analytics cookies.</p>
      </section>
      <section id="privacy-retention">
        <h2>How long information is kept</h2>
        <p>Application records remain in your account until you delete them. JobTracker does not currently offer an in-app way to delete your whole account, and the project has not yet set a fixed account or provider-log retention period. Those periods and an account deletion contact must be confirmed before this policy is finalized.</p>
      </section>
      <section id="privacy-choices">
        <h2>Your choices and requests</h2>
        <p>You can edit or delete individual application records in your workspace and log out at any time. Depending on the law that applies to you, you may also be able to request access to, correction of, or deletion of your personal information. The service operator’s contact details will be added here before publication so you can make those requests.</p>
      </section>
      <section id="privacy-security">
        <h2>Security</h2>
        <p>Passwords are hashed before storage, and the API checks account ownership before returning or changing application records. No online service can guarantee absolute security. Use a unique password and keep your account credentials private.</p>
      </section>
      <section id="privacy-updates">
        <h2>Changes to this policy</h2>
        <p>If JobTracker changes how it handles information, this page will be updated with a new date. Material changes should be communicated before they take effect where required.</p>
      </section>
      <section id="privacy-contact">
        <h2>Contact</h2>
        <p>Service operator and privacy contact: to be confirmed before publication.</p>
      </section>
    </>
  );
}

function TermsContent() {
  return (
    <>
      <section id="terms-service">
        <h2>The service</h2>
        <p>JobTracker helps you organize and track your own job applications. It provides a personal board for saving job details, notes, and deadlines. It does not apply for jobs, contact employers, verify job listings, or promise an interview or offer.</p>
        <p className="legal-review-note">These terms are a draft. The service operator’s identity, contact details, and governing jurisdiction must be confirmed before publication.</p>
      </section>
      <section id="terms-account">
        <h2>Your account</h2>
        <p>Provide accurate account information, keep your password private, and tell the operator if you believe someone else has accessed your account. You are responsible for activity carried out through your account unless applicable law says otherwise.</p>
      </section>
      <section id="terms-content">
        <h2>Your application records</h2>
        <p>You remain responsible for the information you add to JobTracker. You may save details and notes only when you have the right to do so. You give JobTracker permission to store, display, and process those records solely to provide the service to you. You can edit or delete individual records from your workspace.</p>
      </section>
      <section id="terms-use">
        <h2>Acceptable use</h2>
        <p>Do not use JobTracker to break the law, access another person’s account or records, interfere with the service, or upload malicious content. The operator may restrict access when reasonably necessary to protect the service or other users, subject to applicable law.</p>
      </section>
      <section id="terms-links">
        <h2>External job postings</h2>
        <p>Links you save may lead to websites run by employers or job boards. Those sites are independent of JobTracker and have their own content and terms. Check the original posting for current details and deadlines.</p>
      </section>
      <section id="terms-availability">
        <h2>Availability and changes</h2>
        <p>JobTracker may need maintenance or experience interruptions. Features may change as the product develops. When a change materially affects your use of the service or your saved records, the operator should provide reasonable notice where possible.</p>
      </section>
      <section id="terms-rights">
        <h2>Your legal rights</h2>
        <p>Nothing in these terms removes rights or protections that cannot be excluded under the law that applies to you. The operator should confirm the governing jurisdiction and any additional service terms before these terms become final.</p>
      </section>
      <section id="terms-updates">
        <h2>Updates and questions</h2>
        <p>These terms may be updated as JobTracker changes. The date at the top of this page will show the latest revision. Contact details for questions or account requests will be added before publication.</p>
      </section>
      <section id="terms-contact">
        <h2>Contact and governing law</h2>
        <p>Service operator, contact details, and governing jurisdiction: to be confirmed before publication.</p>
      </section>
    </>
  );
}

export default function LegalPage({ type }) {
  const isPrivacy = type === 'privacy';
  const title = isPrivacy ? 'Privacy Policy' : 'Terms of Service';
  const sections = isPrivacy
    ? [['privacy-overview', 'Overview'], ['privacy-data', 'Information collected'], ['privacy-use', 'How it is used'], ['privacy-storage', 'Storage and providers'], ['privacy-device', 'On your device'], ['privacy-retention', 'Retention'], ['privacy-choices', 'Your choices'], ['privacy-security', 'Security'], ['privacy-updates', 'Updates'], ['privacy-contact', 'Contact']]
    : [['terms-service', 'The service'], ['terms-account', 'Your account'], ['terms-content', 'Your records'], ['terms-use', 'Acceptable use'], ['terms-links', 'External links'], ['terms-availability', 'Availability'], ['terms-rights', 'Your rights'], ['terms-updates', 'Updates'], ['terms-contact', 'Contact and law']];

  return (
    <div className="landing legal-page">
      <header className="landing-header">
        <div className="landing-shell landing-nav">
          <Link className="landing-brand" to="/" aria-label="JobTracker home"><img className="landing-brand-logo" src="/logo.svg" alt="" /><span>JobTracker</span></Link>
          <Link className="landing-text-link" to="/">Back to home</Link>
        </div>
      </header>
      <main className="landing-shell legal-content">
        <div className="legal-intro">
          <p className="landing-overline">JobTracker / Legal</p>
          <h1>{title}</h1>
          <p className="legal-date">Draft for review · Last updated {lastUpdated}</p>
          <p className="legal-summary">{isPrivacy ? 'How JobTracker handles the information you use to manage your job search.' : 'The ground rules for using JobTracker to organize your applications.'}</p>
        </div>
        <div className="legal-grid">
          <nav className="legal-toc" aria-label={`${title} sections`}><h2>On this page</h2>{sections.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}</nav>
          <div className="legal-copy">{isPrivacy ? <PrivacyContent /> : <TermsContent />}</div>
        </div>
        <div className="legal-end"><Link to={isPrivacy ? '/terms' : '/privacy'}>{isPrivacy ? 'Read the Terms of Service' : 'Read the Privacy Policy'}</Link><Link to="/">Return to home</Link></div>
      </main>
    </div>
  );
}
