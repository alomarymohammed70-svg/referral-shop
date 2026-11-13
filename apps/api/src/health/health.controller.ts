import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('system')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ summary: 'Check API liveness' })
  getHealth(): { status: 'ok'; service: string; stage: string } {
    return { status: 'ok', service: 'api', stage: 'foundation' };
  }
}
