// Integration tests — HTTP layer via supertest.
// Strategy: mock the service layer so no real DB is needed.
// This tests: routing, controller validation, HTTP status codes, response shape.

import request from 'supertest';
import { app } from '../index';
import * as positionService from '../application/services/positionService';
import { NotFoundError } from '../domain/models/errors';
import { PositionCandidateView } from '../domain/models/types';

jest.mock('../application/services/positionService');
const mockGetCandidates = positionService.getCandidatesByPositionId as jest.MockedFunction<
    typeof positionService.getCandidatesByPositionId
>;

const mockPaginatedResult = (data: PositionCandidateView[] = []) => ({
    data,
    pagination: { page: 1, limit: 20, total: data.length, totalPages: 1 },
});

const candidateView = {
    applicationId: 42,
    candidateId: 7,
    fullName: 'Jane Doe',
    currentInterviewStep: { id: 3, name: 'Technical Interview' },
    averageScore: 7.5,
};

afterEach(() => jest.clearAllMocks());

describe('GET /positions/:id/candidates', () => {
    it('200 — returns paginated candidates for valid position', async () => {
        mockGetCandidates.mockResolvedValue(mockPaginatedResult([candidateView]));

        const res = await request(app).get('/positions/1/candidates');

        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].fullName).toBe('Jane Doe');
        expect(res.body.pagination).toMatchObject({ page: 1, limit: 20, total: 1 });
        expect(mockGetCandidates).toHaveBeenCalledWith(1, { page: 1, limit: 20 });
    });

    it('200 — returns empty data array when no candidates', async () => {
        mockGetCandidates.mockResolvedValue(mockPaginatedResult([]));

        const res = await request(app).get('/positions/1/candidates');

        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
    });

    it('404 — position not found', async () => {
        mockGetCandidates.mockRejectedValue(new NotFoundError('Position 99 not found'));

        const res = await request(app).get('/positions/99/candidates');

        expect(res.status).toBe(404);
        expect(res.body.error).toBe('Position 99 not found');
    });

    it('400 — non-numeric position id', async () => {
        const res = await request(app).get('/positions/abc/candidates');

        expect(res.status).toBe(400);
        expect(res.body.error).toBe('Invalid position id');
        expect(mockGetCandidates).not.toHaveBeenCalled();
    });

    it('passes pagination params to service', async () => {
        mockGetCandidates.mockResolvedValue(mockPaginatedResult([]));

        await request(app).get('/positions/1/candidates?page=3&limit=10');

        expect(mockGetCandidates).toHaveBeenCalledWith(1, { page: 3, limit: 10 });
    });

    it('400 — invalid page param', async () => {
        const res = await request(app).get('/positions/1/candidates?page=0');

        expect(res.status).toBe(400);
        expect(mockGetCandidates).not.toHaveBeenCalled();
    });

    it('400 — limit exceeds 100', async () => {
        const res = await request(app).get('/positions/1/candidates?limit=200');

        expect(res.status).toBe(400);
        expect(mockGetCandidates).not.toHaveBeenCalled();
    });
});
