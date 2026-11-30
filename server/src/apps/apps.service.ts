import * as YAML from 'yaml';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PipelinesService } from '../pipelines/pipelines.service';
import { KubernetesService } from '../kubernetes/kubernetes.service';
import { NotificationsService } from '../notifications/notifications.service';
import { IKubectlApp } from '../kubernetes/kubernetes.interface';
import { INotification } from '../notifications/notifications.interface';
import { App } from './app/app';
import {
  AddonStatus,
  IApp,
  Workload,
  WorkloadContainer,
} from './apps.interface';
import type { V1Pod } from '@kubernetes/client-node';
import { IUser } from '../auth/auth.interface';
import { ConfigService } from '../config/config.service';
import { KubectlTemplate } from '../templates/template';
import { Stream, Writable } from 'stream';

// kind del addon de PostgreSQL (el mismo que usa el cliente)
const POSTGRES_ADDON_KIND = 'KuberoAddonPostgres';
import { EventsGateway } from '../events/events.gateway';
import { addonProblems } from './dto/app-validation.dto';

const DNS_LABEL = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

// nombre del addon -> su definición. El nombre (metadata.name) es con lo que
// el operador crea el release del addon y etiqueta sus volúmenes.
export function addonsByName(addons: unknown): Map<string, unknown> {
  const byName = new Map<string, unknown>();
  if (!Array.isArray(addons)) return byName;
  for (const addon of addons) {
    const definitions = addon?.resourceDefinitions;
    if (!definitions || typeof definitions !== 'object') continue;
    for (const definition of Object.values<any>(definitions)) {
      const name = definition?.metadata?.name;
      if (typeof name === 'string') byName.set(name, definition);
    }
  }
  return byName;
}

// requests y limits del contenedor según un tamaño de pod, sin los valores
// vacíos: Kubernetes rechaza una cantidad "" y un tamaño puede dejar alguno
// sin definir
export function podSizeResources(podsize?: {
  resources?: Record<string, unknown>;
}): Record<string, Record<string, string>> {
  const resources: Record<string, Record<string, string>> = {};
  for (const kind of ['requests', 'limits']) {
    const given = podsize?.resources?.[kind];
    if (!given || typeof given !== 'object') continue;
    const values: Record<string, string> = {};
    for (const key of ['cpu', 'memory']) {
      const value = (given as Record<string, unknown>)[key];
      if (typeof value === 'string' && value.trim() !== '') {
        values[key] = value.trim();
      }
    }
    if (Object.keys(values).length > 0) resources[kind] = values;
  }
  return resources;
}

// Kubernetes solo acepta texto en las anotaciones. El interruptor "Forzar
// redirección SSL" del formulario mandaba `true` sin comillas y el operador no
// podía instalar la app: "cannot unmarshal bool into ... annotations of type
// string", sin crear ningún pod. Los booleanos y números pasan a texto (lo que
// ya es texto no cambia) y una anotación vacía (null) se quita; un objeto o una
// lista no tiene una forma de texto obvia, así que se rechaza.
export function stringifyAnnotations(
  annotations: unknown,
  where: string,
): Record<string, string> | undefined {
  if (annotations === undefined || annotations === null) return undefined;
  if (typeof annotations !== 'object' || Array.isArray(annotations)) {
    throw new BadRequestException(
      `Las anotaciones de ${where} deben ser pares de nombre y valor.`,
    );
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(annotations)) {
    if (value === null || value === undefined) continue;
    if (typeof value === 'string') {
      result[key] = value;
    } else if (typeof value === 'boolean' || typeof value === 'number') {
      result[key] = String(value);
    } else {
      throw new BadRequestException(
        `La anotación "${key}" de ${where} debe ser un texto.`,
      );
    }
  }
  return result;
}

// JSON con las claves ordenadas, para comparar definiciones sin depender del
// orden en que el cliente las serializa
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}

@Injectable()
export class AppsService {
  private logger = new Logger(AppsService.name);
  private YAML = YAML;
  // cuánto esperar a que se borre el volumen de un addon eliminado
  static VOLUME_WAIT_MS = 30000;
  static VOLUME_POLL_MS = 2000;
  // intentos al guardar un cambio de addons si la app cambió entremedio
  static readonly ADDON_CHANGE_ATTEMPTS = 3;

  constructor(
    private kubectl: KubernetesService,
    private pipelinesService: PipelinesService,
    private NotificationsService: NotificationsService,
    private configService: ConfigService,
    private eventsGateway: EventsGateway,
  ) {
    //this.logger.log('AppsService initialized');
  }

  public async getApp(
    pipelineName: string,
    phaseName: string,
    appName: string,
    userGroups: string[],
  ) {
    this.logger.debug(
      'get App: ' + appName + ' in ' + pipelineName + ' phase: ' + phaseName,
    );
    const contextName = await this.pipelinesService.getContext(
      pipelineName,
      phaseName,
      userGroups,
    );

    if (contextName) {
      const app = await this.kubectl.getApp(
        pipelineName,
        phaseName,
        appName,
        contextName,
      );
      if (!app?.metadata) {
        throw new NotFoundException(
          `App "${appName}" not found in ${pipelineName}/${phaseName}`,
        );
      }
      app.metadata.managedFields = [{}];
      // El status lo escribe el operador: una app que todavía no procesó (o
      // que no puede procesar, p. ej. si está caído) no lo tiene. Antes esto
      // lanzaba y la API respondía 200 vacío, rompiendo el detalle y el
      // formulario de edición.
      if (app.status) {
        app.status.deployedRelease = undefined;
      }
      return app;
    }
  }

