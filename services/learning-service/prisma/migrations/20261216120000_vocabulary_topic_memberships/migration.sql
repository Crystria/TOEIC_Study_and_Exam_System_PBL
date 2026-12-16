BEGIN;

LOCK TABLE "vocabularies" IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE "vocabulary_topic_memberships" (
    "vocabulary_id" TEXT NOT NULL,
    "topic_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "vocabulary_topic_memberships_pkey" PRIMARY KEY ("vocabulary_id", "topic_id"),
    CONSTRAINT "vocabulary_topic_memberships_vocabulary_id_fkey"
        FOREIGN KEY ("vocabulary_id") REFERENCES "vocabularies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "vocabulary_topic_memberships_topic_id_fkey"
        FOREIGN KEY ("topic_id") REFERENCES "vocabulary_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "vocabulary_topic_memberships_topic_id_idx" ON "vocabulary_topic_memberships"("topic_id");

INSERT INTO "vocabulary_topic_memberships" ("vocabulary_id", "topic_id", "created_at")
SELECT "id", "topic_id", "created_at" FROM "vocabularies" WHERE "topic_id" IS NOT NULL;

-- The legacy primary topic column keeps existing writers and seed data compatible.
CREATE FUNCTION sync_vocabulary_primary_topic_membership() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD."topic_id" IS NOT DISTINCT FROM NEW."topic_id" THEN
            RETURN NEW;
        END IF;

        DELETE FROM "vocabulary_topic_memberships"
        WHERE "vocabulary_id" = NEW."id" AND "topic_id" = OLD."topic_id";
    END IF;

    IF NEW."topic_id" IS NOT NULL THEN
        INSERT INTO "vocabulary_topic_memberships" ("vocabulary_id", "topic_id", "created_at")
        VALUES (
            NEW."id", NEW."topic_id",
            CASE WHEN TG_OP = 'INSERT' THEN NEW."created_at" ELSE CURRENT_TIMESTAMP END
        ) ON CONFLICT DO NOTHING;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER sync_vocabulary_primary_topic_membership
AFTER INSERT OR UPDATE OF "topic_id" ON "vocabularies"
FOR EACH ROW EXECUTE FUNCTION sync_vocabulary_primary_topic_membership();

COMMIT;
