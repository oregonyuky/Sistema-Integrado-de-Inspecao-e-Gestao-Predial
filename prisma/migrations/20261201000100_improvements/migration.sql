-- Melhorias (dez/2026): listas personalizáveis, intervenções, hierarquia NH01–NH05 e parametrização.

-- CreateEnum
CREATE TYPE "option_list" AS ENUM ('LOCATION_TYPE', 'AREA_CATEGORY', 'INTERVENTION_TYPE');

-- CreateEnum
CREATE TYPE "intervention_progress" AS ENUM ('PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "field_kind" AS ENUM ('TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SELECT');

-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "custom_type_id" UUID;

-- AlterTable
ALTER TABLE "components" ADD COLUMN     "location_system_id" UUID,
ADD COLUMN     "params" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "option_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "list" "option_list" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "builtin" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "option_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interventions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "type_id" UUID NOT NULL,
    "location_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "start_date" DATE,
    "end_date" DATE,
    "progress" "intervention_progress" NOT NULL DEFAULT 'PLANNED',
    "notes" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intervention_areas" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "intervention_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "area_m2" DECIMAL(14,2),
    "description" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "intervention_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intervention_components" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "intervention_id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "notes" TEXT,

    CONSTRAINT "intervention_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrated_systems" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "system_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "integrated_systems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_systems" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "system_id" UUID NOT NULL,
    "integrated_system_id" UUID,
    "notes" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "location_systems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog_type_fields" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "type_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "field_kind" NOT NULL,
    "unit" TEXT,
    "options" TEXT[],
    "required" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "catalog_type_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "component_criteria" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "response_type" "criterion_response" NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "unit" TEXT,
    "min_value" DECIMAL(14,4),
    "max_value" DECIMAL(14,4),
    "options" TEXT[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "component_criteria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "component_criterion_exclusions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "criterion_id" UUID NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "component_criterion_exclusions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "component_photos" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" TEXT NOT NULL,
    "caption" TEXT,
    "uploaded_by_user_id" UUID,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "component_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "option_items_organization_id_list_status_idx" ON "option_items"("organization_id", "list", "status");

-- CreateIndex
CREATE UNIQUE INDEX "option_items_organization_id_list_code_key" ON "option_items"("organization_id", "list", "code");

-- CreateIndex
CREATE INDEX "interventions_organization_id_project_id_idx" ON "interventions"("organization_id", "project_id");

-- CreateIndex
CREATE INDEX "interventions_project_id_status_idx" ON "interventions"("project_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "intervention_areas_intervention_id_category_id_key" ON "intervention_areas"("intervention_id", "category_id");

-- CreateIndex
CREATE INDEX "intervention_components_component_id_idx" ON "intervention_components"("component_id");

-- CreateIndex
CREATE UNIQUE INDEX "intervention_components_intervention_id_component_id_key" ON "intervention_components"("intervention_id", "component_id");

-- CreateIndex
CREATE UNIQUE INDEX "integrated_systems_project_id_name_key" ON "integrated_systems"("project_id", "name");

-- CreateIndex
CREATE INDEX "location_systems_organization_id_project_id_idx" ON "location_systems"("organization_id", "project_id");

-- CreateIndex
CREATE INDEX "location_systems_integrated_system_id_idx" ON "location_systems"("integrated_system_id");

-- CreateIndex
CREATE UNIQUE INDEX "location_systems_location_id_system_id_key" ON "location_systems"("location_id", "system_id");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_type_fields_type_id_code_key" ON "catalog_type_fields"("type_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "component_criteria_component_id_code_key" ON "component_criteria"("component_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "component_criterion_exclusions_component_id_criterion_id_key" ON "component_criterion_exclusions"("component_id", "criterion_id");

-- CreateIndex
CREATE UNIQUE INDEX "component_photos_storage_key_key" ON "component_photos"("storage_key");

-- CreateIndex
CREATE INDEX "component_photos_component_id_idx" ON "component_photos"("component_id");

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_custom_type_id_fkey" FOREIGN KEY ("custom_type_id") REFERENCES "option_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "components" ADD CONSTRAINT "components_location_system_id_fkey" FOREIGN KEY ("location_system_id") REFERENCES "location_systems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "option_items" ADD CONSTRAINT "option_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "option_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_areas" ADD CONSTRAINT "intervention_areas_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_areas" ADD CONSTRAINT "intervention_areas_intervention_id_fkey" FOREIGN KEY ("intervention_id") REFERENCES "interventions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_areas" ADD CONSTRAINT "intervention_areas_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "option_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_components" ADD CONSTRAINT "intervention_components_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_components" ADD CONSTRAINT "intervention_components_intervention_id_fkey" FOREIGN KEY ("intervention_id") REFERENCES "interventions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_components" ADD CONSTRAINT "intervention_components_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrated_systems" ADD CONSTRAINT "integrated_systems_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrated_systems" ADD CONSTRAINT "integrated_systems_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrated_systems" ADD CONSTRAINT "integrated_systems_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "catalog_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_systems" ADD CONSTRAINT "location_systems_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_systems" ADD CONSTRAINT "location_systems_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_systems" ADD CONSTRAINT "location_systems_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_systems" ADD CONSTRAINT "location_systems_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "catalog_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_systems" ADD CONSTRAINT "location_systems_integrated_system_id_fkey" FOREIGN KEY ("integrated_system_id") REFERENCES "integrated_systems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_type_fields" ADD CONSTRAINT "catalog_type_fields_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_type_fields" ADD CONSTRAINT "catalog_type_fields_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "catalog_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_criteria" ADD CONSTRAINT "component_criteria_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_criteria" ADD CONSTRAINT "component_criteria_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_criterion_exclusions" ADD CONSTRAINT "component_criterion_exclusions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_criterion_exclusions" ADD CONSTRAINT "component_criterion_exclusions_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_criterion_exclusions" ADD CONSTRAINT "component_criterion_exclusions_criterion_id_fkey" FOREIGN KEY ("criterion_id") REFERENCES "inspection_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_photos" ADD CONSTRAINT "component_photos_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "component_photos" ADD CONSTRAINT "component_photos_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

