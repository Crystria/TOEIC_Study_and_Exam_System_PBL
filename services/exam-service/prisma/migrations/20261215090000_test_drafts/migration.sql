ALTER TABLE "tests" ADD COLUMN "test_code" TEXT,
  ADD COLUMN "source" TEXT,
  ADD COLUMN "is_draft" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "tests_test_code_key" ON "tests"("test_code");
