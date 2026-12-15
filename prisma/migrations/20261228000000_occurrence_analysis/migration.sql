-- CreateEnum
CREATE TYPE "occurrence_intensity" AS ENUM ('LOW', 'MODERATE', 'HIGH', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "occurrence_distribution" AS ENUM ('LOCALIZED', 'SCATTERED', 'GENERALIZED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "cause_status" AS ENUM ('HYPOTHESIS', 'INDETERMINATE');

-- CreateEnum
CREATE TYPE "mechanism_status" AS ENUM ('IDENTIFIED', 'HYPOTHESIS');

-- CreateEnum
CREATE TYPE "risk_level" AS ENUM ('NONE', 'LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "evolution_status" AS ENUM ('STABLE', 'PROGRESSING', 'RECURRING', 'NOT_EVALUATED');

-- CreateEnum
CREATE TYPE "investigation_status" AS ENUM ('NEEDED', 'REQUESTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "diagnosis_outcome" AS ENUM ('CONCLUSIVE', 'INCONCLUSIVE');

-- CreateEnum
CREATE TYPE "diagnosis_status" AS ENUM ('DRAFT', 'IN_REVIEW', 'RETURNED', 'APPROVED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "review_decision" AS ENUM ('APPROVED', 'RETURNED');

-- CreateEnum
CREATE TYPE "nonconformity_status" AS ENUM ('OPEN', 'RESOLVED');

-- AlterEnum
ALTER TYPE "option_list" ADD VALUE 'IRREGULARITY_TYPE';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "professional_registry" TEXT,
ADD COLUMN     "technical_reviewer" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "field_occurrences" ADD COLUMN     "analysis_updated_at" TIMESTAMPTZ(6),
ADD COLUMN     "analysis_updated_by_id" UUID,
ADD COLUMN     "cause_basis" TEXT,
ADD COLUMN     "cause_description" TEXT,
ADD COLUMN     "cause_status" "cause_status",
ADD COLUMN     "distribution" "occurrence_distribution",
ADD COLUMN     "evolution" "evolution_status",
ADD COLUMN     "evolution_evidence" TEXT,
ADD COLUMN     "extent_description" TEXT,
ADD COLUMN     "extent_unit" TEXT,
ADD COLUMN     "extent_value" DECIMAL(14,3),
ADD COLUMN     "intensity" "occurrence_intensity",
ADD COLUMN     "irregularity_type_id" UUID,
ADD COLUMN     "manifestation_text" TEXT,
ADD COLUMN     "mechanism_description" TEXT,
ADD COLUMN     "mechanism_status" "mechanism_status",
ADD COLUMN     "norm_reference" TEXT,
ADD COLUMN     "observed_effects" TEXT,
ADD COLUMN     "point_location_id" UUID,
ADD COLUMN     "potential_effects" TEXT,
ADD COLUMN     "previous_occurrence_id" UUID,
ADD COLUMN     "public_code" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "risk_description" TEXT,
ADD COLUMN     "risk_functionality" "risk_level",
ADD COLUMN     "risk_habitability" "risk_level",
ADD COLUMN     "risk_safety" "risk_level",
ADD COLUMN     "seq" SERIAL NOT NULL;

-- CreateTable
CREATE TABLE "occurrence_classifications" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "classification_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "occurrence_classifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "occurrence_norm_sections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "occurrence_norm_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "occurrence_documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "note" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "occurrence_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "occurrence_investigations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "specialty" TEXT,
    "justification" TEXT NOT NULL,
    "referred_to" TEXT,
    "investigation_status" "investigation_status" NOT NULL DEFAULT 'NEEDED',
    "requested_on" DATE,
    "due_on" DATE,
    "completed_on" DATE,
    "result_summary" TEXT,
    "document_id" UUID,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "occurrence_investigations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "occurrence_diagnoses" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "outcome" "diagnosis_outcome",
    "conclusion" TEXT,
    "basis" TEXT,
    "inconclusive_reason" TEXT,
    "prognosis_evolution" TEXT,
    "prognosis_consequences" TEXT,
    "prognosis_basis" TEXT,
    "diagnosis_status" "diagnosis_status" NOT NULL DEFAULT 'DRAFT',
    "author_id" UUID NOT NULL,
    "submitted_by_id" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "approver_registry" TEXT,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "occurrence_diagnoses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagnosis_reviews" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "diagnosis_id" UUID NOT NULL,
    "decision" "review_decision" NOT NULL,
    "comments" TEXT,
    "reviewer_id" UUID NOT NULL,
    "reviewer_registry" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diagnosis_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_nonconformities" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "public_code" TEXT NOT NULL DEFAULT '',
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "campaign_id" UUID,
    "document_id" UUID,
    "requirement_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "norm_reference" TEXT,
    "norm_section_id" UUID,
    "nc_status" "nonconformity_status" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "resolved_at" TIMESTAMPTZ(6),
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_nonconformities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "occurrence_classifications_occurrence_id_classification_id_key" ON "occurrence_classifications"("occurrence_id", "classification_id");

-- CreateIndex
CREATE UNIQUE INDEX "occurrence_norm_sections_occurrence_id_section_id_key" ON "occurrence_norm_sections"("occurrence_id", "section_id");

-- CreateIndex
CREATE UNIQUE INDEX "occurrence_documents_occurrence_id_document_id_key" ON "occurrence_documents"("occurrence_id", "document_id");

-- CreateIndex
CREATE INDEX "occurrence_investigations_occurrence_id_idx" ON "occurrence_investigations"("occurrence_id");

-- CreateIndex
CREATE UNIQUE INDEX "occurrence_diagnoses_occurrence_id_revision_key" ON "occurrence_diagnoses"("occurrence_id", "revision");

-- CreateIndex
CREATE INDEX "diagnosis_reviews_diagnosis_id_idx" ON "diagnosis_reviews"("diagnosis_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_nonconformities_seq_key" ON "document_nonconformities"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "document_nonconformities_public_code_key" ON "document_nonconformities"("public_code");

-- CreateIndex
CREATE INDEX "document_nonconformities_organization_id_project_id_idx" ON "document_nonconformities"("organization_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "field_occurrences_seq_key" ON "field_occurrences"("seq");

-- CreateIndex
-- RF-054: identificador público das ocorrências já existentes (as novas recebem pelo gatilho).
UPDATE "field_occurrences" SET "public_code" = 'OCR-' || lpad("seq"::text, 6, '0') WHERE "public_code" = '';

CREATE UNIQUE INDEX "field_occurrences_public_code_key" ON "field_occurrences"("public_code");

-- AddForeignKey
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_irregularity_type_id_fkey" FOREIGN KEY ("irregularity_type_id") REFERENCES "option_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_point_location_id_fkey" FOREIGN KEY ("point_location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_previous_occurrence_id_fkey" FOREIGN KEY ("previous_occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_classifications" ADD CONSTRAINT "occurrence_classifications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_classifications" ADD CONSTRAINT "occurrence_classifications_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_classifications" ADD CONSTRAINT "occurrence_classifications_classification_id_fkey" FOREIGN KEY ("classification_id") REFERENCES "technical_classifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_norm_sections" ADD CONSTRAINT "occurrence_norm_sections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_norm_sections" ADD CONSTRAINT "occurrence_norm_sections_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_norm_sections" ADD CONSTRAINT "occurrence_norm_sections_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "norm_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_documents" ADD CONSTRAINT "occurrence_documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_documents" ADD CONSTRAINT "occurrence_documents_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_documents" ADD CONSTRAINT "occurrence_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_investigations" ADD CONSTRAINT "occurrence_investigations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_investigations" ADD CONSTRAINT "occurrence_investigations_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_investigations" ADD CONSTRAINT "occurrence_investigations_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_diagnoses" ADD CONSTRAINT "occurrence_diagnoses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occurrence_diagnoses" ADD CONSTRAINT "occurrence_diagnoses_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnosis_reviews" ADD CONSTRAINT "diagnosis_reviews_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnosis_reviews" ADD CONSTRAINT "diagnosis_reviews_diagnosis_id_fkey" FOREIGN KEY ("diagnosis_id") REFERENCES "occurrence_diagnoses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_nonconformities" ADD CONSTRAINT "document_nonconformities_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_nonconformities" ADD CONSTRAINT "document_nonconformities_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_nonconformities" ADD CONSTRAINT "document_nonconformities_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_nonconformities" ADD CONSTRAINT "document_nonconformities_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_nonconformities" ADD CONSTRAINT "document_nonconformities_requirement_id_fkey" FOREIGN KEY ("requirement_id") REFERENCES "document_requirements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_nonconformities" ADD CONSTRAINT "document_nonconformities_norm_section_id_fkey" FOREIGN KEY ("norm_section_id") REFERENCES "norm_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

