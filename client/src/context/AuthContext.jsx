import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    // Sessions live in an httpOnly cookie; the browser never reads the token.
    useEffect(() => {
        localStorage.removeItem('token');
        api
            .get('/auth/me')
            .then((res) => setUser(res.data.user))
            .catch(() => setUser(null))
            .finally(() => setLoading(false));
    }, []);

    const handleAuth = (data) => {
        setUser(data.user);
    };

    const login = async (email, password, turnstileToken) => {
        const { data } = await api.post('/auth/login', { email, password, turnstileToken });
        handleAuth(data);
    };

    const register = async (name, email, password, turnstileToken) => {
        const { data } = await api.post('/auth/register', { name, email, password, turnstileToken });
        return data;
    };

    const verifyRegistration = async (email, code) => {
        const { data } = await api.post('/auth/register/verify', { email, code });
        handleAuth(data);
    };

    const googleLogin = async (credential, turnstileToken) => {
        const { data } = await api.post('/auth/google', { credential, turnstileToken });
        handleAuth(data);
    };

    const refreshUser = useCallback(async () => {
        const { data } = await api.get('/auth/me');
        setUser(data.user);
    }, []);

    const logout = async () => {
        await api.post('/auth/logout');
        setUser(null);
    };

    const updateProfile = async (name) => {
        const { data } = await api.patch('/auth/me', { name });
        setUser(data.user);
    };

    const updateAvatar = async (file) => {
        const form = new FormData(); form.append('picture', file);
        const { data } = await api.post('/auth/avatar', form);
        setUser(data.user);
    };
    const deleteAvatar = async () => {
        const { data } = await api.delete('/auth/avatar');
        setUser(data.user);
    };

    const changePassword = async (currentPassword, newPassword) => {
        const { data } = await api.patch('/auth/password', { currentPassword, newPassword });
        setUser(data.user);
    };

    const deleteAccount = async (proof) => {
        await api.delete('/auth/me', { data: proof });
        setUser(null);
    };

    return (
        <AuthContext.Provider value={{ user, loading, login, register, verifyRegistration, googleLogin, refreshUser, logout, updateProfile, updateAvatar, deleteAvatar, changePassword, deleteAccount }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);
