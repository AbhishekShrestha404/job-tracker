import { Link } from 'react-router-dom';
import './AuthLayout.css';

const stories = {
    login: {
        heading: 'Less searching through spreadsheets. More moving forward.',
        description: 'Keep applications, deadlines, and notes in one clear workspace.',
    },
    register: {
        heading: 'Make room for your next move.',
        description: 'Start with one opportunity. Keep the whole search in view as it grows.',
    },
};

function StoryPreview({ variant }) {
    if (variant === 'register') {
        return (
            <div className="auth-story-preview auth-story-steps" aria-hidden="true">
                <div className="auth-story-preview-heading"><span>Start in three steps</span><span>YOUR WORKSPACE</span></div>
                <div className="auth-story-step"><span>01</span><div><strong>Save an opportunity</strong><small>Keep the role and job link together.</small></div></div>
                <div className="auth-story-step"><span>02</span><div><strong>Follow its progress</strong><small>Move the card when things change.</small></div></div>
                <div className="auth-story-step"><span>03</span><div><strong>Stay on top of details</strong><small>Return to notes and deadlines.</small></div></div>
            </div>
        );
    }

    return (
        <div className="auth-story-preview" aria-hidden="true">
            <div className="auth-story-preview-heading"><span>My applications</span><span>EXAMPLE BOARD</span></div>
            <div className="auth-story-preview-row"><span className="auth-story-dot saved" /><div><strong>Product Designer</strong><small>Saved for later</small></div><span>Wishlist</span></div>
            <div className="auth-story-preview-row"><span className="auth-story-dot applied" /><div><strong>Frontend Engineer</strong><small>Due in 3 days</small></div><span>Applied</span></div>
            <div className="auth-story-preview-row"><span className="auth-story-dot interview" /><div><strong>Design Engineer</strong><small>Notes added</small></div><span>Interview</span></div>
        </div>
    );
}

export default function AuthLayout({ title, description, variant, children }) {
    const story = stories[variant];

    return (
        <div className={`auth-layout auth-layout-${variant}`}>
            <aside className="auth-story" aria-label="About JobTracker">
                <Link className="auth-brand" to="/" aria-label="JobTracker home"><img src="/logo.svg" alt="" /><span>JobTracker</span></Link>
                <div className="auth-story-content">
                    <p className="auth-story-label">The job search, organized</p>
                    <h2>{story.heading}</h2>
                    <p>{story.description}</p>
                    <StoryPreview variant={variant} />
                </div>
                <p className="auth-story-foot">Every opportunity has its place.</p>
            </aside>
            <main className="auth-main">
                <Link className="auth-mobile-brand" to="/" aria-label="JobTracker home"><img src="/logo.svg" alt="" /><span>JobTracker</span></Link>
                <div className="auth-panel">
                    <div className="auth-heading"><h1>{title}</h1><p>{description}</p></div>
                    {children}
                </div>
            </main>
        </div>
    );
}
