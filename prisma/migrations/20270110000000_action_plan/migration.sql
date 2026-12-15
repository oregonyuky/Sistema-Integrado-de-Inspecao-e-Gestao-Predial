-- CreateEnum
CREATE TYPE "ActionStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'BLOCKED', 'DONE');

-- CreateEnum
CREATE TYPE "ActionValidationStatus" AS ENUM ('NOT_REQUESTED', 'REQUESTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReinspectionResult" AS ENUM ('RESOLVED', 'PARTIAL', 'NOT_RESOLVED');

-- CreateTable
CREATE TABLE "action_plans" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "public_code" TEXT NOT NULL DEFAULT '',
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "campaign_id" UUID,
    "title" TEXT NOT NULL,
    "objective" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "action_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_items" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "public_code" TEXT NOT NULL DEFAULT '',
    "organization_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "recommendation_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "justification" TEXT NOT NULL,
    "acceptance_criteria" TEXT,
    "responsible_id" UUID NOT NULL,
    "due_date" DATE NOT NULL,
    "execution_status" "ActionStatus" NOT NULL DEFAULT 'PENDING',
    "blocked_reason" TEXT,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "completion_note" TEXT,
    "requires_validation" BOOLEAN NOT NULL DEFAULT true,
    "validation_status" "ActionValidationStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
    "validation_requested_at" TIMESTAMPTZ(6),
    "validation_requested_by_id" UUID,
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ(6),
    "validation_note" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "action_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_evidences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "action_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "file_name" TEXT,
    "mime_type" TEXT,
    "size_bytes" INTEGER,
    "sha256" VARCHAR(64),
    "storage_key" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "action_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_reinspections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "action_id" UUID NOT NULL,
    "campaign_id" UUID,
    "inspected_on" DATE NOT NULL,
    "result" "ReinspectionResult" NOT NULL,
    "notes" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "action_reinspections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "action_plans_seq_key" ON "action_plans"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "action_plans_public_code_key" ON "action_plans"("public_code");

-- CreateIndex
CREATE INDEX "action_plans_project_id_idx" ON "action_plans"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "action_items_seq_key" ON "action_items"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "action_items_public_code_key" ON "action_items"("public_code");

-- CreateIndex
CREATE INDEX "action_items_plan_id_idx" ON "action_items"("plan_id");

-- CreateIndex
CREATE INDEX "action_items_occurrence_id_idx" ON "action_items"("occurrence_id");

-- CreateIndex
CREATE INDEX "action_items_organization_id_execution_status_due_date_idx" ON "action_items"("organization_id", "execution_status", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "action_evidences_storage_key_key" ON "action_evidences"("storage_key");

-- CreateIndex
CREATE INDEX "action_evidences_action_id_idx" ON "action_evidences"("action_id");

-- CreateIndex
CREATE INDEX "action_reinspections_action_id_idx" ON "action_reinspections"("action_id");

-- AddForeignKey
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "action_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "technical_recommendations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "project_responsibles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_evidences" ADD CONSTRAINT "action_evidences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_evidences" ADD CONSTRAINT "action_evidences_action_id_fkey" FOREIGN KEY ("action_id") REFERENCES "action_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_reinspections" ADD CONSTRAINT "action_reinspections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_reinspections" ADD CONSTRAINT "action_reinspections_action_id_fkey" FOREIGN KEY ("action_id") REFERENCES "action_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_reinspections" ADD CONSTRAINT "action_reinspections_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

