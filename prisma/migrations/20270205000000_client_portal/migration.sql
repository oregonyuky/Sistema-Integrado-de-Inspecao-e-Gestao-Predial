-- CreateEnum
CREATE TYPE "client_request_status" AS ENUM ('RECEIVED', 'ACCEPTED', 'LINKED', 'DISMISSED');

-- CreateTable
CREATE TABLE "client_requests" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "public_code" TEXT NOT NULL DEFAULT '',
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "location_text" TEXT,
    "file_name" TEXT,
    "mime_type" TEXT,
    "size_bytes" INTEGER,
    "sha256" VARCHAR(64),
    "storage_key" TEXT,
    "request_status" "client_request_status" NOT NULL DEFAULT 'RECEIVED',
    "linked_occurrence_id" UUID,
    "triage_note" TEXT,
    "triaged_by_id" UUID,
    "triaged_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_comments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "author_id" UUID NOT NULL,
    "from_client" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_requests_seq_key" ON "client_requests"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "client_requests_public_code_key" ON "client_requests"("public_code");

-- CreateIndex
CREATE UNIQUE INDEX "client_requests_storage_key_key" ON "client_requests"("storage_key");

-- CreateIndex
CREATE INDEX "client_requests_project_id_idx" ON "client_requests"("project_id");

-- CreateIndex
CREATE INDEX "portal_comments_entity_type_entity_id_idx" ON "portal_comments"("entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_comments" ADD CONSTRAINT "portal_comments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_comments" ADD CONSTRAINT "portal_comments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

