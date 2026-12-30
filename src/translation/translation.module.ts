import { Module } from '@nestjs/common';
import { MyMemoryClient } from './mymemory.client.js';
import { TranslationController } from './translation.controller.js';
import { TranslationService } from './translation.service.js';

@Module({
  controllers: [TranslationController],
  providers: [MyMemoryClient, TranslationService],
  exports: [TranslationService],
})
export class TranslationModule {}
