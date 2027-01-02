import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { MsgDto } from './common/text.js';

/** The OpenAPI document at /docs-json and its explorer at /docs. */
export function setupSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Umusanzu Wanjye API')
    .setDescription(
      [
        'Neighbourhood safety for Rwanda. Residents report problems; the cell office and the institution in charge of the problem handle them, and reports climb from the village up to the national level. Nobody approves a report.',
        '',
        'Sign in with `POST /api/auth/sign-in`, then send the access token as `Authorization: Bearer <token>`. Refresh it with `POST /api/auth/refresh` before it expires.',
        '',
        'Text fields marked as Text are either people\'s own words (a string) or a stored message `{ key, params }` that the frontend shows in the reader\'s language.',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  // MsgDto is only referenced from inside oneOf schemas, which Swagger does not collect on its own.
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config, { extraModels: [MsgDto] }), {
    jsonDocumentUrl: 'docs-json',
    customSiteTitle: 'Umusanzu Wanjye API',
    swaggerOptions: { persistAuthorization: true, tagsSorter: 'alpha', operationsSorter: 'method' },
  });
}
