import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PROVINCE_IDS } from '../domain/catalog.js';

export { PROVINCE_IDS };

export class DistrictSummaryDto {
  @ApiProperty({ example: 'Gasabo' }) name: string;
  @ApiProperty({ example: 15 }) sectors: number;
}

export class ProvinceDto {
  @ApiProperty({ enum: PROVINCE_IDS, example: 'kigali' }) id: string;
  @ApiProperty({ example: 'City of Kigali', description: 'English name; the frontend translates it' }) label: string;
  @ApiProperty({ type: DistrictSummaryDto, isArray: true }) districts: DistrictSummaryDto[];
}

export class MapPointDto {
  @ApiProperty() x: number;
  @ApiProperty() y: number;
}

export class SectorDto {
  @ApiProperty({ example: 'Kimironko' }) name: string;
  @ApiProperty({ type: MapPointDto, description: "The sector's middle on the frontend's map of Rwanda" }) at: MapPointDto;
  @ApiProperty({ description: 'A circle of this radius around the middle stays inside the sector' }) r: number;
  @ApiProperty({ example: 4 }) cells: number;
}

export class CellDto {
  @ApiProperty({ example: 'Kibagabaga' }) name: string;
  @ApiProperty({ type: String, isArray: true, example: ['Akintwari', 'Amahoro'] }) villages: string[];
}

export class TreeProvinceDto {
  @ApiProperty({ enum: PROVINCE_IDS, example: 'kigali' }) id: string;
  @ApiProperty({ example: 'City of Kigali', description: 'English name; the frontend translates it' }) label: string;
  @ApiProperty({ type: String, isArray: true, example: ['Gasabo', 'Kicukiro', 'Nyarugenge'] }) districts: string[];
}

export class TreeSectorDto {
  @ApiProperty({ example: 'Kimironko' }) name: string;
  @ApiProperty({ type: MapPointDto }) at: MapPointDto;
  @ApiProperty() r: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'array', items: { type: 'string' } },
    example: { Kibagabaga: ['Akintwari', 'Amahoro'] },
    description: 'Each cell, with its villages',
  })
  cells: Record<string, string[]>;
}

export class GeographyTreeDto {
  @ApiProperty({ type: TreeProvinceDto, isArray: true }) provinces: TreeProvinceDto[];
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'array', items: { $ref: '#/components/schemas/TreeSectorDto' } },
    description: 'Each district, by name, with its sectors',
  })
  sectors: Record<string, TreeSectorDto[]>;
}

export class PlaceMatchDto {
  @ApiProperty({ enum: ['district', 'sector', 'cell', 'village'] }) level: 'district' | 'sector' | 'cell' | 'village';
  @ApiProperty({ example: 'Kibagabaga' }) name: string;
  @ApiProperty({ enum: PROVINCE_IDS }) province: string;
  @ApiProperty() district: string;
  @ApiPropertyOptional() sector?: string;
  @ApiPropertyOptional() cell?: string;
  @ApiPropertyOptional() village?: string;
}

export class PlaceSearchQueryDto {
  @ApiProperty({ minLength: 2, example: 'kibag' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  q: string;

  @ApiPropertyOptional({ enum: ['district', 'sector', 'cell', 'village'] })
  @IsOptional()
  @IsIn(['district', 'sector', 'cell', 'village'])
  level?: PlaceMatchDto['level'];

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;
}
