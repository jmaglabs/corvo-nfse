import { Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { data, type DataEnvelope } from '@/shared/http/response';
import { PlatformSignupsService } from '../application/platform-signups.service';
import type { PlatformSignup } from '../platform-admin.contract';
import {
  PlatformAdminRoute,
  type RequestWithPlatformAdmin,
} from '../platform-admin.guard';
import { ParsePlatformUserIdPipe } from './platform-user-detail.controller';

/** Account requests. Behind the platform admin guard: everyone else gets 404. */
@PlatformAdminRoute()
@Controller('platform/signups')
export class PlatformSignupsController {
  constructor(private readonly service: PlatformSignupsService) {}

  @Get()
  async list(): Promise<DataEnvelope<PlatformSignup[]>> {
    return data(await this.service.list());
  }

  @Post(':id/approve')
  @HttpCode(200)
  async approve(
    @Req() req: RequestWithPlatformAdmin,
    @Param('id', ParsePlatformUserIdPipe) id: string,
  ): Promise<DataEnvelope<{ id: string; status: 'approved' }>> {
    await this.service.approve(req.platformAdmin!, id);
    return data({ id, status: 'approved' as const });
  }

  @Post(':id/reject')
  @HttpCode(200)
  async reject(
    @Req() req: RequestWithPlatformAdmin,
    @Param('id', ParsePlatformUserIdPipe) id: string,
  ): Promise<DataEnvelope<{ id: string; status: 'rejected' }>> {
    await this.service.reject(req.platformAdmin!, id);
    return data({ id, status: 'rejected' as const });
  }
}
