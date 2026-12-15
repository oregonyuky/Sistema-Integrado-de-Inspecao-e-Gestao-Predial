-- CreateEnum
CREATE TYPE "campaign_status" AS ENUM ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "campaign_role" AS ENUM ('LEAD', 'INSPECTOR', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "coverage_status" AS ENUM ('PENDING', 'COMPLETE', 'PARTIAL', 'INACCESSIBLE', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "condition_rating" AS ENUM ('GOOD', 'FAIR', 'POOR', 'CRITICAL');

-- CreateEnum
CREATE TYPE "transcript_status" AS ENUM ('NONE', 'DRAFT', 'REVIEWED');

-- CreateEnum
CREATE TYPE "weather_kind" AS ENUM ('CLEAR', 'CLOUDY', 'RAIN', 'AFTER_RAIN', 'WINDY', 'OTHER');

-- CreateEnum
CREATE TYPE "sync_result" AS ENUM ('APPLIED', 'CONFLICT', 'REJECTED');

-- CreateEnum
CREATE TYPE "conflict_status" AS ENUM ('OPEN', 'KEPT_SERVER', 'APPLIED_CLIENT');

-- CreateTable
CREATE TABLE "inspection_campaigns" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "scope_description" TEXT NOT NULL,
    "planned_start" DATE NOT NULL,
    "planned_end" DATE NOT NULL,
    "campaign_status" "campaign_status" NOT NULL DEFAULT 'PLANNED',
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),
    "cancel_reason" TEXT,
    "notes" TEXT,
    "route_generated_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inspection_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_members" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "campaign_role" NOT NULL DEFAULT 'INSPECTOR',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_scope_areas" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "building_id" UUID,
    "location_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_scope_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_scope_systems" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "system_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_scope_systems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_records" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "component_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "in_scope" BOOLEAN NOT NULL DEFAULT true,
    "coverage" "coverage_status" NOT NULL DEFAULT 'PENDING',
    "coverage_justification" TEXT,
    "evaluated_parts" TEXT,
    "coverage_limitations" TEXT,
    "access_limitation_id" UUID,
    "condition" "condition_rating",
    "condition_notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "device_updated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inspection_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "criterion_answers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "criterion_id" UUID,
    "own_criterion_id" UUID,
    "criterion_code" TEXT NOT NULL,
    "criterion_label" TEXT NOT NULL,
    "value" JSONB,
    "not_applicable" BOOLEAN NOT NULL DEFAULT false,
    "na_justification" TEXT,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "device_updated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "criterion_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_occurrences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "manifestation_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "location_detail" TEXT,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "gps_accuracy_m" DECIMAL(10,2),
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "device_created_at" TIMESTAMPTZ(6),
    "device_updated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "field_occurrences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instruments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "manufacturer" TEXT,
    "model" TEXT,
    "serial_number" TEXT,
    "calibrated_on" DATE,
    "calibration_due_on" DATE,
    "certificate_ref" TEXT,
    "notes" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "instruments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_measurements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "occurrence_id" UUID,
    "quantity" TEXT NOT NULL,
    "value" DECIMAL(18,6) NOT NULL,
    "unit" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "location_detail" TEXT NOT NULL,
    "instrument_id" UUID,
    "measured_at" TIMESTAMPTZ(6) NOT NULL,
    "notes" TEXT,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "gps_accuracy_m" DECIMAL(10,2),
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "device_created_at" TIMESTAMPTZ(6),
    "device_updated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "field_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_photos" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "occurrence_id" UUID,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" TEXT NOT NULL,
    "caption" TEXT,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "gps_accuracy_m" DECIMAL(10,2),
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "device_created_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "field_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photo_annotations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "photo_id" UUID NOT NULL,
    "shapes" JSONB NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" TEXT NOT NULL,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "device_created_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "photo_annotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_audios" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "occurrence_id" UUID,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" TEXT NOT NULL,
    "duration_sec" DECIMAL(8,1),
    "transcript" TEXT,
    "transcript_status" "transcript_status" NOT NULL DEFAULT 'NONE',
    "transcript_reviewed_by_id" UUID,
    "transcript_reviewed_at" TIMESTAMPTZ(6),
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "device_created_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "field_audios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "environment_readings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "observed_at" TIMESTAMPTZ(6) NOT NULL,
    "weather" "weather_kind" NOT NULL,
    "temperature_c" DECIMAL(5,1),
    "humidity_pct" DECIMAL(5,1),
    "recent_rain" BOOLEAN,
    "notes" TEXT,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "device_created_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "environment_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_limitations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "building_id" UUID,
    "location_id" UUID,
    "justification" TEXT NOT NULL,
    "status" "record_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "device_created_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "access_limitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_operations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "op_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "entity_id" UUID,
    "result" "sync_result" NOT NULL,
    "message" TEXT,
    "device_at" TIMESTAMPTZ(6),
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_conflicts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "op_id" UUID NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "fields" JSONB NOT NULL,
    "submitted_by_id" UUID NOT NULL,
    "status" "conflict_status" NOT NULL DEFAULT 'OPEN',
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_conflicts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inspection_campaigns_organization_id_project_id_idx" ON "inspection_campaigns"("organization_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "inspection_campaigns_project_id_code_key" ON "inspection_campaigns"("project_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_members_campaign_id_user_id_key" ON "campaign_members"("campaign_id", "user_id");

-- CreateIndex
CREATE INDEX "campaign_scope_areas_campaign_id_idx" ON "campaign_scope_areas"("campaign_id");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_scope_systems_campaign_id_system_id_key" ON "campaign_scope_systems"("campaign_id", "system_id");

-- CreateIndex
CREATE INDEX "inspection_records_organization_id_campaign_id_idx" ON "inspection_records"("organization_id", "campaign_id");

-- CreateIndex
CREATE UNIQUE INDEX "inspection_records_campaign_id_component_id_key" ON "inspection_records"("campaign_id", "component_id");

-- CreateIndex
CREATE UNIQUE INDEX "criterion_answers_record_id_criterion_id_key" ON "criterion_answers"("record_id", "criterion_id");

-- CreateIndex
CREATE UNIQUE INDEX "criterion_answers_record_id_own_criterion_id_key" ON "criterion_answers"("record_id", "own_criterion_id");

-- CreateIndex
CREATE INDEX "field_occurrences_record_id_idx" ON "field_occurrences"("record_id");

-- CreateIndex
CREATE UNIQUE INDEX "instruments_organization_id_code_key" ON "instruments"("organization_id", "code");

-- CreateIndex
CREATE INDEX "field_measurements_record_id_idx" ON "field_measurements"("record_id");

-- CreateIndex
CREATE UNIQUE INDEX "field_photos_storage_key_key" ON "field_photos"("storage_key");

-- CreateIndex
CREATE INDEX "field_photos_record_id_idx" ON "field_photos"("record_id");

-- CreateIndex
CREATE UNIQUE INDEX "photo_annotations_storage_key_key" ON "photo_annotations"("storage_key");

-- CreateIndex
CREATE INDEX "photo_annotations_photo_id_idx" ON "photo_annotations"("photo_id");

-- CreateIndex
CREATE UNIQUE INDEX "field_audios_storage_key_key" ON "field_audios"("storage_key");

-- CreateIndex
CREATE INDEX "field_audios_record_id_idx" ON "field_audios"("record_id");

-- CreateIndex
CREATE INDEX "environment_readings_campaign_id_idx" ON "environment_readings"("campaign_id");

-- CreateIndex
CREATE INDEX "access_limitations_campaign_id_idx" ON "access_limitations"("campaign_id");

-- CreateIndex
CREATE UNIQUE INDEX "sync_operations_op_id_key" ON "sync_operations"("op_id");

-- CreateIndex
CREATE INDEX "sync_operations_campaign_id_received_at_idx" ON "sync_operations"("campaign_id", "received_at");

-- CreateIndex
CREATE INDEX "sync_conflicts_campaign_id_status_idx" ON "sync_conflicts"("campaign_id", "status");

-- AddForeignKey
ALTER TABLE "inspection_campaigns" ADD CONSTRAINT "inspection_campaigns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_campaigns" ADD CONSTRAINT "inspection_campaigns_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_members" ADD CONSTRAINT "campaign_members_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_members" ADD CONSTRAINT "campaign_members_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_members" ADD CONSTRAINT "campaign_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_scope_areas" ADD CONSTRAINT "campaign_scope_areas_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_scope_areas" ADD CONSTRAINT "campaign_scope_areas_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_scope_areas" ADD CONSTRAINT "campaign_scope_areas_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_scope_areas" ADD CONSTRAINT "campaign_scope_areas_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_scope_systems" ADD CONSTRAINT "campaign_scope_systems_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_scope_systems" ADD CONSTRAINT "campaign_scope_systems_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_scope_systems" ADD CONSTRAINT "campaign_scope_systems_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "catalog_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_access_limitation_id_fkey" FOREIGN KEY ("access_limitation_id") REFERENCES "access_limitations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_answers" ADD CONSTRAINT "criterion_answers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_answers" ADD CONSTRAINT "criterion_answers_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "inspection_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_answers" ADD CONSTRAINT "criterion_answers_criterion_id_fkey" FOREIGN KEY ("criterion_id") REFERENCES "inspection_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_answers" ADD CONSTRAINT "criterion_answers_own_criterion_id_fkey" FOREIGN KEY ("own_criterion_id") REFERENCES "component_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "inspection_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_manifestation_id_fkey" FOREIGN KEY ("manifestation_id") REFERENCES "manifestations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instruments" ADD CONSTRAINT "instruments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_measurements" ADD CONSTRAINT "field_measurements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_measurements" ADD CONSTRAINT "field_measurements_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "inspection_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_measurements" ADD CONSTRAINT "field_measurements_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_measurements" ADD CONSTRAINT "field_measurements_instrument_id_fkey" FOREIGN KEY ("instrument_id") REFERENCES "instruments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_photos" ADD CONSTRAINT "field_photos_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_photos" ADD CONSTRAINT "field_photos_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "inspection_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_photos" ADD CONSTRAINT "field_photos_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo_annotations" ADD CONSTRAINT "photo_annotations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo_annotations" ADD CONSTRAINT "photo_annotations_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "field_photos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_audios" ADD CONSTRAINT "field_audios_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_audios" ADD CONSTRAINT "field_audios_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "inspection_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_audios" ADD CONSTRAINT "field_audios_occurrence_id_fkey" FOREIGN KEY ("occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environment_readings" ADD CONSTRAINT "environment_readings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environment_readings" ADD CONSTRAINT "environment_readings_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_limitations" ADD CONSTRAINT "access_limitations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_limitations" ADD CONSTRAINT "access_limitations_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_limitations" ADD CONSTRAINT "access_limitations_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_limitations" ADD CONSTRAINT "access_limitations_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_conflicts" ADD CONSTRAINT "sync_conflicts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_conflicts" ADD CONSTRAINT "sync_conflicts_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

