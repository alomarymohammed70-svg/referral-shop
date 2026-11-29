import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard.js';
import { CommissionService } from '../commissions/commission.service.js';
import { WalletService } from './wallet.service.js';

@ApiTags('wallet')
@ApiCookieAuth()
@Controller('wallet')
@UseGuards(SessionGuard)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get()
  @ApiOperation({
    summary: 'Read the authenticated user wallet projection and reconciliation state',
  })
  balance(@Req() request: AuthenticatedRequest) {
    return this.wallet.getBalance(request.user!.id);
  }

  @Get('transactions')
  @ApiOperation({ summary: 'List financial ledger entries for the authenticated user' })
  transactions(@Req() request: AuthenticatedRequest) {
    return this.wallet.listTransactions(request.user!.id);
  }

  @Get('reconcile')
  @ApiOperation({ summary: 'Reconcile the authenticated wallet against its ledger' })
  reconcile(@Req() request: AuthenticatedRequest) {
    return this.wallet.reconcile(request.user!.id);
  }
}

@ApiTags('commissions')
@ApiCookieAuth()
@Controller('commissions')
@UseGuards(SessionGuard)
export class CommissionController {
  constructor(private readonly commissions: CommissionService) {}

  @Get()
  @ApiOperation({ summary: 'List commissions belonging to the authenticated user' })
  list(
    @Req() request: AuthenticatedRequest,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.commissions.listForUser(request.user!.id, Number(limit), Number(offset));
  }
}
