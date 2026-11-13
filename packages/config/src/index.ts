import { z } from 'zod';

export const environmentNameSchema = z.enum(['development', 'test', 'production']);
export type EnvironmentName = z.infer<typeof environmentNameSchema>;

export function isProduction(environment: EnvironmentName): boolean {
  return environment === 'production';
}
