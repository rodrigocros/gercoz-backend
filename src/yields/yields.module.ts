import { Module } from '@nestjs/common';
import { YieldsController } from './yields.controller';
import { YieldsService } from './yields.service';

@Module({
  providers: [YieldsService],
  controllers: [YieldsController],
})
export class YieldsModule {}
