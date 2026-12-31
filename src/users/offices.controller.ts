import { Controller, Get, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';
import { PlaceDto, placeOf } from '../common/place.dto.js';
import { optional } from '../common/query.js';
import { LEVELS } from '../domain/catalog.js';
import { officeCode } from '../domain/hierarchy.js';
import type { AdminLevel } from '../domain/types.js';
import { PersonDto } from './users.dto.js';
import { toPersonDto } from './users.mapper.js';
import { OfficesService } from './offices.service.js';

export class OfficialDto extends PersonDto {
  @ApiProperty() phone: string;
  @ApiProperty() email: string;
}

export class OfficeDto {
  @ApiProperty({ enum: LEVELS }) level: AdminLevel;
  @ApiProperty({ example: 'cell:Kibagabaga', description: 'The frontend names the office from this code' }) code: string;
  @ApiPropertyOptional({ type: OfficialDto, nullable: true }) leader: OfficialDto | null;
}

export class UnitLeadersQueryDto {
  @ApiProperty({ enum: LEVELS, description: 'The level of the units' }) @IsIn(LEVELS) level: AdminLevel;
  @ApiPropertyOptional({ description: 'Only units in this province (its id)' }) @ValidateIf(optional) @IsString() @MaxLength(20) province?: string;
  @ApiPropertyOptional({ description: 'Only units in this district' }) @ValidateIf(optional) @IsString() @MaxLength(60) district?: string;
  @ApiPropertyOptional({ description: 'Only units in this sector of the district' }) @ValidateIf(optional) @IsString() @MaxLength(60) sector?: string;
}

export class UnitLeaderDto {
  @ApiProperty({ enum: LEVELS }) level: AdminLevel;
  @ApiProperty({ example: 'cell:Kibagabaga', description: 'The unit’s office code' }) code: string;
  @ApiProperty({ type: OfficialDto }) leader: OfficialDto;
}

@ApiTags('Offices')
@ApiBearerAuth()
@Can.Anyone()
@Controller('offices')
export class OfficesController {
  constructor(private readonly offices: OfficesService) {}

  @Get('leaders')
  @ApiOperation({ summary: 'The leader of every unit at one level inside an area', description: 'For lists that break an area down: level=sector&district=Gasabo gives the leader of each sector of Gasabo. Units with no leader are left out.' })
  @ApiOkResponse({ type: UnitLeaderDto, isArray: true })
  async leaders(@Query() query: UnitLeadersQueryDto): Promise<UnitLeaderDto[]> {
    const rows = await this.offices.leadersIn(query.level, query);
    return rows.map((u) => ({
      level: query.level,
      code: officeCode(placeOf(u), query.level),
      leader: { ...toPersonDto(u), phone: u.phone, email: u.email ?? '' },
    }));
  }

  @Get('chain')
  @ApiOperation({ summary: 'The offices responsible for a village, from its cell up to the national level, with their leaders' })
  @ApiOkResponse({ type: OfficeDto, isArray: true })
  async chain(@Query() place: PlaceDto): Promise<OfficeDto[]> {
    const chain = await this.offices.chainFor(place);
    return chain.map((o) => ({
      level: o.level,
      code: o.code,
      leader: o.leader ? { ...toPersonDto(o.leader), phone: o.leader.phone, email: o.leader.email ?? '' } : null,
    }));
  }
}