  // El operador crea los contenedores con app.resources, pero el formulario
  // solo manda el tamaño elegido (app.podsize): sin esto los pods quedaban sin
  // requests ni limits (#226). Los recursos salen del tamaño configurado en
  // Kubero, buscado por nombre, y no de lo que mande el cliente: así nadie
  // pide más CPU o memoria que los tamaños definidos.
  private async applyPodSize(app: App): Promise<void> {
    const sizes = (await this.configService.getPodSizes()) ?? [];
    // nunca los recursos que mande el cliente
    app.resources = {};
    if (sizes.length === 0) {
      // sin tamaños configurados no hay límites que aplicar
      return;
    }
    const name = app.podsize?.name;
    // sin tamaño elegido, el primero (como las apps de revisión de PR)
    const size = name ? sizes.find((s) => s.name === name) : sizes[0];
    if (!size) {
      throw new BadRequestException(
        `El tamaño de pod "${name}" no existe. Tamaños disponibles: ` +
          sizes.map((s) => s.name).join(', '),
      );
    }
    app.podsize = size;
    app.resources = podSizeResources(size);
  }

  // Ver stringifyAnnotations. Se aplica al crear y al editar: una app que ya
  // quedó guardada con un booleano se corrige con solo volver a guardarla.
  private normalizeAnnotations(app: App): void {
    if (app.ingress) {
      app.ingress.annotations =
        stringifyAnnotations(app.ingress.annotations, 'ingress') ?? {};
    }
    if (app.serviceAccount) {
      app.serviceAccount.annotations =
        stringifyAnnotations(
          app.serviceAccount.annotations,
          'la cuenta de servicio',
        ) ?? {};
    }
  }

  public async createApp(app: App, user: IUser, userGroups: string[]) {
    this.logger.debug(
      'create App: ' +
        app.name +
        ' in ' +
        app.pipeline +
        ' phase: ' +
        app.phase +
        ' deploymentstrategy: ' +
        app.deploymentstrategy,
    );

    if (process.env.KUBERO_READONLY == 'true') {
      this.logger.log(
        'KUBERO_READONLY is set to true, not creating app ' + app.name,
      );
      return;
    }

    await this.applyPodSize(app);
    this.normalizeAnnotations(app);

    const contextName = await this.pipelinesService.getContext(
      app.pipeline,
      app.phase,
      userGroups,
    );
    await this.assertNoLeftoverAddonVolumes(
      app.pipeline + '-' + app.phase,
      [...addonsByName(app.addons).keys()],
      contextName,
    );
    await this.applySharedTlsSecret(app, contextName);
    await this.kubectl.createApp(app, contextName);

    const m = {
      name: 'newApp',
      user: user.id,
      resource: 'app',
      action: 'create',
      severity: 'normal',
      message:
        'Created new app: ' +
        app.name +
        ' in ' +
        app.pipeline +
        ' phase: ' +
        app.phase,
      pipelineName: app.pipeline,
      phaseName: app.phase,
      appName: app.name,
      data: {
        app: app,
      },
    } as INotification;
    void this.NotificationsService.send(m);

    if (
      app.deploymentstrategy == 'git' &&
      (app.buildstrategy == 'dockerfile' ||
        app.buildstrategy == 'nixpacks' ||
        app.buildstrategy == 'buildpacks')
    ) {
      // no se espera (tiene 2s de retraso), pero un fallo se registra
      this.triggerImageBuildDelayed(
        app.pipeline,
        app.phase,
        app.name,
        userGroups,
      ).catch((error) => {
        this.logger.error(
          'Failed to trigger image build for ' + app.name + ': ' + error,
        );
      });
    }
  }

  // Si KUBERO_SHARED_TLS_SECRET_NAME está seteado, reemplaza el secretName del Ingress por
  // el secreto TLS compartido (copiado al namespace de la app) y deja de pedirle el
  // certificado a cert-manager. Si no está seteado, no hace nada (comportamiento actual).
  // Los datos de un addon (usuario, contraseñas, base) solo se aplican al
  // crearlo: la base ya inicializada los ignora y, en Postgres, el chart
  // conserva la contraseña vieja del secret y el operador queda actualizando
  // el release en bucle. Para usar otros datos hay que borrarlo y recrearlo.
  private assertAddonsUnchanged(
    before: Map<string, unknown>,
    after: Map<string, unknown>,
  ) {
    for (const [name, definition] of after) {
      if (
        before.has(name) &&
        canonical(before.get(name)) !== canonical(definition)
      ) {
        throw new BadRequestException(
          `El addon "${name}" ya existe y sus datos no se pueden modificar. Para usar otros, elimínalo y vuelve a crearlo.`,
        );
      }
    }
  }

  // Un addon nuevo con el nombre de uno borrado antes reutilizaría su volumen
  // (y su base, con los datos y credenciales viejos) en vez de partir de cero.
  private async assertNoLeftoverAddonVolumes(
    namespace: string,
    newAddonNames: string[],
    context: string,
  ) {
    for (const name of newAddonNames) {
      if (!DNS_LABEL.test(name)) continue; // ya lo rechaza AppValidationDto
      const volumes = await this.kubectl.getAddonVolumes(
        namespace,
        name,
        context,
      );
      if (volumes.some((v) => v.metadata?.deletionTimestamp)) {
        throw new ConflictException(
          `El volumen del addon "${name}" anterior todavía se está borrando. Espera unos segundos y vuelve a guardar.`,
        );
      }
      if (volumes.length > 0) {
        throw new ConflictException(
          `Ya existe un volumen de datos de un addon "${name}" anterior. Usa otro nombre o pide a un administrador que lo elimine.`,
        );
      }
    }
  }

