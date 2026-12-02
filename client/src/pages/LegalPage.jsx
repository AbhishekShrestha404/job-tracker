import { Link } from 'react-router-dom';
import './Landing.css';
import './LegalPage.css';

const updatedAt = '1 December 2026';
const contactEmail = 'abhishekpatrabansha@gmail.com';

const privacySections = [
  ['privacy-overview', 'Overview'],
  ['privacy-data', 'Information collected'],
  ['privacy-use', 'How it is used'],
  ['privacy-providers', 'Providers and logs'],
  ['privacy-session', 'Sign-in storage'],
  ['privacy-retention', 'Retention and deletion'],
  ['privacy-choices', 'Your choices'],
  ['privacy-security', 'Security'],
  ['privacy-contact', 'Contact and updates'],
];

const termsSections = [
  ['terms-service', 'The service'],
  ['terms-account', 'Your account'],
  ['terms-content', 'Your records'],
  ['terms-use', 'Acceptable use'],
  ['terms-links', 'External sites'],
  ['terms-availability', 'Availability'],
  ['terms-law', 'Governing law'],
  ['terms-contact', 'Contact and updates'],
];

function ContactLink() {
  return <a href={`mailto:${contactEmail}`}>{contactEmail}</a>;
}

function PrivacyContent() {
  return (
    <>
      <section id="privacy-overview">
        <h2>Overview</h2>
        <p>JobTracker is operated by Abhishek Patrabansha Shrestha, an independent developer based in Nepal. This policy explains how JobTracker handles information when you use its website and personal job application tracker.</p>
      </section>
      <section id="privacy-data">
        <h2>Information collected</h2>
        <ul>
          <li><strong>Account details:</strong> the name and email address you provide, email verification status, AI access suspension status, plus an optional profile picture. During manual signup, a pending name, email, password hash, and verification code hash are kept briefly until verification or expiry. Uploaded pictures are stored in the account database. For password accounts, the server stores a password hash rather than the password. For Google sign in, it stores your Google account identifier and profile photo URL.</li>
          <li><strong>Application records:</strong> roles, companies, job links, statuses, locations, deadlines, salary details, notes, and record timestamps that you save or that the app creates.</li>
          <li><strong>Documents and AI records:</strong> resumes you upload, text extracted from them, saved cover letters, earlier letter revisions, job and writing preferences, and AI policy acceptance time and version. The service also records AI request status, token counts, duration, and credit transactions.</li>
          <li><strong>Technical data:</strong> the API logs request method, path, response status, and timing. It uses IP addresses to limit repeated login and registration attempts and stores a keyed hash of the IP for short-lived AI rate limits. Hosting providers may also receive request metadata and keep infrastructure logs.</li>
        </ul>
      </section>
      <section id="privacy-use">
        <h2>How information is used</h2>
        <p>We use account details to register and authenticate you. We use application records to display your board. Uploaded resume files are stored privately in MongoDB; extracted text is cached there for later cover letter requests. We use AI usage and credit records to enforce limits, troubleshoot failures, and prevent duplicate charges. Technical data helps run and protect the service.</p>
      </section>
      <section id="privacy-providers">
        <h2>Service providers and external sites</h2>
        <p>JobTracker stores account and application records in MongoDB Atlas and uses external providers to host the website and API. If you choose Google sign-in, Google handles that authentication. Verification emails are sent through Resend, which receives your email address. Password recovery emails are sent through a separate email provider. When bot protection is enabled, Cloudflare Turnstile processes the challenge token and IP address for sign-in and registration. These providers process data needed to deliver the service, potentially outside Nepal. JobTracker does not submit your application records to employers or job boards. If you open a job posting link, you leave JobTracker and that site handles your visit under its own policies.</p>
        <p>When you request AI writing, the server sends the text from your selected resume, any professional facts you add, job and company details, and writing preferences to Google Gemini. A revision also sends the current draft and instructions. Resume text may contain your name, contact information, and other personal data. On Google's unpaid API tier, do not submit real personal, sensitive, or confidential information; use fictional test data only. Google may use submitted content and responses to improve its products, and human reviewers may process them. Google controls its own processing and retention; deleting a file here cannot erase copies already processed by Google. See <a href="https://aistudio.google.com/docs/terms" target="_blank" rel="noreferrer">Gemini API terms</a> and <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google's privacy policy</a>.</p>
      </section>
      <section id="privacy-session">
        <h2>Sign-in storage</h2>
        <p>JobTracker supports email and password sign-in and, when configured, Google sign-in. It stores a seven-day session token in a secure, HTTP-only browser cookie. Logging out removes the cookie. Changing or resetting a password invalidates earlier sessions. The app does not set analytics or advertising cookies.</p>
      </section>
      <section id="privacy-retention">
        <h2>Retention and deletion</h2>
        <p>Account, application, resume, cover letter, version, and AI usage records have no automatic expiry. Deleting a resume removes its original file and cached extracted text from the primary database. Deleting a letter removes its versions; deleting an application removes its letters and versions; deleting your account removes these records and associated credit and usage records from the primary database. Used credits are not restored when you delete content. Hosting logs, backups, and Google processing may have separate retention periods.</p>
      </section>
      <section id="privacy-choices">
        <h2>Your choices</h2>
        <p>You can edit or delete individual applications and cover letters, manage and download resumes, download or copy saved cover letters, update your name, change your password if you have a password account, delete your account, and sign out. For access to or export of other account data, contact us by email. These requests currently require manual handling. Any rights available to you under applicable law remain unaffected.</p>
      </section>
      <section id="privacy-security">
        <h2>Security</h2>
        <p>Passwords are hashed with bcrypt, and application API requests require a signed token. The API scopes individual application reads and changes to the signed-in account. No online service can guarantee absolute security. Use a unique password and protect access to your browser and device.</p>
      </section>
      <section id="privacy-contact">
        <h2>Contact and updates</h2>
        <p>For privacy questions or requests, email Abhishek Patrabansha Shrestha at <ContactLink />. We will update this page and its date when our data practices change.</p>
      </section>
    </>
  );
}

