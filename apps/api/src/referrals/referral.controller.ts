import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard.js';
import { ReferralQueryDto } from './dto/referral-query.dto.js';
import { ReferralService } from './referral.service.js';

@ApiTags('referrals')
@ApiCookieAuth()
@Controller('referrals')
@UseGuards(SessionGuard)
export class ReferralController {
  constructor(private readonly referrals: ReferralService) {}

  @Get('downline')
  @ApiOperation({
    summary: 'List the authenticated user referral downline (levels 1..3) with privacy masking',
  })
  downline(
    @Req() request: AuthenticatedRequest,
    @Query() query: ReferralQueryDto,
  ) {
    return this.referrals.getDownlineForUser(request.user!.id, query);
  }
}
