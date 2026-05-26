Claude Code Sonnet 4.6

# Primer prompt:

Eres un experto arquitecto de sistemas con experiencia en sdd. Debemos realiza el ejercicio
Tu misión en este ejercicio es crear dos nuevos endpoints que nos permitirán manipular la lista de candidatos de una aplicación en una interfaz tipo kanban.

GET /positions/:id/candidates
Este endpoint recogerá todos los candidatos en proceso para una determinada posición, es decir, todas las aplicaciones para un determinado positionID. Debe proporcionar la siguiente información básica:

Nombre completo del candidato (de la tabla candidate).

current_interview_step: en qué fase del proceso está el candidato (de la tabla application).

La puntuación media del candidato. Recuerda que cada entrevist (interview) realizada por el candidato tiene un score

PUT /candidates/:id/stage
Este endpoint actualizará la etapa del candidato movido. Permite modificar la fase actual del proceso de entrevista en la que se encuentra un candidato específico.

3. Entrega el ejercicio
Esperamos tu entrega como un pull request en el repositorio que  incluya:

Los cambios de rutas, controladores, tec. en la carpeta /backend

Un fichero prompts-iniciales.md en la carpeta prompts.

generame un prompt para esto.

# Segundo prompt:

# Prompt inicial — Endpoints Kanban de candidatos

Modelo: Claude Sonnet · Stack: TypeScript + Express 4 + Prisma 5.13 + PostgreSQL · Arquitectura hexagonal liviana (routes → controllers → services → domain models)

---

Actúa como un arquitecto senior de sistemas con experiencia en SDD y APIs REST.

**Contexto del proyecto**
Trabajamos sobre el repo `AI4Devs-backend-2603-SRII`. El backend vive en `backend/` con esta estructura ya establecida (NO la cambies):

```
backend/src
├── application/services    // lógica de negocio (candidateService.ts ya existe)
├── domain/models           // dominio
├── presentation/controllers
├── routes
└── index.ts
```

El `Application` model en `backend/prisma/schema.prisma` ya tiene el campo `currentInterviewStep: Int` (FK a `InterviewStep.id`). Ése es el "stage" del candidato dentro del flujo de la posición. Cada `Interview` tiene un `score: Int?` opcional.

**Objetivo**
Agregar DOS endpoints REST para soportar una vista Kanban de candidatos por posición.

---

### 1) `GET /positions/:id/candidates`

Devuelve TODOS los candidatos que tienen una `Application` para esa `positionId`.

**Response shape** (200 OK, array):
```json
[
  {
    "applicationId": 42,
    "candidateId": 7,
    "fullName": "Jane Doe",
    "currentInterviewStep": { "id": 3, "name": "Technical Interview" },
    "averageScore": 4.25
  }
]
```

Reglas:
- `fullName` = `firstName + ' ' + lastName` del `Candidate`.
- `currentInterviewStep` se resuelve con `InterviewStep` (devolver `id` y `name`, no solo el id crudo — el frontend lo necesita para etiquetar la columna del Kanban).
- `averageScore`:
  - Promedio de `Interview.score` SOLO de las interviews de esa application.
  - Ignorar `score IS NULL` (entrevistas todavía no calificadas).
  - Si el candidato no tiene scores numéricos → `null` (NO `0` — distinguir "sin datos" de "rendimiento cero").
  - Redondear a 2 decimales.
- Si `positionId` no existe → **404** `{ error: "Position not found" }`.
- Si `positionId` no es numérico → **400** `{ error: "Invalid position id" }`.
- Si existe pero no tiene aplicaciones → **200** `[]` (vacío, no 404).

**Implementación esperada:**
- Una sola query con `prisma.application.findMany({ where: { positionId }, include: { candidate, interviewStep, interviews: { where: { score: { not: null } }, select: { score: true } } } })`.
- Promedio en memoria (no en SQL crudo) — son pocos registros por aplicación.
- Performance: si no es eficiente con `include`, dejame un comentario `// TODO(perf):` justificando una agregación en SQL.

---

### 2) `PUT /candidates/:id/stage`

Mueve un candidato a otra etapa del flujo de entrevistas.

**Request body**:
```json
{ "applicationId": 42, "currentInterviewStep": 4 }
```

Reglas:
- `applicationId` es obligatorio. Un candidato puede tener varias `Application` (a distintas posiciones), así que `/candidates/:id` solo NO es suficiente para identificar el board.
- Validar que `Application.candidateId === :id`. Si no coincide → **400** `{ error: "Application does not belong to this candidate" }`.
- Validar que `currentInterviewStep` (el id del nuevo step) pertenezca al `InterviewFlow` de la `Position` de esa Application. Si no → **422** `{ error: "Step does not belong to this position's interview flow" }`.
- 404 si no existe la application o el step.
- 400 si los ids no son numéricos o el body falta.
- En éxito → **200** con la application actualizada (mismo shape que el GET de arriba para el item movido), para que el frontend optimista pueda confirmar el estado.

