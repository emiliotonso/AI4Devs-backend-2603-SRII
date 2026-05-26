import { Request, Response } from 'express';
import { getCandidatesByPositionId } from '../../application/services/positionService';
import { NotFoundError } from '../../domain/models/errors';

export const getCandidatesForPosition = async (
    req: Request,
    res: Response
): Promise<void> => {
    const positionId = parseInt(req.params.id);
    if (isNaN(positionId)) {
        res.status(400).json({ error: 'Invalid position id' });
        return;
    }

    const page = parseInt((req.query.page as string) ?? '1');
    const limit = parseInt((req.query.limit as string) ?? '20');

    if (isNaN(page) || page < 1) {
        res.status(400).json({ error: 'page must be a positive integer' });
        return;
    }
    if (isNaN(limit) || limit < 1 || limit > 100) {
        res.status(400).json({ error: 'limit must be between 1 and 100' });
        return;
    }

    try {
        const result = await getCandidatesByPositionId(positionId, { page, limit });
        res.status(200).json(result);
    } catch (error) {
        if (error instanceof NotFoundError) {
            res.status(404).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Internal Server Error' });
        }
    }
};
