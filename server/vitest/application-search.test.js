import { afterEach, expect, it, vi } from 'vitest';
import Application from '../src/models/Application.js';
import { getApplications } from '../src/controllers/application.controller.js';

afterEach(() => vi.restoreAllMocks());

it('searches all fields shown in the board search UI and stays scoped to the user', async () => {
    let filter;
    vi.spyOn(Application, 'find').mockImplementation((query) => {
        filter = query;
        return { select: () => ({ sort: () => ({ lean: async () => [] }) }) };
    });
    const response = { json: vi.fn() };
    await getApplications({ user: { _id: '507f1f77bcf86cd799439011' }, query: { search: 'portfolio' } }, response, (error) => { throw error; });
    expect(filter.user).toBe('507f1f77bcf86cd799439011');
    expect(filter.$or.map((condition) => Object.keys(condition)[0])).toEqual(['company', 'role', 'location', 'notes']);
    expect(filter.$or.every((condition) => Object.values(condition)[0].test('Portfolio review'))).toBe(true);
    expect(response.json).toHaveBeenCalledWith({ count: 0, applications: [] });
});

it('rejects malformed and oversized search input instead of failing with a server error', async () => {
    const response = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    for (const search of [['a', 'b'], 'x'.repeat(201)]) {
        await getApplications({ user: { _id: '507f1f77bcf86cd799439011' }, query: { search } }, response, (error) => { throw error; });
        expect(response.status).toHaveBeenLastCalledWith(400);
    }
});
