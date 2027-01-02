import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, ValidateIf } from 'class-validator';

/** For `@ValidateIf(optional)`: the field may be left out, but not sent as null. */
export const optional = (_: unknown, value: unknown) => value !== undefined;

/** `?flag=true` or `?flag=false`. Anything else is a 400, not a silent true. */
export function QueryBoolean() {
  return applyDecorators(
    Transform(({ value }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value)),
    ValidateIf(optional),
    IsBoolean(),
  );
}

/**
 * `?status=received&status=in_progress` or `?status=received,in_progress`, each one of `values`. The list may grow
 * after startup (report types do): `max` then caps how many come at once.
 */
export function QueryList(values: readonly string[], max = values.length) {
  return applyDecorators(
    Transform(({ value }) => (value === undefined ? undefined : (Array.isArray(value) ? value : String(value).split(',')).map((v) => String(v).trim()).filter(Boolean))),
    ValidateIf(optional),
    IsArray(),
    ArrayMaxSize(max),
    IsIn(values, { each: true }),
  );
}
