// Integration tests — HTTP layer via supertest.
// Strategy: mock the service layer so no real DB is needed.
// This tests: routing, controller validation, HTTP status codes, response shape.

import request from 'supertest';
import { app } from '../index';
import * as candidateService from '../application/services/candidateService';
import { NotFoundError, ForbiddenError, ValidationError } from '../domain/models/errors';

jest.mock('../application/services/candidateService', () => ({
    ...jest.requireActual('../application/services/candidateService'),
    updateCandidateStage: jest.fn(),
}));

const mockUpdateStage = candidateService.updateCandidateStage as jest.MockedFunction<
    typeof candidateService.updateCandidateStage
>;

const updatedView = {
    applicationId: 42,
    candidateId: 7,
    fullName: 'Jane Doe',
    currentInterviewStep: { id: 4, name: 'Technical Interview' },
    averageScore: 8,
};

afterEach(() => jest.clearAllMocks());

describe('PUT /candidates/:id/stage', () => {
    it('200 — updates stage successfully', async () => {
        mockUpdateStage.mockResolvedValue(updatedView);

        const res = await request(app)
            .put('/candidates/7/stage')
            .send({ applicationId: 42, currentInterviewStep: 4 });

        expect(res.status).toBe(200);
        expect(res.body.currentInterviewStep).toEqual({ id: 4, name: 'Technical Interview' });
        expect(mockUpdateStage).toHaveBeenCalledWith({
            candidateId: 7,
            applicationId: 42,
            currentInterviewStep: 4,
        });
    });

    it('404 — application not found', async () => {
        mockUpdateStage.mockRejectedValue(new NotFoundError('Application 99 not found'));

        const res = await request(app)
            .put('/candidates/7/stage')
            .send({ applicationId: 99, currentInterviewStep: 4 });

        expect(res.status).toBe(404);
        expect(res.body.error).toBe('Application 99 not found');
    });

    it('400 — application belongs to a different candidate', async () => {
        mockUpdateStage.mockRejectedValue(
            new ForbiddenError('Application does not belong to this candidate')
        );

        const res = await request(app)
            .put('/candidates/7/stage')
            .send({ applicationId: 42, currentInterviewStep: 4 });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe('Application does not belong to this candidate');
    });

    it('422 — step not in position flow', async () => {
        mockUpdateStage.mockRejectedValue(
            new ValidationError("Step does not belong to this position's interview flow")
        );

        const res = await request(app)
            .put('/candidates/7/stage')
            .send({ applicationId: 42, currentInterviewStep: 999 });

        expect(res.status).toBe(422);
        expect(res.body.error).toMatch(/step does not belong/i);
    });

    it('400 — non-numeric candidate id', async () => {
        const res = await request(app)
            .put('/candidates/abc/stage')
            .send({ applicationId: 42, currentInterviewStep: 4 });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe('Invalid candidate id');
        expect(mockUpdateStage).not.toHaveBeenCalled();
    });

    it('400 — missing body fields', async () => {
        const res = await request(app)
            .put('/candidates/7/stage')
            .send({});

        expect(res.status).toBe(400);
        expect(mockUpdateStage).not.toHaveBeenCalled();
    });

    it('400 — non-numeric applicationId in body', async () => {
        const res = await request(app)
            .put('/candidates/7/stage')
            .send({ applicationId: 'abc', currentInterviewStep: 4 });

        expect(res.status).toBe(400);
        expect(mockUpdateStage).not.toHaveBeenCalled();
    });
});
