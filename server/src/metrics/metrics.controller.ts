import {
  Controller,
  Get,
  Param,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';
import { MetricsService } from './metrics.service';
import { PipelinesService } from '../pipelines/pipelines.service';
import { JwtAuthGuard } from '../auth/strategies/jwt.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permissions } from '../auth/permissions.decorator';
import { OKDTO } from '../common/dto/ok.dto';

@Controller({ path: 'api/metrics', version: '1' })
export class MetricsController {
  constructor(
    private metricsService: MetricsService,
    private pipelinesService: PipelinesService,
  ) {}

  // Las métricas se consultan a Prometheus por nombre de pipeline/fase/app, sin
  // pasar por Kubernetes, así que hay que comprobar el equipo a mano: getContext
  // lanza 403 si el usuario no tiene acceso al pipeline.
  private async assertAccess(pipeline: string, phase: string, req: any) {
    return this.pipelinesService.getContext(
      pipeline,
      phase,
      req.user.userGroups,
    );
  }

  @Get('/resources/:pipeline/:phase/:app')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('app:read', 'app:write')
  @ApiBearerAuth('bearerAuth')
  @ApiForbiddenResponse({
    description: 'Error: Unauthorized',
    type: OKDTO,
    isArray: false,
  })
  @ApiOperation({ summary: 'Get metrics for a specific app' })
  @ApiParam({ name: 'pipeline', type: 'string' })
  @ApiParam({ name: 'phase', type: 'string' })
  @ApiParam({ name: 'app', type: 'string' })
  async getMetrics(
    @Param('pipeline') pipeline: string,
    @Param('phase') phase: string,
    @Param('app') app: string,
    @Request() req: any,
  ) {
    const context = await this.assertAccess(pipeline, phase, req);
    return this.metricsService.getPodMetrics(pipeline, phase, app, context);
  }

  @Get('/uptimes/:pipeline/:phase')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('app:read', 'app:write')
  @ApiBearerAuth('bearerAuth')
  @ApiForbiddenResponse({
    description: 'Error: Unauthorized',
    type: OKDTO,
    isArray: false,
  })
  @ApiOperation({ summary: 'Get uptimes for pods on a Namespace' })
  @ApiParam({ name: 'pipeline', type: 'string' })
  @ApiParam({ name: 'phase', type: 'string' })
  async getUptimes(
    @Param('pipeline') pipeline: string,
    @Param('phase') phase: string,
    @Request() req: any,
  ) {
    const context = await this.assertAccess(pipeline, phase, req);
    return this.metricsService.getUptimes(pipeline, phase, context);
  }

  @Get('/timeseries')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('config:write') // devuelve el estado de todo el cluster; el client no la usa
  @ApiBearerAuth('bearerAuth')
  @ApiForbiddenResponse({
    description: 'Error: Unauthorized',
    type: OKDTO,
    isArray: false,
  })
  @ApiOperation({ summary: 'Get timeseries' })
  async getWideMetricsList() {
    return this.metricsService.getLongTermMetrics('up');
  }

  @Get('/cluster-usage')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('config:write') // agregado de todas las apps de Kubero, sin acotar por equipo
  @ApiBearerAuth('bearerAuth')
  @ApiForbiddenResponse({
    description: 'Error: Unauthorized',
    type: OKDTO,
    isArray: false,
  })
  @ApiOperation({
    summary: 'Get total CPU/memory usage across all Kubero apps',
  })
  async getClusterUsage() {
    return this.metricsService.getClusterWideUsage();
  }

  @Get('/pipeline-usage')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  // el consumo de los pipelines de todos los equipos: mismo permiso que el
  // total del cluster, no se acota por equipo
  @Permissions('config:write')
  @ApiBearerAuth('bearerAuth')
  @ApiForbiddenResponse({
    description: 'Error: Unauthorized',
    type: OKDTO,
    isArray: false,
  })
  @ApiOperation({
    summary: 'Get the real CPU/memory usage of each pipeline',
  })
  async getPipelineUsage() {
    return this.metricsService.getPipelineUsage();
  }

  @Get('/timeseries/:type/:pipeline/:phase/:app')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('app:read', 'app:write')
  @ApiBearerAuth('bearerAuth')
  @ApiForbiddenResponse({
    description: 'Error: Unauthorized',
    type: OKDTO,
    isArray: false,
  })
  @ApiOperation({ summary: 'Get timeseries to draw metrics' })
  @ApiParam({
    name: 'type',
    enum: [
      'memory',
      'load',
      'httpstatuscodes',
      'responsetime',
      'traffic',
      'cpu',
    ],
  })
  @ApiParam({ name: 'pipeline', type: 'string' })
  @ApiParam({ name: 'phase', type: 'string' })
  @ApiParam({ name: 'app', type: 'string' })
  @ApiParam({ name: 'scale', enum: ['24h', '2h'], required: false })
  @ApiParam({ name: 'calc', enum: ['rate', 'increase'], required: false })
  @ApiParam({ name: 'host', type: 'string', required: false })
  async getWideMetrics(
    @Param('type')
    type:
      | 'memory'
      | 'load'
      | 'httpstatuscodes'
      | 'responsetime'
      | 'traffic'
      | 'cpu',
    @Param('pipeline') pipeline: string,
    @Param('phase') phase: string,
    @Param('app') app: string,
    @Query('scale') scale: '24h' | '2h',
    @Query('calc') calc: 'rate' | 'increase' | undefined,
    @Query('host') host: string,
    @Request() req: any,
  ) {
    await this.assertAccess(pipeline, phase, req);
    let ret: any;

    switch (type) {
      case 'memory':
        ret = this.metricsService.getMemoryMetrics({
          scale: scale || '24h',
          pipeline: pipeline,
          phase: phase,
          app: app,
        });
        break;
      case 'load':
        ret = this.metricsService.getLoadMetrics({
          scale: scale || '24h',
          pipeline: pipeline,
          phase: phase,
          app: app,
        });
        break;
      case 'httpstatuscodes':
        ret = this.metricsService.getHttpStatusCodesMetrics({
          scale: scale || '24h',
          pipeline: pipeline,
          phase: phase,
          host: host,
          calc: calc,
        });
        break;
      case 'responsetime':
        ret = this.metricsService.getHttpResponseTimeMetrics({
          scale: scale || '24h',
          pipeline: pipeline,
          phase: phase,
          host: host,
          calc: calc,
        });
        break;
      case 'traffic':
        ret = this.metricsService.getHttpResponseTrafficMetrics({
          scale: scale || '24h',
          pipeline: pipeline,
          phase: phase,
          host: host,
          calc: calc,
        });
        break;
      case 'cpu':
        ret = this.metricsService.getCPUMetrics({
          scale: scale || '24h',
          pipeline: pipeline,
          phase: phase,
          app: app,
          calc: calc,
        });
        break;
      default:
        ret = 'Invalid type';
        break;
    }
    return ret;
  }

  @Get('/rules/:pipeline/:phase/:app')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions('app:read', 'app:write')
  @ApiBearerAuth('bearerAuth')
  @ApiForbiddenResponse({
    description: 'Error: Unauthorized',
    type: OKDTO,
    isArray: false,
  })
  @ApiOperation({ summary: 'Get alerts Rules and status' })
  @ApiParam({ name: 'pipeline', type: 'string' })
  @ApiParam({ name: 'phase', type: 'string' })
  @ApiParam({ name: 'app', type: 'string' })
  async getRules(
    @Param('pipeline') pipeline: string,
    @Param('phase') phase: string,
    @Param('app') app: string,
    @Request() req: any,
  ) {
    await this.assertAccess(pipeline, phase, req);
    return this.metricsService.getRules({
      pipeline: pipeline,
      phase: phase,
      app: app,
    });
  }
}
