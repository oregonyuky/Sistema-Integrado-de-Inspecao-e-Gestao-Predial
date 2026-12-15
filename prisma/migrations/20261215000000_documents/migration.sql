-- MOD-03: gestão documental e levantamento de dados (RF-023 a RF-031, RF-170, RF-171).

-- CreateEnum
CREATE TYPE "document_category" AS ENUM ('PROJECT', 'MANUAL', 'REPORT', 'ART', 'RRT', 'CERTIFICATE', 'OTHER');

-- CreateEnum
CREATE TYPE "document_request_status" AS ENUM ('PENDING', 'REQUESTED', 'RECEIVED', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "analysis_result" AS ENUM ('CONFORMING', 'CONFORMING_WITH_RESERVATIONS', 'NON_CONFORMING', 'NOT_EVALUABLE');

-- CreateEnum
CREATE TYPE "anamnesis_category" AS ENUM ('USE', 'MAINTENANCE', 'RENOVATION', 'RESPONSIBLE_ACCOUNT', 'OTHER');

-- CreateEnum
CREATE TYPE "anamnesis_source" AS ENUM ('INTERVIEW', 'QUESTIONNAIRE', 'DOCUMENT', 'SITE_VISIT', 'OTHER');

-- CreateEnum
CREATE TYPE "evaluation_kind" AS ENUM ('MAINTENANCE', 'USE');

-- CreateEnum
CREATE TYPE "evaluation_rating" AS ENUM ('ADEQUATE', 'PARTIALLY_ADEQUATE', 'INADEQUATE', 'NOT_EVALUABLE');

-- CreateEnum
CREATE TYPE "evaluation_status" AS ENUM ('DRAFT', 'FINAL');

-- CreateEnum
CREATE TYPE "recommendation_priority" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateTable
CREATE TABLE "document_types" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "document_category" NOT NULL,
    "description" TEXT,
    "requires_expiry" BOOLEAN NOT NULL DEFAULT false,
    "in_default_checklist" BOOLEAN NOT NULL DEFAULT false,
    "builtin" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_requirements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "document_type_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "mandatory" BOOLEAN NOT NULL DEFAULT true,
    "request_status" "document_request_status" NOT NULL DEFAULT 'PENDING',
    "requested_at" DATE,
    "requested_from" TEXT,
    "due_date" DATE,
    "received_at" DATE,
    "unavailable_reason" TEXT,
    "notes" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "requirement_id" UUID,
    "document_type_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "document_number" TEXT,
    "issuer" TEXT,
    "technical_responsible" TEXT,
    "issue_date" DATE,
    "expiry_date" DATE,
    "notes" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" TEXT NOT NULL,
    "change_note" TEXT,
    "uploaded_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_links" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "system_id" UUID,
    "component_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_analyses" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "version_id" UUID,
    "result" "analysis_result" NOT NULL,
    "summary" TEXT NOT NULL,
    "reservations" TEXT,
    "analyzed_on" DATE NOT NULL,
    "analyst_name" TEXT,
    "created_by_user_id" UUID,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "void_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "anamnesis_entries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "category" "anamnesis_category" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "occurred_on" DATE,
    "period_text" TEXT,
    "source" "anamnesis_source" NOT NULL DEFAULT 'INTERVIEW',
    "informant_name" TEXT,
    "informant_role" TEXT,
    "responsible_id" UUID,
    "system_id" UUID,
    "component_id" UUID,
    "recorded_on" DATE NOT NULL,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "anamnesis_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technical_evaluations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "kind" "evaluation_kind" NOT NULL,
    "title" TEXT NOT NULL,
    "campaign_ref" TEXT,
    "evaluated_on" DATE NOT NULL,
    "rating" "evaluation_rating",
    "basis" TEXT,
    "occupation" TEXT,
    "unavailable_info" TEXT,
    "limitations" TEXT,
    "conclusion" TEXT,
    "evaluation_status" "evaluation_status" NOT NULL DEFAULT 'DRAFT',
    "finalized_at" TIMESTAMPTZ(6),
    "finalized_by_user_id" UUID,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "technical_evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_recommendations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "evaluation_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "priority" "recommendation_priority" NOT NULL DEFAULT 'MEDIUM',
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "evaluation_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "evaluation_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,

    CONSTRAINT "evaluation_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_anamnesis" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "evaluation_id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,

    CONSTRAINT "evaluation_anamnesis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_types_organization_id_code_key" ON "document_types"("organization_id", "code");

-- CreateIndex
CREATE INDEX "document_requirements_project_id_status_idx" ON "document_requirements"("project_id", "status");

-- CreateIndex
CREATE INDEX "documents_project_id_status_idx" ON "documents"("project_id", "status");

-- CreateIndex
CREATE INDEX "documents_project_id_expiry_date_idx" ON "documents"("project_id", "expiry_date");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_storage_key_key" ON "document_versions"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_document_id_version_number_key" ON "document_versions"("document_id", "version_number");

-- CreateIndex
CREATE INDEX "document_links_component_id_idx" ON "document_links"("component_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_links_document_id_system_id_key" ON "document_links"("document_id", "system_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_links_document_id_component_id_key" ON "document_links"("document_id", "component_id");

-- CreateIndex
CREATE INDEX "document_analyses_document_id_idx" ON "document_analyses"("document_id");

-- CreateIndex
CREATE INDEX "anamnesis_entries_project_id_category_idx" ON "anamnesis_entries"("project_id", "category");

-- CreateIndex
CREATE INDEX "technical_evaluations_project_id_kind_idx" ON "technical_evaluations"("project_id", "kind");

-- CreateIndex
CREATE INDEX "evaluation_recommendations_evaluation_id_idx" ON "evaluation_recommendations"("evaluation_id");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_documents_evaluation_id_document_id_key" ON "evaluation_documents"("evaluation_id", "document_id");

-- CreateIndex
CREATE UNIQUE INDEX "evaluation_anamnesis_evaluation_id_entry_id_key" ON "evaluation_anamnesis"("evaluation_id", "entry_id");

-- AddForeignKey
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_requirements" ADD CONSTRAINT "document_requirements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_requirements" ADD CONSTRAINT "document_requirements_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_requirements" ADD CONSTRAINT "document_requirements_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "document_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_requirement_id_fkey" FOREIGN KEY ("requirement_id") REFERENCES "document_requirements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "document_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "catalog_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_analyses" ADD CONSTRAINT "document_analyses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_analyses" ADD CONSTRAINT "document_analyses_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_analyses" ADD CONSTRAINT "document_analyses_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anamnesis_entries" ADD CONSTRAINT "anamnesis_entries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anamnesis_entries" ADD CONSTRAINT "anamnesis_entries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anamnesis_entries" ADD CONSTRAINT "anamnesis_entries_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "project_responsibles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anamnesis_entries" ADD CONSTRAINT "anamnesis_entries_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "catalog_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "anamnesis_entries" ADD CONSTRAINT "anamnesis_entries_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technical_evaluations" ADD CONSTRAINT "technical_evaluations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technical_evaluations" ADD CONSTRAINT "technical_evaluations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_recommendations" ADD CONSTRAINT "evaluation_recommendations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_recommendations" ADD CONSTRAINT "evaluation_recommendations_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "technical_evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_documents" ADD CONSTRAINT "evaluation_documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_documents" ADD CONSTRAINT "evaluation_documents_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "technical_evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_documents" ADD CONSTRAINT "evaluation_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_anamnesis" ADD CONSTRAINT "evaluation_anamnesis_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_anamnesis" ADD CONSTRAINT "evaluation_anamnesis_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "technical_evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_anamnesis" ADD CONSTRAINT "evaluation_anamnesis_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "anamnesis_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

