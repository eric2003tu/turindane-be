import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService, HealthIndicatorService, TerminusModule } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { CacheService } from '../cache/cache.service.js';
import { Database } from '../database/database.service.js';
import { GeographyModule } from '../geography/geography.module.js';
import { GeographyRegistry } from '../geography/geography.registry.js';

@Injectable()
class Indicators {
  constructor(
    private readonly indicator: HealthIndicatorService,
    private readonly db: Database,
    private readonly cacheService: CacheService,
    private readonly geography: GeographyRegistry,
  ) {}

  /** Places can't be checked until the hierarchy is in memory, so an app without it is not ready. */
  hierarchy() {
    const check = this.indicator.check('hierarchy');
    return this.geography.loaded ? check.up() : check.down({ message: 'The administrative hierarchy is not loaded: seed it with npm run db:seed:geography' });
  }

  async database() {
    const check = this.indicator.check('database');
    try {
      await this.db.ping();
      return check.up();
    } catch (error) {
      return check.down({ message: (error as Error).message });
    }
  }

  /** The cache is not a hard dependency: the app reads the database when it fails. Reported, never fatal. */
  async cache() {
    const check = this.indicator.check('cache');
    const key = 'health:ping';
    const value = String(Date.now());
    await this.cacheService.set(key, value, 10_000);
    return (await this.cacheService.get<string>(key)) === value ? check.up() : check.up({ degraded: true, message: 'Cache unavailable; serving from the database' });
  }
}

@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller()
class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: Indicators,
  ) {}

  @Get('health')
  @HealthCheck()
  @ApiOperation({ summary: 'Liveness: the process is up. Never touches the database.' })
  @ApiOkResponse()
  live() {
    return this.health.check([]);
  }

  @Get('ready')
  @HealthCheck()
  @ApiOperation({ summary: 'Readiness: the database answers and the administrative hierarchy is loaded. Also reports the cache.' })
  @ApiOkResponse()
  @ApiServiceUnavailableResponse()
  ready() {
    return this.health.check([() => this.indicators.database(), () => this.indicators.hierarchy(), () => this.indicators.cache()]);
  }
}

@Module({
  imports: [TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 1000 }), GeographyModule],
  controllers: [HealthController],
  providers: [Indicators],
})
export class HealthModule {}