function TermsContent() {
  return (
    <>
      <section id="terms-service">
        <h2>The service</h2>
        <p>JobTracker is a personal job application tracker operated by Abhishek Patrabansha Shrestha, an independent developer based in Nepal. It helps you save and organize application details and, when available, draft cover letters with Google Gemini. It does not apply for jobs, contact employers, verify postings, or guarantee an interview or offer.</p>
      </section>
      <section id="terms-account">
        <h2>Your account</h2>
        <p>Provide accurate registration details and keep your password private. Contact us if you believe someone else has accessed your account. JobTracker supports email and password sign-in and, when configured, Google sign-in.</p>
      </section>
      <section id="terms-content">
        <h2>Your records</h2>
        <p>You are responsible for the information you add and for reviewing and editing any AI-generated letter before use. AI drafts may be inaccurate, incomplete, or unsuitable for a specific employer. Do not submit claims about qualifications or experience you cannot verify. You keep any rights you have in your content and allow JobTracker to store and display it to provide the service.</p>
      </section>
      <section id="terms-use">
        <h2>Acceptable use</h2>
        <p>Do not use JobTracker unlawfully, try to access another person’s account or records, interfere with the service, or submit malicious content.</p>
      </section>
      <section id="terms-links">
        <h2>External job sites</h2>
        <p>Job links you save may open websites run by employers or job boards. Those sites are independent of JobTracker. Check the original site for current job details and its own terms and privacy practices.</p>
      </section>
      <section id="terms-availability">
        <h2>Availability and changes</h2>
        <p>JobTracker may be unavailable during maintenance or service interruptions. AI writing has monthly credits and request limits shown in the app; successful generation and regeneration consume credits, while manual edits, restoration, copying, and downloads do not. Credits have no cash value, and free AI availability is not guaranteed. The AI feature may be disabled while saved letters remain accessible. Nothing in these terms limits rights that cannot be limited under applicable law.</p>
      </section>
      <section id="terms-law">
        <h2>Governing law and jurisdiction</h2>
        <p>These terms are governed by the laws of Nepal. Courts in Kathmandu, Nepal will have jurisdiction over disputes arising from these terms, subject to any non-waivable rights or jurisdiction rules that apply to you.</p>
      </section>
      <section id="terms-contact">
        <h2>Contact and updates</h2>
        <p>For questions about JobTracker or these terms, email Abhishek Patrabansha Shrestha at <ContactLink />. We will update this page and its date when the terms change.</p>
      </section>
    </>
  );
}

export default function LegalPage({ type }) {
  const isPrivacy = type === 'privacy';
  const title = isPrivacy ? 'Privacy Policy' : 'Terms of Service';
  const sections = isPrivacy ? privacySections : termsSections;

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
          <p className="legal-date">Last updated {updatedAt}</p>
          <p className="legal-summary">{isPrivacy ? 'How JobTracker handles information used to manage your job search.' : 'The terms for using JobTracker to organize your applications.'}</p>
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