  private async deleteAddonVolumes(
    namespace: string,
    addonNames: string[],
    context: string,
  ) {
    for (const name of addonNames) {
      if (!DNS_LABEL.test(name)) continue;
      try {
        const deleted = await this.kubectl.deleteAddonVolumes(
          namespace,
          name,
          context,
        );
        if (deleted.length) {
          this.logger.log(
            `Deleted data volumes of addon ${name} in ${namespace}: ${deleted.join(', ')}`,
          );
        }
      } catch (error) {
        // la app ya se guardó: el volumen queda huérfano, pero no se revierte
        this.logger.error(
          `Could not delete data volumes of addon ${name} in ${namespace}: ${error}`,
        );
      }
    }
  }

  private async applySharedTlsSecret(app: App, context: string) {
    const sharedTlsSecret = await this.kubectl.ensureSharedTlsSecret(
      `${app.pipeline}-${app.phase}`,
      context,
    );
    if (sharedTlsSecret && app.ingress?.tls?.length) {
      app.ingress.tls.forEach((tls) => (tls.secretName = sharedTlsSecret));
      delete app.ingress.annotations['cert-manager.io/cluster-issuer'];
      delete app.ingress.annotations['kubernetes.io/tls-acme'];
    }
  }

  private async triggerImageBuildDelayed(
    pipeline: string,
    phase: string,
    appName: string,
    userGroups: string[],
  ) {
    // delay for 2 seconds to trigger the Image build
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return this.triggerImageBuild(pipeline, phase, appName, userGroups);
  }

  public async triggerImageBuild(
    pipeline: string,
    phase: string,
    appName: string,
    userGroups: string[],
  ) {
    const contextName = await this.pipelinesService.getContext(
      pipeline,
      phase,
      userGroups,
    );
    const namespace = pipeline + '-' + phase;

    const appresult = await this.getApp(pipeline, phase, appName, userGroups);

    const app = appresult as IKubectlApp;
    let repo = '';

    if (app.spec.gitrepo?.admin) {
      repo = app.spec.gitrepo.ssh_url || '';
    } else {
      repo = app.spec.gitrepo?.clone_url || '';
    }

    let dockerfilePath = 'Dockerfile';
    if (app.spec.buildstrategy === 'dockerfile') {
      //dockerfilePath = app.spec.dockerfile || 'Dockerfile';
    } else if (app.spec.buildstrategy === 'nixpacks') {
      dockerfilePath = '.nixpacks/Dockerfile';
    }

    const timestamp = new Date().getTime();
    if (contextName) {
      await this.kubectl.createBuildJob(
        namespace,
        appName,
        pipeline,
        app.spec.buildstrategy,
        dockerfilePath,
        {
          url: repo,
          ref: app.spec.branch, //git commit reference
        },
        {
          image: `${process.env.KUBERO_BUILD_REGISTRY}/${pipeline}-${appName}`,
          tag: app.spec.branch + '-' + timestamp,
        },
        contextName,
      );
    }

    return {
      status: 'ok',
      message: 'build started',
      deploymentstrategy: app?.spec?.deploymentstrategy,
      pipeline: pipeline,
      phase: phase,
      app: appName,
    };
  }

  // delete a app in a pipeline and phase
  public async deleteApp(
    pipelineName: string,
    phaseName: string,
    appName: string,
    user: IUser,
    userGroups: string[],
  ) {
    this.logger.debug(
      'delete App: ' + appName + ' in ' + pipelineName + ' phase: ' + phaseName,
    );

    if (process.env.KUBERO_READONLY == 'true') {
      console.log(
        'KUBERO_READONLY is set to true, not deleting app ' +
          appName +
          ' in ' +
          pipelineName +
          ' phase: ' +
          phaseName,
      );
      return;
    }

    const contextName = await this.pipelinesService.getContext(
      pipelineName,
      phaseName,
      userGroups,
    );
    if (contextName) {
      // los addons se leen antes de borrar la app: después ya no hay de dónde
      const app = await this.kubectl.getApp(
        pipelineName,
        phaseName,
        appName,
        contextName,
      );
      await this.kubectl.deleteApp(
        pipelineName,
        phaseName,
        appName,
        contextName,
      );
      await this.deleteAddonVolumes(
        pipelineName + '-' + phaseName,
        [...addonsByName(app?.spec?.addons).keys()],
        contextName,
      );
      //this.removeAppFromState(pipelineName, phaseName, appName);

      const m = {
        name: 'deleteApp',
        user: user.id,
        resource: 'app',
        action: 'delete',
        severity: 'normal',
        message:
          'Deleted app: ' +
          appName +
          ' in ' +
          pipelineName +
          ' phase: ' +
          phaseName,
        pipelineName: pipelineName,
        phaseName: phaseName,
        appName: appName,
        data: {},
      } as INotification;
      void this.NotificationsService.send(m);
    }
  }

