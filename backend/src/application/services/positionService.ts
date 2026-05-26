import { PrismaClient } from '@prisma/client';
import { NotFoundError } from '../../domain/models/errors';
import {
    PaginatedResult,
    PaginationParams,
    PositionCandidateView,
} from '../../domain/models/types';

const prisma = new PrismaClient();

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 20;

export const getCandidatesByPositionId = async (
    positionId: number,
    pagination: PaginationParams = { page: 1, limit: DEFAULT_LIMIT }
): Promise<PaginatedResult<PositionCandidateView>> => {
    const page = Math.max(1, pagination.page);
    const limit = Math.min(Math.max(1, pagination.limit), MAX_LIMIT);
    const skip = (page - 1) * limit;

    // Verify position exists
    const position = await prisma.position.findUnique({
        where: { id: positionId },
    });
    if (!position) {
        throw new NotFoundError(`Position ${positionId} not found`);
    }

    // Count + paginated fetch in parallel
    const [total, applications] = await Promise.all([
        prisma.application.count({ where: { positionId } }),
        prisma.application.findMany({
            where: { positionId },
            skip,
            take: limit,
            orderBy: { id: 'asc' },
            include: {
                candidate: {
                    select: { id: true, firstName: true, lastName: true },
                },
                interviewStep: {
                    select: { id: true, name: true },
                },
                // TODO(perf): for very large interview sets per application,
                // replace with a raw AVG aggregation:
                // SELECT "applicationId", AVG(score) FROM "Interview"
                // WHERE "applicationId" = ANY($1) AND score IS NOT NULL
                // GROUP BY "applicationId"
                interviews: {
                    where: { score: { not: null } },
                    select: { score: true },
                },
            },
        }),
    ]);

    const data: PositionCandidateView[] = applications.map((app) => {
        const scores = app.interviews.map((i) => i.score as number);

        const averageScore =
            scores.length > 0
                ? Math.round(
                      (scores.reduce((sum, s) => sum + s, 0) / scores.length) *
                          100
                  ) / 100
                : null;

        return {
            applicationId: app.id,
            candidateId: app.candidate.id,
            fullName: `${app.candidate.firstName} ${app.candidate.lastName}`,
            currentInterviewStep: {
                id: app.interviewStep.id,
                name: app.interviewStep.name,
            },
            averageScore,
        };
    });

    return {
        data,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};