**Implementación esperada:**
- Una transacción `prisma.$transaction([...])` SI hacés la validación + el update por separado. Si todo se puede expresar con un solo `update` + `where` compuesto, no hace falta.
- La validación del step contra el flow es **obligatoria**: sin esto el endpoint deja escribir basura en la DB.

---

### Restricciones de proceso

1. **NO modificar el schema de Prisma**. Si te tienta agregar índices o un `Application.status`, hacelo en una nota al final pero NO en esta entrega.

2. **Capa por capa** — respetar la separación existente:
   - `routes/positionRoutes.ts` (nuevo) → wire de `GET /:id/candidates`.
   - `routes/candidateRoutes.ts` (existente) → agregar `PUT /:id/stage`.
   - `presentation/controllers/positionController.ts` (nuevo) y agregar handler en `candidateController.ts`.
   - `application/services/positionService.ts` (nuevo) con `getCandidatesByPositionId(positionId)`.
   - `application/services/candidateService.ts` → agregar `updateCandidateStage({ candidateId, applicationId, stepId })`.
   - Los controllers NO hablan con Prisma directamente. Solo orquestan, validan input y devuelven HTTP.

3. **Wire en `index.ts`**: registrar `/positions` con el nuevo router. La ruta `/candidates` ya está montada.

4. **Tipos**:
   - Crear tipos de respuesta explícitos (`PositionCandidateView`, `UpdateStageInput`) en `domain/` o junto al service.
   - NO usar `any`. NO usar `// @ts-ignore`.

5. **Manejo de errores**:
   - Usar un error con `name` propio (ej. `NotFoundError`, `ValidationError`) o un discriminated union desde el service. El controller mapea a status HTTP. No tirar `Error` genérico desde el service.

6. **Tests** (Jest + supertest, ya configurados):
   - Mínimo un test por endpoint cubriendo: happy path, 404, 400, 422.
   - Usar el `PrismaClient` real contra la DB de tests, o un mock — elegí UNA estrategia y documentala en el README de la entrega.

7. **No actualizar dependencias** salvo que sea bloqueante. `ts-node@9.1.1` está roto con TS moderno; si lo necesitás para correr seeds usá `npx ts-node --transpile-only`.

---

### Plan de ejecución

1. Leé `backend/src/index.ts`, `backend/src/routes/candidateRoutes.ts`, `backend/src/presentation/controllers/candidateController.ts`, `backend/src/application/services/candidateService.ts` y el schema completo para confirmar nombres y patrones.
2. Creá `routes/positionRoutes.ts` y `presentation/controllers/positionController.ts` y `application/services/positionService.ts`. Wire en `index.ts`.
3. Agregá `PUT /:id/stage` en `candidateRoutes.ts` + handler en el controller + método en el service.
4. Escribí los tests.
5. Corré `npm test` desde `backend/`.
6. Smoke test manual:
   ```sh
   curl http://localhost:3010/positions/1/candidates
   curl -X PUT http://localhost:3010/candidates/7/stage \
     -H 'content-type: application/json' \
     -d '{"applicationId":42,"currentInterviewStep":4}'
   ```

---

### Entrega esperada en el PR

- `backend/src/routes/positionRoutes.ts`
- `backend/src/routes/candidateRoutes.ts` (modificado)
- `backend/src/presentation/controllers/positionController.ts`
- `backend/src/presentation/controllers/candidateController.ts` (modificado)
- `backend/src/application/services/positionService.ts`
- `backend/src/application/services/candidateService.ts` (modificado)
- `backend/src/index.ts` (modificado, montar `/positions`)
- Tests bajo `backend/src/**/__tests__/` o `backend/tests/`.
- `prompts/prompts-et.md` (este archivo).

NO incluir: `node_modules`, `backend/dist`, `.env`, builds.

---

### Salida esperada

Al terminar devolveme un resumen estructurado:
- Archivos creados / modificados.
- Decisiones tomadas (especialmente cómo identificás la application en el PUT).
- Cobertura de tests por endpoint y status code.
- Edge cases que NO cubriste y por qué (deuda explícita).
- Riesgos para el revisor.

# Tercer prompt:

- Resolvamos este bug que comentas: Gotcha importante — bug sutil en errors.ts: TypeScript compilado a ES5 rompe instanceof en subclases de Error. Se resuelve con Object.setPrototypeOf(this, SomeError.prototype) en el constructor. Sin esto los tests y los catch del controller fallan silenciosamente (caen al branch 500).
- Instalemos supertest para los test de integración y e2e.
- Agrega paginacion en el endpoint y actualiza prisma (schema y migration) para agregar los indicen necesarios
-