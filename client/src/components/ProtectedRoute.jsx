import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children }) {
    const { user, loading } = useAuth();

    if (loading) return <p className="center" role="status">Connecting to your workspace… The server may take a moment to wake up.</p>;
    return user ? children : <Navigate to="/login" replace />;
}
