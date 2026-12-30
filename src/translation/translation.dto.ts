import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsString, MaxLength } from 'class-validator';
import { LANGUAGES, type Language } from './mymemory.client.js';

/** Most texts one request can ask for: a page of reports, with their titles and addresses. */
export const MAX_TEXTS = 60;
/** Longer texts are not translated: they cost a day's allowance on their own. */
export const MAX_TEXT_LENGTH = 4000;

export class TranslateDto {
  @ApiProperty({ enum: LANGUAGES, description: 'The language to translate into' })
  @IsIn(LANGUAGES)
  to: Language;

  @ApiProperty({ type: String, isArray: true, maxItems: MAX_TEXTS, description: 'Texts people wrote, exactly as the API gave them' })
  @IsArray()
  @ArrayMaxSize(MAX_TEXTS)
  @IsString({ each: true })
  @MaxLength(MAX_TEXT_LENGTH, { each: true })
  texts: string[];
}

export class TranslationDto {
  @ApiProperty({ description: 'The text asked for' }) text: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The text in the language asked for; the text itself when it was already in it. Null when it cannot be translated now: ask again later.',
  })
  translation: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'The language the text was written in, as detected' }) source: string | null;
}
