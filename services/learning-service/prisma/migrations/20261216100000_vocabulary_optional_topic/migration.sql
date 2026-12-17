ALTER TABLE "vocabularies" ALTER COLUMN "topic_id" DROP NOT NULL;

CREATE UNIQUE INDEX "vocabularies_active_unassigned_word_key"
ON "vocabularies" ("normalized_word")
WHERE "topic_id" IS NULL AND "deleted_at" IS NULL;
