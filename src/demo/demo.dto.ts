import { ApiProperty } from '@nestjs/swagger';

export class DemoResetDto {
  @ApiProperty({ example: { User: 3047, Report: 2636 }, description: 'Rows written to each table' })
  rows: Record<string, number>;

  @ApiProperty({ example: 48.2 }) seconds: number;
}
