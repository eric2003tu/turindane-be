import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import type { Text } from '../domain/text.js';

/** A stored, translatable message: the frontend shows `key` in the reader's language with `params` filled in. */
export class MsgDto {
  @ApiProperty({ example: '{code} status: {status}' }) key: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, example: { code: 'TR-3042', status: 'resolved' } })
  params?: Record<string, string>;
}

/**
 * Documents a Text field: people's own words as a string, or a stored message
 * (MsgDto) that the frontend translates. MsgDto is registered with the document in swagger.ts.
 */
export function ApiText(options: { required?: boolean; description?: string } = {}) {
  const schema = { oneOf: [{ type: 'string' }, { $ref: getSchemaPath(MsgDto) }], description: options.description };
  return applyDecorators(options.required === false ? ApiPropertyOptional(schema) : ApiProperty(schema));
}

/** A value a JSON column takes. */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/** A Text as a JSON column stores it. */
export function storeText(text: Text): JsonValue {
  if (typeof text === 'string') return text;
  return text.params ? { key: text.key, params: { ...text.params } } : { key: text.key };
}

export const storeOptionalText = (text: Text | null | undefined): JsonValue | null => (text === undefined || text === null || text === '' ? null : storeText(text));

/** Reads a Text back from a JSON column. */
export function asText(value: unknown): Text {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && typeof (value as { key?: unknown }).key === 'string') {
    const { key, params } = value as { key: string; params?: Record<string, string> };
    return params ? { key, params } : { key };
  }
  return '';
}

export const asOptionalText = (value: unknown): Text | undefined => (value === null || value === undefined ? undefined : asText(value));