  public async createPRApp(
    branch: string,
    title: string,
    ssh_url: string,
    pipelineName: string | undefined,
    userGroups: string[],
  ) {
    const podSizeList = await this.configService.getPodSizes();

    if (process.env.KUBERO_READONLY == 'true') {
      console.log(
        'KUBERO_READONLY is set to true, not creating PR app ' +
          title +
          ' in ' +
          branch +
          ' pipeline: ' +
          pipelineName,
      );
      return;
    }

    this.logger.debug('createPRApp: ', userGroups, branch, title, ssh_url);
    const pipelines = await this.pipelinesService.listPipelines(userGroups);

    for (const pipeline of pipelines.items) {
      console.log(pipeline.git.repository?.ssh_url, ssh_url);
      console.log(pipeline.reviewapps);

      if (
        pipeline.reviewapps &&
        pipeline.buildpack &&
        pipeline.git.repository &&
        pipeline.git.repository.ssh_url === ssh_url
      ) {
        if (pipelineName && pipelineName != pipeline.name) {
          continue;
        }

        this.logger.debug('found pipeline: ' + pipeline.name);
        const pipelaneName = pipeline.name;
        const phaseName = 'review';
        const websaveTitle = title.toLowerCase().replace(/[^a-z0-9-]/g, '-'); //TODO improve websave title

        const appOptions: IApp = {
          name: websaveTitle,
          pipeline: pipelaneName,
          sleep: 'disabled', //TODO use config value. This is BETA and should be disabled by default
          gitrepo: pipeline.git.repository,
          buildpack: pipeline.buildpack.name,
          deploymentstrategy: pipeline.deploymentstrategy,
          buildstrategy: 'plain', // TODO: use buildstrategy from pipeline
          phase: phaseName,
          branch: branch,
          autodeploy: true,
          podsize: podSizeList[0], //TODO select from podsizelist
          autoscale: false,
          basicAuth: {
            enabled: false,
            realm: '',
            accounts: [],
          },
          envVars:
            pipeline.phases.find((p) => p.name == phaseName)?.defaultEnvvars ||
            [],
          extraVolumes: [], //TODO Not sure how to handlle extra Volumes on PR Apps
          serviceAccount: {
            annotations: {},
            create: false,
            name: '',
          },
          image: {
            containerPort: 8080, //TODO use custom containerport
            repository: pipeline.dockerimage, // FIXME: Maybe needs a lookup into buildpack
            tag: 'main',
            command: [''],
            pullPolicy: 'Always',
            fetch: pipeline.buildpack.fetch,
            build: pipeline.buildpack.build,
            run: pipeline.buildpack.run,
          },
          web: {
            replicaCount: 1,
            autoscaling: {
              minReplicas: 0,
              maxReplicas: 0,
              targetCPUUtilizationPercentage: 0,
              targetMemoryUtilizationPercentage: 0,
            },
          },
          worker: {
            replicaCount: 0, // TODO should be dynamic
            autoscaling: {
              minReplicas: 0,
              maxReplicas: 0,
              targetCPUUtilizationPercentage: 0,
              targetMemoryUtilizationPercentage: 0,
            },
          },
          cronjobs: [],
          addons: [],
          resources: {},
          ingress: {
            annotations: {},
            className: process.env.INGRESS_CLASSNAME || 'nginx',
            enabled: true,
            hosts: [
              {
                host:
                  websaveTitle +
                  '.' +
                  pipeline.phases.find((p) => p.name == phaseName)?.domain,
                paths: [
                  {
                    path: '/',
                    pathType: 'Prefix',
                  },
                ],
              },
            ],
            tls: [],
          },
          healthcheck: {
            enabled: false,
            path: '/',
            startupSeconds: 90,
            timeoutSeconds: 3,
            periodSeconds: 10,
          },
        };
        const app = new App(appOptions);

        //TODO: Logad git user
        const user = {
          username: 'unknown',
        } as IUser;

        await this.createApp(app, user, userGroups);
        return { status: 'ok', message: 'app created ' + app.name };
      }
    }
  }

  public async getAllAppsList(contextName: string) {
    this.logger.debug('getAppsList');

    const apps = await this.kubectl.getAllAppsList(contextName);
    const appslist = [] as IApp[];
    for (const app of apps.items) {
      appslist.push(app.spec);
    }
    return appslist;
  }

  public async getAppsByRepoAndBranch(repository: string, branch: string) {
    this.logger.debug('getAppsByBranch: ' + branch);

    const appslist = await this.getAllAppsList(
      process.env.KUBERO_CONTEXT || 'default',
    );
    const apps: IApp[] = [];
    for (const app of appslist) {
      if (app.branch === branch && repository === app.gitrepo?.ssh_url) {
        apps.push(app);
      }
    }
    return apps;
  }

  // delete a pr app in all pipelines that have review apps enabled and the same ssh_url
  public async deletePRApp(
    branch: string,
    title: string,
    ssh_url: string,
    userGroups: string[],
  ) {
    this.logger.debug('destroyPRApp');
    const websaveTitle = title.toLowerCase().replace(/[^a-z0-9-]/g, '-'); //TODO improve websave title

    const appslist = await this.getAllAppsList(
      process.env.KUBERO_CONTEXT || 'default',
    );

    for (const app of appslist) {
      if (
        app.phase === 'review' &&
        app.gitrepo &&
        app.gitrepo.ssh_url === ssh_url &&
        app.branch === branch
      ) {
        const user = {
          username: 'unknown',
        } as IUser;

        await this.deleteApp(
          app.pipeline,
          app.phase,
          websaveTitle,
          user,
          userGroups,
        );
      }
    }
  }

