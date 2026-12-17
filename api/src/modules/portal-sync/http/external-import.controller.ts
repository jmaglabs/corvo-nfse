import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, Matches } from 'class-validator';
import type { RequestWithAuthContext } from '@/modules/auth/auth-context';
import {
  ExecutionEnvironmentGuard,
  executionEnvironment,
} from '@/modules/auth/execution-environment.guard';
import { RequirePermission } from '@/modules/auth/require-permission.decorator';
import { data } from '@/shared/http/response';
import { ExternalImportService } from '../application/external-import.service';

export class ConfigureExternalImportDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  enabled!: boolean;

  @ApiProperty({
    example: '2026-10-01',
    required: false,
    description:
      'First day (Brasília) whose notes are imported. Required to turn the import on.',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, {
    message: 'from must be a date as YYYY-MM-DD',
  })
  from?: string;
}

@UseGuards(ExecutionEnvironmentGuard)
@ApiTags('companies')
@Controller('companies/:id/external-import')
export class ExternalImportController {
  constructor(private readonly service: ExternalImportService) {}

  @Get()
  @RequirePermission('nfse.companies.view')
  @ApiOperation({
    summary: 'Import of notes issued outside Corvo: how it is going',
  })
  async get(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuthContext,
  ) {
    const auth = req.authContext!;
    return data(
      await this.service.status(
        auth.activeTenantId,
        executionEnvironment(auth),
        id,
      ),
    );
  }

  @Put()
  @RequirePermission('nfse.companies.manage')
  @ApiOperation({
    summary: 'Turn the import of notes issued outside Corvo on or off',
  })
  async configure(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ConfigureExternalImportDto,
    @Req() req: RequestWithAuthContext,
  ) {
    const auth = req.authContext!;
    return data(
      await this.service.configure(
        auth.activeTenantId,
        executionEnvironment(auth),
        id,
        dto,
      ),
    );
  }

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('nfse.companies.manage')
  @ApiOperation({ summary: 'Read the portal for outside notes soon' })
  async sync(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: RequestWithAuthContext,
  ) {
    const auth = req.authContext!;
    return data(
      await this.service.syncNow(
        auth.activeTenantId,
        executionEnvironment(auth),
        id,
      ),
    );
  }
}
