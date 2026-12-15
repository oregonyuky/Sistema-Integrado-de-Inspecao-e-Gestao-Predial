-- CreateEnum
CREATE TYPE "renovation_phase" AS ENUM ('PLANNING', 'CONTRACTING', 'IN_PROGRESS', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "renovation_role" AS ENUM ('DESIGNER', 'EXECUTOR', 'SUPERVISOR', 'OTHER');

-- CreateEnum
CREATE TYPE "renovation_doc_purpose" AS ENUM ('PROJECT', 'DELIVERY', 'OTHER');

-- CreateTable
CREATE TABLE "renovations" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "public_code" TEXT NOT NULL DEFAULT '',
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "need" TEXT NOT NULL,
    "scope" TEXT,
    "limits" TEXT,
    "memorial" TEXT,
    "phase" "renovation_phase" NOT NULL DEFAULT 'PLANNING',
    "cancel_reason" TEXT,
    "accepted_at" DATE,
    "accepted_by_name" TEXT,
    "accepted_by_role" TEXT,
    "acceptance_notes" TEXT,
    "acceptance_recorded_by_id" UUID,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "renovations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renovation_recommendations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "renovation_id" UUID NOT NULL,
    "recommendation_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "renovation_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renovation_responsibles" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "renovation_id" UUID NOT NULL,
    "responsible_id" UUID NOT NULL,
    "role" "renovation_role" NOT NULL,
    "role_detail" TEXT,
    "document_kind" TEXT NOT NULL,
    "document_number" TEXT NOT NULL,
    "document_id" UUID,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "renovation_responsibles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renovation_documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "renovation_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "purpose" "renovation_doc_purpose" NOT NULL,
    "note" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "renovation_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renovation_proposals" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "renovation_id" UUID NOT NULL,
    "supplier" TEXT NOT NULL,
    "technical_summary" TEXT NOT NULL,
    "technical_score" INTEGER,
    "price" DECIMAL(14,2) NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "payment_terms" TEXT,
    "warranty_months" INTEGER,
    "valid_until" DATE,
    "document_id" UUID,
    "selected" BOOLEAN NOT NULL DEFAULT false,
    "selection_reason" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "renovation_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renovation_stages" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "renovation_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "planned_start" DATE NOT NULL,
    "planned_end" DATE NOT NULL,
    "weight" DECIMAL(6,2) NOT NULL DEFAULT 1,
    "progress_pct" INTEGER NOT NULL DEFAULT 0,
    "actual_start" DATE,
    "actual_end" DATE,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "renovation_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renovation_budget_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "renovation_id" UUID NOT NULL,
    "stage_id" UUID,
    "description" TEXT NOT NULL,
    "estimated_cost" DECIMAL(14,2),
    "contracted_cost" DECIMAL(14,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "renovation_budget_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renovation_progress" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "renovation_id" UUID NOT NULL,
    "stage_id" UUID NOT NULL,
    "reported_on" DATE NOT NULL,
    "progress_pct" INTEGER NOT NULL,
    "notes" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "renovation_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renovation_evidences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "progress_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" TEXT NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "renovation_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "renovations_seq_key" ON "renovations"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "renovations_public_code_key" ON "renovations"("public_code");

-- CreateIndex
CREATE INDEX "renovations_project_id_idx" ON "renovations"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "renovation_recommendations_renovation_id_recommendation_id_key" ON "renovation_recommendations"("renovation_id", "recommendation_id");

-- CreateIndex
CREATE UNIQUE INDEX "renovation_documents_renovation_id_document_id_purpose_key" ON "renovation_documents"("renovation_id", "document_id", "purpose");

-- CreateIndex
CREATE INDEX "renovation_progress_stage_id_reported_on_idx" ON "renovation_progress"("stage_id", "reported_on");

-- CreateIndex
CREATE UNIQUE INDEX "renovation_evidences_storage_key_key" ON "renovation_evidences"("storage_key");

-- AddForeignKey
ALTER TABLE "renovations" ADD CONSTRAINT "renovations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovations" ADD CONSTRAINT "renovations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_recommendations" ADD CONSTRAINT "renovation_recommendations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_recommendations" ADD CONSTRAINT "renovation_recommendations_renovation_id_fkey" FOREIGN KEY ("renovation_id") REFERENCES "renovations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_recommendations" ADD CONSTRAINT "renovation_recommendations_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "technical_recommendations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_responsibles" ADD CONSTRAINT "renovation_responsibles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_responsibles" ADD CONSTRAINT "renovation_responsibles_renovation_id_fkey" FOREIGN KEY ("renovation_id") REFERENCES "renovations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_responsibles" ADD CONSTRAINT "renovation_responsibles_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "project_responsibles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_responsibles" ADD CONSTRAINT "renovation_responsibles_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_documents" ADD CONSTRAINT "renovation_documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_documents" ADD CONSTRAINT "renovation_documents_renovation_id_fkey" FOREIGN KEY ("renovation_id") REFERENCES "renovations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_documents" ADD CONSTRAINT "renovation_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_proposals" ADD CONSTRAINT "renovation_proposals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_proposals" ADD CONSTRAINT "renovation_proposals_renovation_id_fkey" FOREIGN KEY ("renovation_id") REFERENCES "renovations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_proposals" ADD CONSTRAINT "renovation_proposals_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_stages" ADD CONSTRAINT "renovation_stages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_stages" ADD CONSTRAINT "renovation_stages_renovation_id_fkey" FOREIGN KEY ("renovation_id") REFERENCES "renovations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_budget_items" ADD CONSTRAINT "renovation_budget_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_budget_items" ADD CONSTRAINT "renovation_budget_items_renovation_id_fkey" FOREIGN KEY ("renovation_id") REFERENCES "renovations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_budget_items" ADD CONSTRAINT "renovation_budget_items_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "renovation_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_progress" ADD CONSTRAINT "renovation_progress_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_progress" ADD CONSTRAINT "renovation_progress_renovation_id_fkey" FOREIGN KEY ("renovation_id") REFERENCES "renovations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_progress" ADD CONSTRAINT "renovation_progress_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "renovation_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_evidences" ADD CONSTRAINT "renovation_evidences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renovation_evidences" ADD CONSTRAINT "renovation_evidences_progress_id_fkey" FOREIGN KEY ("progress_id") REFERENCES "renovation_progress"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

