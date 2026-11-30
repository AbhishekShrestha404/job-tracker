import { useAuth } from '../context/AuthContext';

export default function Navbar() {
    const { user, logout } = useAuth();

    return (
        <header className="navbar">
            <div className="navbar-brand"><img src="/logo.svg" alt="" /><h1>JobTracker</h1></div>
            <div>
                <span>{user?.name}</span>
                <button onClick={logout}>Log out</button>
            </div>
        </header>
    );
}
