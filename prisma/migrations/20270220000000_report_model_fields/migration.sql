-- Laudo no modelo completo (NBR 16747): campos redigidos pelo responsável técnico em cada revisão.
ALTER TABLE "report_revisions" ADD COLUMN "objective" TEXT;
ALTER TABLE "report_revisions" ADD COLUMN "site_representative" TEXT;
ALTER TABLE "report_revisions" ADD COLUMN "document_analysis" TEXT;
ALTER TABLE "report_revisions" ADD COLUMN "overall_opinion" TEXT;
