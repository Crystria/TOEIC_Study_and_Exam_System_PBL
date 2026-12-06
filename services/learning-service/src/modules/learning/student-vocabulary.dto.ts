import { IsIn, IsOptional } from 'class-validator';
import { SearchQuery } from './queries';

const statuses = ['unlearned', 'forgot', 'uncertain', 'mastered'] as const;

export class StudentVocabularyQuery extends SearchQuery {
  @IsOptional()
  @IsIn(statuses)
  status?: (typeof statuses)[number];
}
