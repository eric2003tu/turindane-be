import { Module } from '@nestjs/common';
import { GeographyController } from './geography.controller.js';
import { GeographyRegistry } from './geography.registry.js';
import { GeographyService } from './geography.service.js';

/** Rwanda's administrative hierarchy: read from the database at startup, served from memory. */
@Module({ controllers: [GeographyController], providers: [GeographyRegistry, GeographyService], exports: [GeographyRegistry] })
export class GeographyModule {}
