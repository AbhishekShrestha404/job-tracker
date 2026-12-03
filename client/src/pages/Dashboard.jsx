import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../api/client';
import Navbar from '../components/Navbar';
import Board from '../components/Board';
import ApplicationForm from '../components/ApplicationForm';
import ApplicationDetails from '../components/ApplicationDetails';
import CoverLetterWorkspace from '../components/CoverLetterWorkspace';
import { COLUMNS } from '../constants';

const groupByStatus = (apps) => {
    const grouped = Object.fromEntries(COLUMNS.map((c) => [c.id, []]));
    apps.forEach((a) => grouped[a.status]?.push(a));
    Object.values(grouped).forEach((list) =>
        list.sort((a, b) => a.position - b.position)
    );
    return grouped;
};

export default function Dashboard() {
    const location = useLocation();
    const navigate = useNavigate();
    const linkedApplicationId = useRef(location.state?.applicationId);
    const [columns, setColumns] = useState(() => groupByStatus([]));
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    // null = modal closed, {} = adding new, application object = editing
    const [editing, setEditing] = useState(null);
    const [selected, setSelected] = useState(null);
    const [coverLetterApplication, setCoverLetterApplication] = useState(null);
    const [aiEnabled, setAIEnabled] = useState(false);
    const [search, setSearch] = useState('');

    const query = search.trim().toLowerCase();
    const totalApplications = Object.values(columns).reduce((total, list) => total + list.length, 0);

    const visibleColumns = useMemo(() => {
        if (!query) return columns;
        return Object.fromEntries(
            Object.entries(columns).map(([status, list]) => [
                status,
                list.filter((a) =>
                    [a.company, a.role, a.location, a.notes]
                        .filter(Boolean)
                        .some((field) => field.toLowerCase().includes(query))
                ),
            ])
        );
    }, [columns, query]);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get('/applications');
            setColumns(groupByStatus(data.applications));
            if (linkedApplicationId.current) {
                const application = data.applications.find((item) => item._id === linkedApplicationId.current);
                if (application) setSelected(application);
                linkedApplicationId.current = null;
                navigate('/app', { replace: true, state: null });
            }
            setError('');
        } catch {
            setError('Could not load applications. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    }, [navigate]);

    useEffect(() => {
        load();
        api.get('/ai/access').then(({ data }) => setAIEnabled(data.enabled === true)).catch(() => setAIEnabled(false));
    }, [load]);

    // Throws on failure so the form can show the server's message
    const handleSave = async (data) => {
        let response;
        if (editing?._id) {
            response = await api.patch(`/applications/${editing._id}`, data);
        } else {
            response = await api.post('/applications', data);
        }
        setEditing(null);
        await load();
        setSelected(response.data.application);
        setNotice('Application saved.');
    };

    const handleDelete = async (app) => {
        if (!window.confirm(`Delete ${app.company} - ${app.role}?`)) return;
        try {
            await api.delete(`/applications/${app._id}`);
            if (selected?._id === app._id) setSelected(null);
            await load();
            setNotice('Application deleted.');
        } catch {
            setError('Could not delete the application. Please try again.');
        }
    };

    const handleStatusChange = async (app, status) => {
        const { data } = await api.patch(`/applications/${app._id}`, { status });
        setSelected(data.application);
        await load();
        setNotice('Status updated.');
    };

    // Called after every drag: send the full layout to the server
    const handleCommit = async (next) => {
        setNotice('');
        const items = COLUMNS.flatMap((c) =>
            next[c.id].map((a, index) => ({ id: a._id, status: c.id, position: index }))
        );
        try {
            await api.patch('/applications/reorder', { items });
            setNotice('Board updated.');
        } catch {
            setError('Could not save the new order. Your board has been restored.');
            load(); // snap back to what the server has
        }
    };

    return (
        <>
            <Navbar />
            <main className="container wide">
                <div className="toolbar">
                    <div className="toolbar-heading">
                        <h1>My applications</h1>
                        <p>{totalApplications === 0 ? 'Add your first application to start tracking.' : `${totalApplications} application${totalApplications === 1 ? '' : 's'} across your board`}</p>
                    </div>
                    <div className="toolbar-right">
                        <input
                            type="search"
                            placeholder="Search company, role, location..."
                            aria-label="Search applications"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                        <button className="btn btn--primary" onClick={() => setEditing({})}>New application</button>
                    </div>
                </div>

                <p className="board-instruction">
                    {query
                        ? 'Clear search to move cards between stages.'
                        : totalApplications === 0
                            ? 'Add an application to start your board.'
                            : 'Drag a card to change its stage. Click a card to see its details.'}
                </p>

                {error && <p className="error" role="alert">{error} <button className="text-button" type="button" onClick={load}>Reload board</button></p>}
                {notice && <p className="board-notice" role="status">{notice}</p>}

                {!loading && query && Object.values(visibleColumns).every((items) => items.length === 0) &&
                    <p className="search-empty" role="status">No applications match “{search.trim()}”. <button className="text-button" type="button" onClick={() => setSearch('')}>Clear search</button></p>}

                {loading ? (
                    <div className="board board-loading" role="status" aria-label="Loading applications">
                        {COLUMNS.map((column) => <div className="column" key={column.id}>
                            <span className="skeleton skeleton-heading" />
                            <span className="skeleton skeleton-card" />
                            <span className="skeleton skeleton-card" />
                        </div>)}
                    </div>
                ) : (
                    <Board
                        columns={visibleColumns}
                        setColumns={setColumns}
                        dragDisabled={!!query}
                        onCommit={handleCommit}
                        onView={setSelected}
                    />
                )}
            </main>

            {editing && (
                <ApplicationForm
                    application={editing._id ? editing : null}
                    onSave={handleSave}
                    onClose={() => setEditing(null)}
                />
            )}
            {selected && (
                <ApplicationDetails
                    application={selected}
                    onClose={() => setSelected(null)}
                    onEdit={(app) => { setSelected(null); setEditing(app); }}
                    onDelete={handleDelete}
                    onStatusChange={handleStatusChange}
                    canGenerateCoverLetter={aiEnabled}
                    onCoverLetter={(app) => { setSelected(null); setCoverLetterApplication(app); }}
                />
            )}
            {coverLetterApplication && <CoverLetterWorkspace application={coverLetterApplication} aiEnabled={aiEnabled} onClose={() => { setCoverLetterApplication(null); setSelected(coverLetterApplication); }} />}
        </>
    );
}
