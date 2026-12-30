import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiExtraModels, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { CellDto, GeographyTreeDto, PlaceMatchDto, PlaceSearchQueryDto, ProvinceDto, SectorDto, TreeSectorDto } from './geography.dto.js';
import { GeographyService } from './geography.service.js';

/** The hierarchy changes only with a new seed, so browsers and proxies may keep it for a day. */
const CACHE_FOR_A_DAY = 'public, max-age=86400, stale-while-revalidate=604800';
/** The whole tree is bigger: kept an hour, then checked again by its ETag (usually a 304). */
const CACHE_FOR_AN_HOUR = 'public, max-age=3600, stale-while-revalidate=86400';

@ApiTags('Geography')
@ApiExtraModels(TreeSectorDto)
@Public()
@Controller('geography')
export class GeographyController {
  constructor(private readonly geography: GeographyService) {}

  @Get()
  @Header('Cache-Control', CACHE_FOR_A_DAY)
  @ApiOperation({ summary: 'The City of Kigali and the four provinces, with their 30 districts' })
  @ApiOkResponse({ type: ProvinceDto, isArray: true })
  provinces(): ProvinceDto[] {
    return this.geography.provinces();
  }

  @Get('tree')
  @Header('Cache-Control', CACHE_FOR_AN_HOUR)
  @ApiOperation({
    summary: 'The whole hierarchy: provinces, districts, sectors with their place on the map, cells and villages',
    description: 'About 15,000 villages. Meant to be loaded once and kept: it changes only when the hierarchy is seeded again.',
  })
  @ApiOkResponse({ type: GeographyTreeDto })
  @ApiServiceUnavailableResponse({ description: 'The hierarchy has not been read from the database yet' })
  tree(): GeographyTreeDto {
    return this.geography.tree();
  }

  @Get('search')
  @Header('Cache-Control', 'public, max-age=3600')
  @ApiOperation({ summary: 'Districts, sectors, cells and villages whose name matches, bigger units first' })
  @ApiOkResponse({ type: PlaceMatchDto, isArray: true })
  search(@Query() query: PlaceSearchQueryDto): PlaceMatchDto[] {
    return this.geography.search(query);
  }

  @Get(':district/sectors')
  @Header('Cache-Control', CACHE_FOR_A_DAY)
  @ApiOperation({ summary: "A district's sectors, with where each sits on the map" })
  @ApiOkResponse({ type: SectorDto, isArray: true })
  @ApiNotFoundResponse({ description: 'No such district' })
  sectors(@Param('district') district: string): SectorDto[] {
    return this.geography.sectors(district);
  }

  @Get(':district/sectors/:sector/cells')
  @Header('Cache-Control', CACHE_FOR_A_DAY)
  @ApiOperation({ summary: "A sector's cells, each with its villages" })
  @ApiOkResponse({ type: CellDto, isArray: true })
  @ApiNotFoundResponse({ description: 'No such sector in this district' })
  cells(@Param('district') district: string, @Param('sector') sector: string): CellDto[] {
    return this.geography.cells(district, sector);
  }
}
