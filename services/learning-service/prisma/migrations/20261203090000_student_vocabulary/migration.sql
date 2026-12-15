CREATE TABLE "student_vocabulary_topic_states" (
    "user_id" TEXT NOT NULL,
    "topic_id" TEXT NOT NULL,
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "last_viewed_at" TIMESTAMP(3),
    "last_vocabulary_id" TEXT,
    "recent_hidden" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "student_vocabulary_topic_states_pkey" PRIMARY KEY ("user_id", "topic_id"),
    CONSTRAINT "student_vocabulary_topic_states_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "vocabulary_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "student_vocabulary_topic_states_last_vocabulary_id_fkey" FOREIGN KEY ("last_vocabulary_id") REFERENCES "vocabularies"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "student_vocabulary_topic_states_user_id_recent_hidden_last_idx" ON "student_vocabulary_topic_states"("user_id", "recent_hidden", "last_viewed_at");
CREATE INDEX "student_vocabulary_topic_states_topic_id_idx" ON "student_vocabulary_topic_states"("topic_id");
CREATE INDEX "student_vocabulary_topic_states_last_vocabulary_id_idx" ON "student_vocabulary_topic_states"("last_vocabulary_id");

CREATE TABLE "student_vocabulary_states" (
    "user_id" TEXT NOT NULL,
    "vocabulary_id" TEXT NOT NULL,
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "viewed" BOOLEAN NOT NULL DEFAULT false,
    "learned_manually" BOOLEAN NOT NULL DEFAULT false,
    "ever_mastered" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "student_vocabulary_states_pkey" PRIMARY KEY ("user_id", "vocabulary_id"),
    CONSTRAINT "student_vocabulary_states_vocabulary_id_fkey" FOREIGN KEY ("vocabulary_id") REFERENCES "vocabularies"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "student_vocabulary_states_vocabulary_id_idx" ON "student_vocabulary_states"("vocabulary_id");

-- A committed review receipt records its actual quality, unlike first_learned_at.
-- The analytics seed uses the same review pipeline, so exclude its recorded rounds.
WITH seeded_rounds AS (
    SELECT "actor_id", "result"->>'sourceId' AS "session_id"
    FROM "content_idempotency"
    WHERE "scope" = 'analytics-history-seed'
), seeded_reviews AS (
    SELECT seeded."actor_id", item."question_id" AS "operation_id"
    FROM seeded_rounds AS seeded
    JOIN "flashcard_session_items" AS item ON item."session_id" = seeded."session_id"
)
INSERT INTO "student_vocabulary_states" ("user_id", "vocabulary_id", "ever_mastered")
SELECT DISTINCT ledger."user_id", word."id", true
FROM "operation_ledger" AS ledger
CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(ledger."result"->'progress') = 'array'
         THEN ledger."result"->'progress' ELSE '[]'::jsonb END
) AS snapshot(value)
JOIN "vocabularies" AS word ON word."id" = snapshot.value->>'entityId'
WHERE ledger."status" = 'APPLIED'
  AND ledger."kind" IN ('REVIEW_FLASHCARD', 'REVIEW_VOCABULARY_SESSION_CARD', 'SUBMIT_VOCABULARY_SESSION')
  AND snapshot.value->>'entityType' = 'VOCABULARY'
  AND snapshot.value->'state'->'quality' = '5'::jsonb
  AND NOT EXISTS (
      SELECT 1 FROM seeded_reviews AS seeded
      WHERE seeded."actor_id" = ledger."user_id" AND seeded."operation_id" = ledger."operation_id"
  )
ON CONFLICT ("user_id", "vocabulary_id") DO UPDATE SET "ever_mastered" = true;
