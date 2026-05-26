import { PrismaClient } from '@prisma/client';
import { Candidate } from '../../domain/models/Candidate';
import { validateCandidateData } from '../validator';
import { Education } from '../../domain/models/Education';
import { WorkExperience } from '../../domain/models/WorkExperience';
import { Resume } from '../../domain/models/Resume';
import { NotFoundError, ValidationError, ForbiddenError } from '../../domain/models/errors';
import { PositionCandidateView, UpdateStageInput } from '../../domain/models/types';

const prisma = new PrismaClient();

export const addCandidate = async (candidateData: any) => {
    try {
        validateCandidateData(candidateData); // Validar los datos del candidato
    } catch (error: any) {
        throw new Error(error);
    }

    const candidate = new Candidate(candidateData); // Crear una instancia del modelo Candidate
    try {
        const savedCandidate = await candidate.save(); // Guardar el candidato en la base de datos
        const candidateId = savedCandidate.id; // Obtener el ID del candidato guardado

        // Guardar la educación del candidato
        if (candidateData.educations) {
            for (const education of candidateData.educations) {
                const educationModel = new Education(education);
                educationModel.candidateId = candidateId;
                await educationModel.save();
                candidate.education.push(educationModel);
            }
        }

        // Guardar la experiencia laboral del candidato
        if (candidateData.workExperiences) {
            for (const experience of candidateData.workExperiences) {
                const experienceModel = new WorkExperience(experience);
                experienceModel.candidateId = candidateId;
                await experienceModel.save();
                candidate.workExperience.push(experienceModel);
            }
        }

        // Guardar los archivos de CV
        if (candidateData.cv && Object.keys(candidateData.cv).length > 0) {
            const resumeModel = new Resume(candidateData.cv);
            resumeModel.candidateId = candidateId;
            await resumeModel.save();
            candidate.resumes.push(resumeModel);
        }
        return savedCandidate;
    } catch (error: any) {
        if (error.code === 'P2002') {
            // Unique constraint failed on the fields: (`email`)
            throw new Error('The email already exists in the database');
        } else {
            throw error;
        }
    }
};

export const findCandidateById = async (id: number): Promise<Candidate | null> => {
    try {
        const candidate = await Candidate.findOne(id);
        return candidate;
    } catch (error) {
        console.error('Error al buscar el candidato:', error);
        throw new Error('Error al recuperar el candidato');
    }
};

export const updateCandidateStage = async (
    input: UpdateStageInput
): Promise<PositionCandidateView> => {
    const { candidateId, applicationId, currentInterviewStep } = input;

    // 1. Verify application exists and belongs to this candidate
    const application = await prisma.application.findUnique({
        where: { id: applicationId },
        include: {
            position: {
                include: {
                    interviewFlow: {
                        include: { interviewSteps: true },
                    },
                },
            },
        },
    });

    if (!application) {
        throw new NotFoundError(`Application ${applicationId} not found`);
    }

    if (application.candidateId !== candidateId) {
        throw new ForbiddenError('Application does not belong to this candidate');
    }

    // 2. Verify the new step belongs to the position's interview flow
    const flowStepIds = application.position.interviewFlow.interviewSteps.map(
        (s) => s.id
    );
    if (!flowStepIds.includes(currentInterviewStep)) {
        throw new ValidationError(
            "Step does not belong to this position's interview flow"
        );
    }

    // 3. Apply the update
    const updated = await prisma.application.update({
        where: { id: applicationId },
        data: { currentInterviewStep },
        include: {
            candidate: {
                select: { id: true, firstName: true, lastName: true },
            },
            interviewStep: {
                select: { id: true, name: true },
            },
            interviews: {
                where: { score: { not: null } },
                select: { score: true },
            },
        },
    });

    const scores = updated.interviews
        .map((i) => i.score as number)
        .filter((s) => s !== null);

    const averageScore =
        scores.length > 0
            ? Math.round(
                  (scores.reduce((sum, s) => sum + s, 0) / scores.length) * 100
              ) / 100
            : null;

    return {
        applicationId: updated.id,
        candidateId: updated.candidate.id,
        fullName: `${updated.candidate.firstName} ${updated.candidate.lastName}`,
        currentInterviewStep: {
            id: updated.interviewStep.id,
            name: updated.interviewStep.name,
        },
        averageScore,
    };
};