  public async rebuildApp(app: IApp, userGroups: string[]) {
    this.logger.debug(
      'rebuild App: ' +
        app.name +
        ' in ' +
        app.pipeline +
        ' phase: ' +
        app.phase,
    );

    const contextName = await this.pipelinesService.getContext(
      app.pipeline,
      app.phase,
      userGroups,
    );

    if (contextName) {
      if (
        app.deploymentstrategy == 'docker' ||
        app.buildstrategy == undefined ||
        app.buildstrategy == 'plain'
      ) {
        await this.kubectl.restartApp(
          app.pipeline,
          app.phase,
          app.name,
          'web',
          contextName,
        );
        await this.kubectl.restartApp(
          app.pipeline,
          app.phase,
          app.name,
          'worker',
          contextName,
        );
      } else {
        // rebuild for buildstrategy git/dockerfile or git/nixpacks
        await this.triggerImageBuild(
          app.pipeline,
          app.phase,
          app.name,
          userGroups,
        );
      }

      const m = {
        name: 'restartApp',
        user: '',
        resource: 'app',
        action: 'restart',
        severity: 'normal',
        message:
          'Rebuild app: ' +
          app.name +
          ' in ' +
          app.pipeline +
          ' phase: ' +
          app.phase,
        pipelineName: app.pipeline,
        phaseName: app.phase,
        appName: app.name,
        data: {},
      } as INotification;
      void this.NotificationsService.send(m);
    }
  }

  public async getTemplate(
    pipelineName: string,
    phaseName: string,
    appName: string,
    userGroups: string[],
  ) {
    const app = await this.getApp(pipelineName, phaseName, appName, userGroups);

    const a = app as IKubectlApp;
    const t = new KubectlTemplate(a.spec);

    //Convert template to Yaml
    const template = this.YAML.stringify(t, {
      indent: 4,
      resolveKnownTags: true,
    });

    return template;
  }

  public async restartApp(
    pipelineName: string,
    phaseName: string,
    appName: string,
    user: IUser,
    userGroups: string[],
  ) {
    if (process.env.KUBERO_READONLY == 'true') {
      console.log(
        'KUBERO_READONLY is set to true, not restarting app' +
          appName +
          ' in ' +
          pipelineName +
          ' phase: ' +
          phaseName,
      );
      return;
    }

    this.logger.debug(
      'restart App: ' +
        appName +
        ' in ' +
        pipelineName +
        ' phase: ' +
        phaseName,
    );
    const contextName = await this.pipelinesService.getContext(
      pipelineName,
      phaseName,
      userGroups,
    );
    if (contextName) {
      await this.kubectl.restartApp(
        pipelineName,
        phaseName,
        appName,
        'web',
        contextName,
      );
      await this.kubectl.restartApp(
        pipelineName,
        phaseName,
        appName,
        'worker',
        contextName,
      );

      const m = {
        name: 'restartApp',
        user: user.id,
        resource: 'app',
        action: 'restart',
        severity: 'normal',
        message:
          'Restarted app: ' +
          appName +
          ' in ' +
          pipelineName +
          ' phase: ' +
          phaseName,
        pipelineName: pipelineName,
        phaseName: phaseName,
        appName: appName,
        data: {},
      } as INotification;
      void this.NotificationsService.send(m);
    }
  }

  // update an app in a pipeline and phase
  public async updateApp(
    app: App,
    resourceVersion: string,
    user: IUser,
    userGroups: string[],
    generation?: string,
  ) {
    this.logger.debug(
      'update App: ' +
        app.name +
        ' in ' +
        app.pipeline +
        ' phase: ' +
        app.phase,
    );
    //await this.pipelinesService.setContext(app.pipeline, app.phase);

    if (process.env.KUBERO_READONLY == 'true') {
      console.log(
        'KUBERO_READONLY is set to true, not updating app ' + app.name,
      );
      return;
    }

    await this.applyPodSize(app);
    this.normalizeAnnotations(app);

    const contextName = await this.pipelinesService.getContext(
      app.pipeline,
      app.phase,
      userGroups,
    );

    // antes de disparar builds o tocar el clúster: un cambio rechazado no
    // debe dejar nada a medias
    const namespace = app.pipeline + '-' + app.phase;
    let removedAddons: string[] = [];
    let version = resourceVersion;
    if (contextName) {
      const previous = await this.kubectl.getApp(
        app.pipeline,
        app.phase,
        app.name,
        contextName,
      );
      // El operador escribe el estado de la app (status) después de cada
      // despliegue, y eso cambia su resourceVersion aunque nadie haya tocado su
      // configuración. Si la configuración (generation) sigue siendo la que se
      // cargó en el formulario, se guarda sobre la versión actual; si cambió,
      // alguien más guardó la app y el conflicto es real.
      if (
        generation !== undefined &&
        previous?.metadata?.resourceVersion &&
        String(previous.metadata.generation) === String(generation)
      ) {
        version = previous.metadata.resourceVersion;
      }
      const before = addonsByName(previous?.spec?.addons);
      const after = addonsByName(app.addons);
      this.assertAddonsUnchanged(before, after);
      await this.assertNoLeftoverAddonVolumes(
        namespace,
        [...after.keys()].filter((name) => !before.has(name)),
        contextName,
      );
      removedAddons = [...before.keys()].filter((name) => !after.has(name));
    }

    if (
      app.deploymentstrategy == 'git' &&
      (app.buildstrategy == 'dockerfile' ||
        app.buildstrategy == 'nixpacks' ||
        app.buildstrategy == 'buildpacks')
    ) {
      await this.triggerImageBuild(
        app.pipeline,
        app.phase,
        app.name,
        userGroups,
      );
    }

    if (contextName) {
      await this.applySharedTlsSecret(app, contextName);
      await this.kubectl.updateApp(app, version, contextName);
      await this.deleteAddonVolumes(namespace, removedAddons, contextName);
      // IMPORTANT TODO : Update this.appStateList !!

      const m = {
        name: 'updateApp',
        user: user.id,
        resource: 'app',
        action: 'update',
        severity: 'normal',
        message:
          'Updated app: ' +
          app.name +
          ' in ' +
          app.pipeline +
          ' phase: ' +
          app.phase,
        pipelineName: app.pipeline,
        phaseName: app.phase,
        appName: app.name,
        data: {
          app: app,
        },
      } as INotification;
      void this.NotificationsService.send(m);
    }
  }

