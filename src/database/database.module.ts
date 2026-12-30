import { Global, Module } from '@nestjs/common';
import { Database } from './database.service.js';

/** Infrastructure every feature reads through, so it is global; features stay in their own modules. */
@Global()
@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {}
