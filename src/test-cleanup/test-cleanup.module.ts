import { Module } from '@nestjs/common';
import { TestCleanupController } from './test-cleanup.controller';
import { TestCleanupService } from './test-cleanup.service';

@Module({
  providers: [TestCleanupService],
  controllers: [TestCleanupController],
})
export class TestCleanupModule {}
