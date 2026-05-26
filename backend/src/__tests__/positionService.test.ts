jest.mock('@prisma/client', () => {
    const mockPrisma = {
        position: { findUnique: jest.fn() },
        application: { count: jest.fn(), findMany: jest.fn() },
    };
    return { PrismaClient: jest.fn(() => mockPrisma) };
});

import { PrismaClient } from '@prisma/client';
import { getCandidatesByPositionId } from '../application/services/positionService';
import { NotFoundError } from '../domain/models/errors';

const prisma = new PrismaClient() as jest.Mocked<any>;

const makeApp = (overrides: object = {}) => ({
    id: 1,
    candidateId: 7,
    candidate: { id: 7, firstName: 'Jane', lastName: 'Doe' },
    interviewStep: { id: 3, name: 'Technical Interview' },
    interviews: [],
    ...overrides,
});

beforeEach(() => jest.clearAllMocks());

describe('getCandidatesByPositionId', () => {
    it('returns paginated candidates for a valid position', async () => {
        prisma.position.findUnique.mockResolvedValue({ id: 1 });
        prisma.application.count.mockResolvedValue(1);
        prisma.application.findMany.mockResolvedValue([
            makeApp({ interviews: [{ score: 8 }, { score: 6 }] }),
        ]);

        const result = await getCandidatesByPositionId(1);

        expect(result.data).toHaveLength(1);
        expect(result.data[0].fullName).toBe('Jane Doe');
        expect(result.data[0].averageScore).toBe(7);
        expect(result.pagination).toMatchObject({ page: 1, limit: 20, total: 1, totalPages: 1 });
    });

    it('returns empty data array when position has no applications', async () => {
        prisma.position.findUnique.mockResolvedValue({ id: 1 });
        prisma.application.count.mockResolvedValue(0);
        prisma.application.findMany.mockResolvedValue([]);

        const result = await getCandidatesByPositionId(1);

        expect(result.data).toEqual([]);
        expect(result.pagination.total).toBe(0);
    });

    it('throws NotFoundError when position does not exist', async () => {
        prisma.position.findUnique.mockResolvedValue(null);

        await expect(getCandidatesByPositionId(99)).rejects.toThrow(NotFoundError);
        await expect(getCandidatesByPositionId(99)).rejects.toThrow('Position 99 not found');
    });

    it('sets averageScore to null when no interviews have scores', async () => {
        prisma.position.findUnique.mockResolvedValue({ id: 1 });
        prisma.application.count.mockResolvedValue(1);
        prisma.application.findMany.mockResolvedValue([makeApp({ interviews: [] })]);

        const result = await getCandidatesByPositionId(1);

        expect(result.data[0].averageScore).toBeNull();
    });

    it('rounds averageScore to 2 decimals', async () => {
        prisma.position.findUnique.mockResolvedValue({ id: 1 });
        prisma.application.count.mockResolvedValue(1);
        prisma.application.findMany.mockResolvedValue([
            makeApp({ interviews: [{ score: 10 }, { score: 7 }, { score: 8 }] }),
        ]);

        const result = await getCandidatesByPositionId(1);

        expect(result.data[0].averageScore).toBe(8.33);
    });

    it('respects custom pagination params', async () => {
        prisma.position.findUnique.mockResolvedValue({ id: 1 });
        prisma.application.count.mockResolvedValue(50);
        prisma.application.findMany.mockResolvedValue([]);

        const result = await getCandidatesByPositionId(1, { page: 3, limit: 10 });

        expect(prisma.application.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ skip: 20, take: 10 })
        );
        expect(result.pagination).toMatchObject({ page: 3, limit: 10, total: 50, totalPages: 5 });
    });

    it('clamps limit to MAX_LIMIT (100)', async () => {
        prisma.position.findUnique.mockResolvedValue({ id: 1 });
        prisma.application.count.mockResolvedValue(0);
        prisma.application.findMany.mockResolvedValue([]);

        await getCandidatesByPositionId(1, { page: 1, limit: 999 });

        expect(prisma.application.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ take: 100 })
        );
    });
});
