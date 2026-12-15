-- CreateEnum
CREATE TYPE "priority_level" AS ENUM ('P1', 'P2', 'P3');

-- CreateEnum
CREATE TYPE "assessment_status" AS ENUM ('PROPOSED', 'VALIDATED', 'SUPERSEDED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "recommendation_kind" AS ENUM ('CORRECTIVE', 'PREVENTIVE', 'INVESTIGATIVE');

-- AlterTable
ALTER TABLE "field_occurrences" ADD COLUMN     "current_priority" "priority_level",
ADD COLUMN     "immediate_risk" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "priority_deadline" DATE;

-- AlterTable
ALTER TABLE "occurrence_diagnoses" ADD COLUMN     "cause_snapshot" JSONB,
ADD COLUMN     "evidence_snapshot" JSONB,
ADD COLUMN     "limitations" TEXT;

-- CreateTable
CREATE TABLE "priority_criteria" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "level" "priority_level" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "norm_section_id" UUID,
    "norm_reference" TEXT,
    "builtin" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "priority_criteria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_methodologies" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "probability_label" TEXT NOT NULL DEFAULT 'Probabilidade',
    "consequence_label" TEXT NOT NULL DEFAULT 'Consequência',
    "probability_levels" TEXT[],
    "consequence_levels" TEXT[],
    "bands" JSONB NOT NULL,
    "builtin" BOOLEAN NOT NULL DEFAULT false,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "risk_methodologies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "priority_assessments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "priority" "priority_level" NOT NULL,
    "criterion_id" UUID,
    "justification" TEXT,
    "treatment_deadline" DATE,
    "deadline_note" TEXT,
    "immediate_risk" BOOLEAN NOT NULL DEFAULT false,
    "immediate_measures" TEXT,
    "reclassification_reason" TEXT,
    "methodology_id" UUID,
    "probability_level" INTEGER,
    "consequence_level" INTEGER,
    "risk_score" INTEGER,
    "risk_band" TEXT,
    "assessment_status" "assessment_status" NOT NULL DEFAULT 'PROPOSED',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ(6),
    "superseded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "priority_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "safety_communications" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "communicated_at" TIMESTAMPTZ(6) NOT NULL,
    "communicated_to" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "measures_taken" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "safety_communications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technical_recommendations" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "public_code" TEXT NOT NULL DEFAULT '',
    "organization_id" UUID NOT NULL,
    "occurrence_id" UUID NOT NULL,
    "kind" "recommendation_kind" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "suggested_deadline" DATE,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "technical_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagnosis_scenarios" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "diagnosis_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "assumption" TEXT,
    "expected_evolution" TEXT NOT NULL,
    "consequences" TEXT,
    "horizon" TEXT,
    "basis" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "diagnosis_scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "priority_criteria_organization_id_level_idx" ON "priority_criteria"("organization_id", "level");

-- CreateIndex
CREATE UNIQUE INDEX "risk_methodologies_organization_id_code_key" ON "risk_methodologies"("organization_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "priority_assessments_occurrence_id_revision_key" ON "priority_assessments"("occurrence_id", "revision");

-- CreateIndex
CREATE INDEX "safety_communications_occurrence_id_idx" ON "safety_communications"("occurrence_id");

-- CreateIndex
CREATE UNIQUE INDEX "technical_recommendations_seq_key" ON "technical_recommendations"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "technical_recommendations_public_code_key" ON "technical_recommendations"("public_code");

-- CreateIndex
CREATE INDEX "technical_recommendations_occurrence_id_idx" ON "technical_recommendations"("occurrence_id");

-- CreateIndex
CREATE INDEX "diagnosis_scenarios_diagnosis_id_idx" ON "diagnosis_scenarios"("diagnosis_id");

-- AddForeignKey
ALTER TABLE "priority_criteria" ADD CONSTRAINT "priority_criteria_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "priority_criteria" ADD CONSTRAINT "priority_criteria_norm_section_id_fkey" FOREIGN KEY ("norm_section_id") REFERENCES "norm_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_methodologies" ADD CONSTRAINT "risk_methodologies_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "priority_assessments" ADD CONSTRAINT "priority_assessments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "priority_assessments" ADD CONSTRAINT "priority_assessments_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "priority_assessments" ADD CONSTRAINT "priority_assessments_criterion_id_fkey" FOREIGN KEY ("criterion_id") REFERENCES "priority_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "priority_assessments" ADD CONSTRAINT "priority_assessments_methodology_id_fkey" FOREIGN KEY ("methodology_id") REFERENCES "risk_methodologies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_communications" ADD CONSTRAINT "safety_communications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_communications" ADD CONSTRAINT "safety_communications_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technical_recommendations" ADD CONSTRAINT "technical_recommendations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technical_recommendations" ADD CONSTRAINT "technical_recommendations_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnosis_scenarios" ADD CONSTRAINT "diagnosis_scenarios_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnosis_scenarios" ADD CONSTRAINT "diagnosis_scenarios_diagnosis_id_fkey" FOREIGN KEY ("diagnosis_id") REFERENCES "occurrence_diagnoses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

