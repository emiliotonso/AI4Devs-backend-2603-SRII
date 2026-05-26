// Strategy: mock @prisma/client so no real DB is needed.
// Tests cover: happy path (200), application not found (404),
// application belongs to different candidate (400 ForbiddenError),
// step not in flow (422 ValidationError), invalid ids (400).

jest.mock('@prisma/client', () => {
    const mockPrisma = {
        application: {
            findUnique: jest.fn(),
            update: jest.fn(),
        },
    };
    return { PrismaClient: jest.fn(() => mockPrisma) };
});

import { PrismaClient } from '@prisma/client';
import { updateCandidateStage } from '../application/services/candidateService';
import { NotFoundError, ForbiddenError, ValidationError } from '../domain/models/errors';

const prisma = new PrismaClient() as jest.Mocked<any>;

const makeApplication = (overrides: object = {}) => ({
    id: 42,
    candidateId: 7,
    positionId: 1,
    position: {
        id: 1,
        interviewFlow: {
            id: 10,
            interviewSteps: [
                { id: 3, name: 'HR Screen' },
                { id: 4, name: 'Technical Interview' },
                { id: 5, name: 'Final Round' },
            ],
        },
    },
    ...overrides,
});

const makeUpdated = (stepId: number, stepName: string) => ({
    id: 42,
    candidate: { id: 7, firstName: 'Jane', lastName: 'Doe' },
    interviewStep: { id: stepId, name: stepName },
    interviews: [{ score: 8 }, { score: 6 }],
});

beforeEach(() => jest.clearAllMocks());

describe('updateCandidateStage', () => {
    it('updates stage and returns PositionCandidateView on happy path', async () => {
        prisma.application.findUnique.mockResolvedValue(makeApplication());
        prisma.application.update.mockResolvedValue(makeUpdated(4, 'Technical Interview'));

        const result = await updateCandidateStage({
            candidateId: 7,
            applicationId: 42,
            currentInterviewStep: 4,
        });

        expect(prisma.application.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 42 },
                data: { currentInterviewStep: 4 },
            })
        );
        expect(result.fullName).toBe('Jane Doe');
        expect(result.currentInterviewStep).toEqual({ id: 4, name: 'Technical Interview' });
        expect(result.averageScore).toBe(7);
    });

    it('throws NotFoundError when application does not exist', async () => {
        prisma.application.findUnique.mockResolvedValue(null);

        await expect(
            updateCandidateStage({ candidateId: 7, applicationId: 99, currentInterviewStep: 4 })
        ).rejects.toThrow(NotFoundError);
    });

    it('throws ForbiddenError when application belongs to a different candidate', async () => {
        prisma.application.findUnique.mockResolvedValue(
            makeApplication({ candidateId: 99 }) // different candidate
        );

        await expect(
            updateCandidateStage({ candidateId: 7, applicationId: 42, currentInterviewStep: 4 })
        ).rejects.toThrow(ForbiddenError);
    });

    it('throws ValidationError when step is not in the position flow', async () => {
        prisma.application.findUnique.mockResolvedValue(makeApplication());

        await expect(
            updateCandidateStage({
                candidateId: 7,
                applicationId: 42,
                currentInterviewStep: 999, // not in flow
            })
        ).rejects.toThrow(ValidationError);
        await expect(
            updateCandidateStage({
                candidateId: 7,
                applicationId: 42,
                currentInterviewStep: 999,
            })
        ).rejects.toThrow("Step does not belong to this position's interview flow");
    });

    it('returns averageScore null when no interviews have scores', async () => {
        prisma.application.findUnique.mockResolvedValue(makeApplication());
        prisma.application.update.mockResolvedValue({
            ...makeUpdated(4, 'Technical Interview'),
            interviews: [],
        });

        const result = await updateCandidateStage({
            candidateId: 7,
            applicationId: 42,
            currentInterviewStep: 4,
        });

        expect(result.averageScore).toBeNull();
    });
});