  // Los addons de una app ya creada se agregan y se quitan al instante, sin
  // esperar a "Actualizar": antes un addon "eliminado" seguía existiendo hasta
  // guardar la app, y el estudiante podía creer que ya lo había borrado. Solo
  // cambia la lista de addons; el resto de la app queda como está guardado,
  // así otros cambios del formulario sin guardar no se aplican por accidente.
  public async addAddon(
    pipelineName: string,
    phaseName: string,
    appName: string,
    addon: unknown,
    user: IUser,
    userGroups: string[],
  ): Promise<{ resourceVersion: string; generation: number }> {
    const problems = addonProblems([addon]);
    if (problems.length > 0) {
      throw new BadRequestException(problems.join('. '));
    }
    const names = [...addonsByName([addon]).keys()];
    if (names.length === 0) {
      throw new BadRequestException('El addon no tiene nombre');
    }

    const { resourceVersion, generation } = await this.changeAddons(
      pipelineName,
      phaseName,
      appName,
      userGroups,
      async (addons, namespace, context) => {
        const existing = addonsByName(addons);
        const repeated = names.find((name) => existing.has(name));
        if (repeated) {
          throw new ConflictException(
            `Esta app ya tiene un addon "${repeated}". Usa otro nombre.`,
          );
        }
        await this.assertNoLeftoverAddonVolumes(namespace, names, context);
        return [...addons, addon];
      },
    );
    this.notifyAddonChange(
      pipelineName,
      phaseName,
      appName,
      user,
      'Added addon ' + names.join(', ') + ' to app: ' + appName,
    );
    return { resourceVersion, generation };
  }

  public async removeAddon(
    pipelineName: string,
    phaseName: string,
    appName: string,
    addonName: string,
    user: IUser,
    userGroups: string[],
  ): Promise<{
    resourceVersion: string;
    generation: number;
    volumesPending: boolean;
  }> {
    if (!DNS_LABEL.test(addonName)) {
      throw new BadRequestException('El nombre del addon no es válido');
    }
    let removed: string[] = [];
    const { resourceVersion, generation, namespace, context } =
      await this.changeAddons(
        pipelineName,
        phaseName,
        appName,
        userGroups,
        async (addons) => {
          const matches = (a: unknown) => addonsByName([a]).has(addonName);
          const kept = addons.filter((a) => !matches(a));
          if (kept.length === addons.length) {
            throw new NotFoundException(
              `La app no tiene un addon "${addonName}"`,
            );
          }
          removed = [...addonsByName(addons.filter(matches)).keys()];
          return kept;
        },
      );

    // se espera a que el volumen desaparezca: así crear enseguida otro addon
    // con el mismo nombre parte con una base nueva en vez de chocar con el
    // volumen que aún se está borrando
    await this.deleteAddonVolumes(namespace, removed, context);
    const volumesPending = !(await this.waitForAddonVolumesGone(
      namespace,
      removed,
      context,
    ));
    this.notifyAddonChange(
      pipelineName,
      phaseName,
      appName,
      user,
      'Removed addon ' + removed.join(', ') + ' from app: ' + appName,
    );
    return { resourceVersion, generation, volumesPending };
  }

  // Lee la app guardada, aplica el cambio a su lista de addons y la reemplaza
  // con su resourceVersion. Si alguien la guardó entremedio, vuelve a leerla y
  // reintenta en vez de pisar ese cambio.
  private async changeAddons(
    pipelineName: string,
    phaseName: string,
    appName: string,
    userGroups: string[],
    change: (
      addons: unknown[],
      namespace: string,
      context: string,
    ) => Promise<unknown[]>,
  ): Promise<{
    resourceVersion: string;
    generation: number;
    namespace: string;
    context: string;
  }> {
    const context = await this.pipelinesService.getContext(
      pipelineName,
      phaseName,
      userGroups,
    );
    if (!context) {
      throw new NotFoundException('Pipeline o fase no encontrados');
    }
    const namespace = pipelineName + '-' + phaseName;

    for (let attempt = 1; ; attempt++) {
      const current = await this.kubectl.getApp(
        pipelineName,
        phaseName,
        appName,
        context,
      );
      if (!current?.metadata?.name) {
        throw new NotFoundException(`La app "${appName}" no existe`);
      }
      const addons = Array.isArray(current.spec?.addons)
        ? (current.spec.addons as unknown[])
        : [];
      const next = await change(addons, namespace, context);
      try {
        const updated = await this.kubectl.replaceAppObject(
          namespace,
          appName,
          { ...current, spec: { ...current.spec, addons: next } } as any,
          context,
        );
        return {
          resourceVersion: updated?.metadata?.resourceVersion as string,
          generation: updated?.metadata?.generation as number,
          namespace,
          context,
        };
      } catch (error) {
        if (
          error instanceof ConflictException &&
          attempt < AppsService.ADDON_CHANGE_ATTEMPTS
        ) {
          continue;
        }
        throw error;
      }
    }
  }

