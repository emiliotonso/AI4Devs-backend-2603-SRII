export interface InterviewStepSummary {
    id: number;
    name: string;
}

export interface PositionCandidateView {
    applicationId: number;
    candidateId: number;
    fullName: string;
    currentInterviewStep: InterviewStepSummary;
    averageScore: number | null;
}

export interface UpdateStageInput {
    candidateId: number;
    applicationId: number;
    currentInterviewStep: number;
}

export interface PaginationParams {
    page: number;   // 1-based
    limit: number;  // items per page, max 100
}

export interface PaginatedResult<T> {
    data: T[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}
