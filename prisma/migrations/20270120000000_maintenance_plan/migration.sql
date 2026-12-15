-- CreateEnum
CREATE TYPE "maintenance_type" AS ENUM ('PREVENTIVE', 'CORRECTIVE', 'ROUTINE', 'PREDICTIVE');

-- CreateEnum
CREATE TYPE "frequency_unit" AS ENUM ('DAYS', 'WEEKS', 'MONTHS', 'YEARS', 'ONCE');

-- CreateEnum
CREATE TYPE "plan_revision_source" AS ENUM ('INITIAL', 'INSPECTION', 'INTERVENTION', 'PERIODIC_REVIEW', 'OTHER');

-- CreateTable
CREATE TABLE "maintenance_plans" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "public_code" TEXT NOT NULL DEFAULT '',
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "start_date" DATE NOT NULL,
    "horizon_months" INTEGER NOT NULL DEFAULT 12,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "maintenance_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_activities" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "public_code" TEXT NOT NULL DEFAULT '',
    "organization_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "system_id" UUID,
    "component_id" UUID,
    "title" TEXT NOT NULL,
    "maintenance_type" "maintenance_type" NOT NULL,
    "frequency_value" INTEGER,
    "frequency_unit" "frequency_unit" NOT NULL,
    "periodicity_basis" TEXT NOT NULL,
    "first_due_date" DATE NOT NULL,
    "procedure" TEXT NOT NULL,
    "verification" TEXT NOT NULL,
    "responsible_id" UUID NOT NULL,
    "reference_notes" TEXT,
    "materials" TEXT,
    "equipment" TEXT,
    "labor" TEXT,
    "estimated_cost" DECIMAL(14,2),
    "cost_basis" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "maintenance_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_activity_documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_activity_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_activity_norms" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "norm_section_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_activity_norms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_executions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "due_date" DATE NOT NULL,
    "executed_on" DATE NOT NULL,
    "executed_by" TEXT NOT NULL,
    "notes" TEXT,
    "actual_cost" DECIMAL(14,2),
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "void_reason" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "maintenance_executions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_evidences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "execution_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "file_name" TEXT,
    "mime_type" TEXT,
    "size_bytes" INTEGER,
    "sha256" VARCHAR(64),
    "storage_key" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_plan_revisions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "source" "plan_revision_source" NOT NULL,
    "campaign_id" UUID,
    "intervention_id" UUID,
    "reason" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "snapshot_sha256" VARCHAR(64) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_plan_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_plans_seq_key" ON "maintenance_plans"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_plans_public_code_key" ON "maintenance_plans"("public_code");

-- CreateIndex
CREATE INDEX "maintenance_plans_project_id_idx" ON "maintenance_plans"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_activities_seq_key" ON "maintenance_activities"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_activities_public_code_key" ON "maintenance_activities"("public_code");

-- CreateIndex
CREATE INDEX "maintenance_activities_plan_id_idx" ON "maintenance_activities"("plan_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_activity_documents_activity_id_document_id_key" ON "maintenance_activity_documents"("activity_id", "document_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_activity_norms_activity_id_norm_section_id_key" ON "maintenance_activity_norms"("activity_id", "norm_section_id");

-- CreateIndex
CREATE INDEX "maintenance_executions_activity_id_due_date_idx" ON "maintenance_executions"("activity_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_evidences_storage_key_key" ON "maintenance_evidences"("storage_key");

-- CreateIndex
CREATE INDEX "maintenance_evidences_execution_id_idx" ON "maintenance_evidences"("execution_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_plan_revisions_plan_id_version_key" ON "maintenance_plan_revisions"("plan_id", "version");

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "maintenance_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "catalog_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "project_responsibles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activity_documents" ADD CONSTRAINT "maintenance_activity_documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activity_documents" ADD CONSTRAINT "maintenance_activity_documents_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "maintenance_activities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activity_documents" ADD CONSTRAINT "maintenance_activity_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activity_norms" ADD CONSTRAINT "maintenance_activity_norms_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activity_norms" ADD CONSTRAINT "maintenance_activity_norms_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "maintenance_activities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activity_norms" ADD CONSTRAINT "maintenance_activity_norms_norm_section_id_fkey" FOREIGN KEY ("norm_section_id") REFERENCES "norm_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_executions" ADD CONSTRAINT "maintenance_executions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_executions" ADD CONSTRAINT "maintenance_executions_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "maintenance_activities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_evidences" ADD CONSTRAINT "maintenance_evidences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_evidences" ADD CONSTRAINT "maintenance_evidences_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "maintenance_executions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plan_revisions" ADD CONSTRAINT "maintenance_plan_revisions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plan_revisions" ADD CONSTRAINT "maintenance_plan_revisions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "maintenance_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plan_revisions" ADD CONSTRAINT "maintenance_plan_revisions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plan_revisions" ADD CONSTRAINT "maintenance_plan_revisions_intervention_id_fkey" FOREIGN KEY ("intervention_id") REFERENCES "interventions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

