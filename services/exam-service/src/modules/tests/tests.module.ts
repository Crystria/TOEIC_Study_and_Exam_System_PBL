import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CmsTestMetadataController } from './cms-test-metadata.controller';
import { CmsTestMetadataRolesGuard } from './cms-test-metadata-roles.guard';
import { CmsTestMetadataService } from './cms-test-metadata.service';
import { TestsController } from './tests.controller';
import { TestAudioService } from './test-audio.service';
import { TestsService } from './tests.service';

@Module({
  imports: [ConfigModule],
  // Register the static CMS prefix before the legacy /tests/:id route.
  controllers: [CmsTestMetadataController, TestsController],
  providers: [TestAudioService, TestsService, CmsTestMetadataService, CmsTestMetadataRolesGuard],
  exports: [TestsService],
})
export class TestsModule {}
