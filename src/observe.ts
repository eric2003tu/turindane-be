import { createObserveModule } from '@nestjs/observe';

/** NestJS Observe: traces, errors and logs in production. It sends nothing until the project is linked. */
export const { ObserveModule, ObserveInstrument } = createObserveModule();
