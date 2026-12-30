import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, Validate, ValidatorConstraint, type ValidationArguments, type ValidatorConstraintInterface } from 'class-validator';
import { cellsOf, provinceOf, sectorsOf, villagesOf } from '../domain/catalog.js';
import type { Place } from '../domain/types.js';

@ValidatorConstraint({ name: 'knownPlace' })
class KnownPlace implements ValidatorConstraintInterface {
  validate(_: unknown, args: ValidationArguments) {
    const p = args.object as Partial<Place>;
    if (!p.district || !p.sector || !p.cell || !p.village) return false;
    return sectorsOf(p.district).includes(p.sector) && cellsOf(p.district, p.sector).includes(p.cell) && villagesOf(p.district, p.sector, p.cell).includes(p.village);
  }
  defaultMessage() {
    return 'place must be a village of Rwanda: its district, sector, cell and village, as GET /geography lists them';
  }
}

/** A village of Rwanda. Sector and cell names repeat across the country, so all four parts are given. */
export class PlaceDto implements Place {
  @ApiProperty({ example: 'Gasabo' })
  @IsString()
  @MaxLength(60)
  district: string;

  @ApiProperty({ example: 'Kimironko' })
  @IsString()
  @MaxLength(60)
  sector: string;

  @ApiProperty({ example: 'Kibagabaga' })
  @IsString()
  @MaxLength(60)
  cell: string;

  @ApiProperty({ example: 'Akintwari' })
  @IsString()
  @MaxLength(60)
  @Validate(KnownPlace)
  village: string;
}

/** A place as stored: the four parts plus the province they are in. */
export const located = (p: Place) => ({ province: provinceOf(p.district), district: p.district, sector: p.sector, cell: p.cell, village: p.village });

/** The four parts of a stored place. */
export const placeOf = (row: { district: string; sector: string; cell: string; village: string }): Place => ({
  district: row.district,
  sector: row.sector,
  cell: row.cell,
  village: row.village,
});

export class PlaceResponseDto extends PlaceDto {
  @ApiProperty({ example: 'kigali', enum: ['kigali', 'north', 'south', 'east', 'west'] })
  province: string;
}
