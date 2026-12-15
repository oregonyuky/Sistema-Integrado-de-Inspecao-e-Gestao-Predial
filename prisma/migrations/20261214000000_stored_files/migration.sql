-- Arquivos (anexos e fotos) guardados no banco quando STORAGE_DRIVER=database (hospedagem sem disco permanente).
CREATE TABLE "stored_files" (
    "key" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "stored_files_size_matches" CHECK ("size_bytes" = octet_length("data"))
);
