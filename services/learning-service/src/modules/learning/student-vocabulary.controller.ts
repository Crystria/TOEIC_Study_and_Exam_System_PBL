import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@toeic/common';
import { SearchQuery } from './queries';
import { StudentVocabularyQuery } from './student-vocabulary.dto';
import { StudentVocabularyService } from './student-vocabulary.service';

@Controller('learning/student-vocabulary')
export class StudentVocabularyController {
  constructor(private readonly vocabulary: StudentVocabularyService) {}

  @Get('topics')
  topics(@CurrentUser('sub') user: string, @Query() query: SearchQuery) {
    return this.vocabulary.listTopics(user, query);
  }

  @Get('topics/:id')
  topic(@CurrentUser('sub') user: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.vocabulary.readTopic(user, id);
  }

  @Get('topics/:id/words')
  words(
    @CurrentUser('sub') user: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: StudentVocabularyQuery,
  ) {
    return this.vocabulary.listWords(user, query, id);
  }

  @Get('topics/:id/words/:wordId')
  word(
    @CurrentUser('sub') user: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('wordId', ParseUUIDPipe) wordId: string,
  ) {
    return this.vocabulary.readWord(user, id, wordId);
  }

  @Get('favorites/topics')
  favoriteTopics(@CurrentUser('sub') user: string, @Query() query: SearchQuery) {
    return this.vocabulary.listTopics(user, query, true);
  }

  @Get('favorites/words')
  favoriteWords(@CurrentUser('sub') user: string, @Query() query: SearchQuery) {
    return this.vocabulary.listWords(user, query, undefined, true);
  }

  @Get('recent')
  recent(@CurrentUser('sub') user: string) {
    return this.vocabulary.recent(user);
  }

  @Put('topics/:id/visit')
  @HttpCode(204)
  visit(@CurrentUser('sub') user: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.vocabulary.visitTopic(user, id);
  }

  @Put('topics/:id/words/:wordId/view')
  @HttpCode(204)
  view(
    @CurrentUser('sub') user: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('wordId', ParseUUIDPipe) wordId: string,
  ) {
    return this.vocabulary.viewWord(user, id, wordId);
  }

  @Delete('recent/:id')
  @HttpCode(204)
  hideRecent(@CurrentUser('sub') user: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.vocabulary.hideRecent(user, id);
  }

  @Put('words/:id/learned')
  @HttpCode(204)
  learn(@CurrentUser('sub') user: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.vocabulary.markLearned(user, id);
  }

  @Put('favorites/topics/:id')
  @HttpCode(204)
  favoriteTopic(@CurrentUser('sub') user: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.vocabulary.favoriteTopic(user, id);
  }

  @Delete('favorites/topics/:id')
  @HttpCode(204)
  unfavoriteTopic(@CurrentUser('sub') user: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.vocabulary.unfavoriteTopic(user, id);
  }

  @Put('favorites/words/:id')
  @HttpCode(204)
  favoriteWord(@CurrentUser('sub') user: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.vocabulary.favoriteWord(user, id);
  }

  @Delete('favorites/words/:id')
  @HttpCode(204)
  unfavoriteWord(@CurrentUser('sub') user: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.vocabulary.unfavoriteWord(user, id);
  }
}