  // true si los volúmenes de esos addons desaparecieron antes del plazo
  private async waitForAddonVolumesGone(
    namespace: string,
    addonNames: string[],
    context: string,
  ): Promise<boolean> {
    const names = addonNames.filter((name) => DNS_LABEL.test(name));
    const deadline = Date.now() + AppsService.VOLUME_WAIT_MS;
    for (;;) {
      let pending = false;
      for (const name of names) {
        try {
          const volumes = await this.kubectl.getAddonVolumes(
            namespace,
            name,
            context,
          );
          pending ||= volumes.length > 0;
        } catch {
          // no se pudo consultar: se informa como pendiente
          pending = true;
        }
      }
      if (!pending) return true;
      if (Date.now() >= deadline) return false;
      await new Promise((r) => setTimeout(r, AppsService.VOLUME_POLL_MS));
    }
  }

  private notifyAddonChange(
    pipelineName: string,
    phaseName: string,
    appName: string,
    user: IUser,
    message: string,
  ) {
    const m = {
      name: 'updateApp',
      user: user.id,
      resource: 'app',
      action: 'update',
      severity: 'normal',
      message: message + ' in ' + pipelineName + ' phase: ' + phaseName,
      pipelineName,
      phaseName,
      appName,
      data: {},
    } as INotification;
    void this.NotificationsService.send(m);
  }

  public async getPods(
    pipelineName: string,
    phaseName: string,
    appName: string,
    userGroups: string[],
  ): Promise<Workload[]> {
    const contextName = await this.pipelinesService.getContext(
      pipelineName,
      phaseName,
      userGroups,
    );
    const namespace = pipelineName + '-' + phaseName;

    const workloads: Workload[] = [];

    if (contextName) {
      const workload = await this.kubectl.getPods(namespace, contextName);
      for (const pod of workload) {
        // check if app label name starts with appName
        if (!pod.metadata?.generateName?.startsWith(appName + '-kuberoapp')) {
          continue;
        }
        workloads.push(this.toWorkload(pod, pipelineName, phaseName));
      }
    }
    return workloads;
  }

  // Estado de los pods de cada addon de la app. Los charts de los addons
  // marcan sus pods con app.kubernetes.io/instance = nombre del release, que el
  // operador crea con el nombre del recurso del addon (p. ej. server-postgres).
  // Mismo acceso que getPods: getContext rechaza un pipeline de otro equipo.
  public async getAddonsStatus(
    pipelineName: string,
    phaseName: string,
    appName: string,
    userGroups: string[],
  ): Promise<AddonStatus[]> {
    const contextName = await this.pipelinesService.getContext(
      pipelineName,
      phaseName,
      userGroups,
    );
    if (!contextName) {
      return [];
    }
    const app = await this.kubectl.getApp(
      pipelineName,
      phaseName,
      appName,
      contextName,
    );
    const addons = ((app?.spec?.addons ?? []) as unknown[])
      .map((addon) => {
        const entry = addon as {
          kind?: string;
          resourceDefinitions?: Record<
            string,
            { metadata?: { name?: string } }
          >;
        };
        const definition = Object.values(entry?.resourceDefinitions ?? {})[0];
        return {
          name: definition?.metadata?.name ?? '',
          kind: entry?.kind ?? '',
        };
      })
      .filter((addon) => addon.name);
    if (!addons.length) {
      return [];
    }
    const pods = await this.kubectl.getPods(
      pipelineName + '-' + phaseName,
      contextName,
    );
    return addons.map((addon) => ({
      ...addon,
      pods: pods
        .filter(
          (pod) =>
            pod.metadata?.labels?.['app.kubernetes.io/instance'] === addon.name,
        )
        .map((pod) => this.toWorkload(pod, pipelineName, phaseName)),
    }));
  }

  // Respaldo (pg_dump) de la base de un addon de PostgreSQL de la app. Corre
  // dentro del propio contenedor del addon, con su usuario y su base
  // (POSTGRES_USER y POSTGRES_DB) por el socket local, así que Kubero no maneja
  // la contraseña. `onStart` avisa cuando llega el primer byte, para que el
  // controlador recién ahí responda como descarga: si falla antes, todavía
  // puede devolver un error normal.
  public async backupPostgresAddon(
    pipelineName: string,
    phaseName: string,
    appName: string,
    addonName: string,
    user: IUser,
    userGroups: string[],
    output: Writable,
    onStart: () => void,
  ): Promise<void> {
    // rechaza (403/404) un pipeline de otro equipo o una fase que no existe
    const contextName = await this.pipelinesService.getContext(
      pipelineName,
      phaseName,
      userGroups,
    );
    const app = await this.kubectl.getApp(
      pipelineName,
      phaseName,
      appName,
      contextName,
    );
    // solo un addon de PostgreSQL de esta app: el nombre no puede apuntar a
    // otro pod del namespace
    const isPostgresAddon = ((app?.spec?.addons ?? []) as unknown[]).some(
      (addon: any) =>
        addon?.kind === POSTGRES_ADDON_KIND &&
        Object.values(addon?.resourceDefinitions ?? {}).some(
          (definition: any) => definition?.metadata?.name === addonName,
        ),
    );
    if (!app || !isPostgresAddon) {
      throw new NotFoundException(
        `La app ${appName} no tiene un addon de PostgreSQL llamado "${addonName}".`,
      );
    }

    const namespace = pipelineName + '-' + phaseName;
    const pod = (await this.kubectl.getPods(namespace, contextName)).find(
      (p) =>
        p.metadata?.labels?.['app.kubernetes.io/instance'] === addonName &&
        p.status?.phase === 'Running',
    );
    if (!pod?.metadata?.name) {
      throw new ConflictException(
        'La base de datos no está corriendo. Espera a que el addon esté listo e inténtalo de nuevo.',
      );
    }
    const container =
      pod.spec?.containers?.find((c) => c.name === 'postgres')?.name ??
      pod.spec?.containers?.[0]?.name ??
      'postgres';

    let started = false;
    const stdout = new Writable({
      write(chunk, _encoding, done) {
        if (!started) {
          started = true;
          onStart();
        }
        if (output.write(chunk)) done();
        else output.once('drain', () => done());
      },
    });
    // solo para explicar un fallo; se guarda poco
    let errors = '';
    const stderr = new Writable({
      write(chunk, _encoding, done) {
        if (errors.length < 2000) errors += String(chunk);
        done();
      },
    });

    const status = await this.kubectl.execCommand(
      namespace,
      pod.metadata.name,
      container,
      [
        'sh',
        '-c',
        // sin usuario propio el addon usa "postgres", y sin base, la del usuario
        'exec pg_dump --no-owner --no-privileges -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-${POSTGRES_USER:-postgres}}"',
      ],
      stdout,
      stderr,
      contextName,
    );
    if (status?.status !== 'Success') {
      this.logger.warn(
        `Backup of addon ${addonName} in ${namespace} failed: ${status?.message ?? ''} ${errors.trim()}`,
      );
      throw new ConflictException(
        'No se pudo generar el respaldo de la base de datos.',
      );
    }
    // un respaldo vacío igual se entrega como archivo
    if (!started) onStart();

    void this.NotificationsService.send({
      name: 'backupAddon',
      user: user.id,
      resource: 'app',
      action: 'backup',
      severity: 'normal',
      message: `Downloaded a backup of addon ${addonName} in ${pipelineName} phase: ${phaseName}`,
      pipelineName,
      phaseName,
      appName,
      data: {},
    } as INotification);
  }

