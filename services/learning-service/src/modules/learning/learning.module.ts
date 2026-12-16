import { Module } from '@nestjs/common';
import { LearningController } from './learning.controller';
import { ContentAdminController, ContentReadController } from './content.controller';
import { ContentService } from './content.service';
import { ProgressService } from './progress.service';
import { SessionService } from './session.service';
import { LearningMediaService } from './media.service';
import { PersonalContentController } from './personal-content.controller';
import { PersonalContentService } from './personal-content.service';
import { FlashcardSessionController } from './flashcard-session.controller';
import { FlashcardSessionService } from './flashcard-session.service';
import { StudentVocabularyController } from './student-vocabulary.controller';
import { StudentVocabularyService } from './student-vocabulary.service';
import { GuestLearningController } from './guest-learning.controller';
import { GuestLearningService } from './guest-learning.service';
@Module({
  controllers: [
    LearningController,
    ContentAdminController,
    ContentReadController,
    PersonalContentController,
    FlashcardSessionController,
    StudentVocabularyController,
    GuestLearningController,
  ],
  providers: [
    ContentService,
    ProgressService,
    SessionService,
    LearningMediaService,
    PersonalContentService,
    FlashcardSessionService,
    StudentVocabularyService,
    GuestLearningService,
  ],
  exports: [ProgressService, SessionService],
})
export class LearningModule {}
