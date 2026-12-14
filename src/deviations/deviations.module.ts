import { Module } from '@nestjs/common';
import { DeviationsController } from './deviations.controller';
import { DeviationsService } from './deviations.service';

@Module({
  controllers: [DeviationsController],
  providers: [DeviationsService],
})
export class DeviationsModule {}