  private toWorkload(
    pod: V1Pod,
    pipelineName: string,
    phaseName: string,
  ): Workload {
    const workload = {
      name: pod.metadata?.name,
      namespace: pod.metadata?.namespace,
      phase: phaseName,
      pipeline: pipelineName,
      status: pod.status?.phase,
      age: pod.metadata?.creationTimestamp,
      startTime: pod.status?.startTime,
      containers: [] as WorkloadContainer[],
    } as Workload;

    const scheduled = pod.status?.conditions?.find(
      (condition) => condition.type === 'PodScheduled',
    );
    if (scheduled?.status === 'False' && scheduled.message) {
      workload.unschedulable = scheduled.message;
    }

    for (const container of pod.spec?.containers ?? []) {
      // por nombre: Kubernetes no garantiza que containerStatuses venga en el
      // mismo orden que spec.containers
      const status = pod.status?.containerStatuses?.find(
        (s) => s.name === container.name,
      );
      const terminated = status?.lastState?.terminated;
      workload.containers.push({
        name: container.name,
        image: container.image,
        restartCount: status?.restartCount,
        ready: status?.ready,
        started: status?.started,
        waitingReason: status?.state?.waiting?.reason,
        // por qué terminó la última vez (OOMKilled = se quedó sin memoria)
        lastTerminationReason: terminated?.reason,
        lastExitCode: terminated?.exitCode,
        lastTerminatedAt: terminated?.finishedAt,
      } as WorkloadContainer);
    }
    return workload;
  }

  public async execInContainer(
    pipelineName: string,
    phaseName: string,
    appName: string,
    podName: string,
    containerName: string,
    command: string,
    user: IUser,
    userGroups: string[],
  ) {
    /*TODO: Fails. Needs to be loaded somewhere
    const settings = await this.settingsService.getSettings();
    console.log(settings.kubero?.console?.enabled)
    if (settings.kubero?.console?.enabled != true) {
        this.logger.warning('Warning: console is nost set or disabled in config');
        return;
    }
    */

    const contextName = await this.pipelinesService.getContext(
      pipelineName,
      phaseName,
      userGroups,
    );
    if (contextName) {
      const streamname = `${pipelineName}-${phaseName}-${appName}-${podName}-${containerName}-terminal`;

      if (process.env.KUBERO_READONLY == 'true') {
        console.log(
          'KUBERO_READONLY is set to true, terminal access not allowed',
        );
        return;
      }

      if (this.eventsGateway.execStreams[streamname]) {
        if (
          this.eventsGateway.execStreams[streamname].websocket.readyState ==
          this.eventsGateway.execStreams[streamname].websocket.OPEN
        ) {
          console.log('execInContainer: execStream already running');
          return;
        } else {
          console.log(
            'CLOSED',
            this.eventsGateway.execStreams[streamname].websocket.CLOSED,
          );
          console.log(
            'execInContainer: execStream already running but not open, deleting :',
            this.eventsGateway.execStreams[streamname].websocket.readyState,
          );
          delete this.eventsGateway.execStreams[streamname];

          // wait a bit to make sure the stream is closed
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
      }

      const execStream = new Stream.PassThrough();

      const namespace = pipelineName + '-' + phaseName;
      const ws = await this.kubectl
        .execInContainer(
          namespace,
          podName,
          containerName,
          command,
          execStream,
          contextName,
        )
        .catch((error) => {
          console.log(error);
          return;
        });

      if (!ws || ws.readyState != ws.OPEN) {
        console.log('execInContainer: ws is undefined or not open');
        return;
      }

      const stream = {
        websocket: ws as unknown as WebSocket,
        stream: execStream,
      };
      this.eventsGateway.execStreams[streamname] = stream;

      // sending the terminal output to the client
      ws.on('message', (data: Buffer) => {
        this.eventsGateway.sendTerminalLine(streamname, data.toString());
      });
    }
  }

  public async countApps(): Promise<number> {
    const contextName = this.kubectl.getCurrentContext();
    const apps = await this.kubectl.getAllAppsList(contextName);
    return apps.items.length;
  }
}
