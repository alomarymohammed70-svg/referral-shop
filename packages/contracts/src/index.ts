export type EnvironmentName = 'development' | 'test' | 'production';

export interface HealthResponse {
  status: 'ok';
  service: string;
  stage: string;
}
