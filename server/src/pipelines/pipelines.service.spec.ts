import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PipelinesService } from './pipelines.service';
import { IUser } from 'src/auth/auth.interface';
import { IPipeline } from './pipelines.interface';

jest.mock('../config/buildpack/buildpack', () => ({
  Buildpack: {
    SetSecurityContext: jest.fn((ctx) => ctx),
  },
}));

export const mockPipeline: IPipeline = {
  name: 'pipe1',
  domain: 'pipe1.example.com',
  reviewapps: false,
  phases: [
    {
      name: 'dev',
      enabled: true,
      context: 'ctx1',
      defaultEnvvars: [],
      domain: 'dev.pipe1.example.com',
      // apps: [] // falls im Interface vorhanden
    },
    {
      name: 'prod',
      enabled: false,
      context: 'ctx2',
      defaultEnvvars: [],
      domain: 'prod.pipe1.example.com',
      // apps: []
    },
  ],
  buildpack: {} as any,
  git: {
    keys: { priv: undefined, pub: undefined },
    provider: 'github',
    repository: undefined,
    webhook: {},
  },
  registry: {
    host: 'docker.io',
    username: 'user',
    password: 'pass',
  },
  dockerimage: 'repo/image:tag',
  deploymentstrategy: 'git',
  buildstrategy: 'dockerfile',
  resourceVersion: '1',
};

describe('PipelinesService', () => {
  let service: PipelinesService;
  let kubectl: any;
  let notificationsService: any;

  beforeEach(() => {
    kubectl = {
      getPipelinesList: jest.fn(),
      getPipeline: jest.fn(),
      getAppsList: jest.fn(),
      setCurrentContext: jest.fn(),
      updatePipeline: jest.fn(),
      createPipeline: jest.fn(),
      deletePipeline: jest.fn(),
    };
    notificationsService = {
      send: jest.fn(),
    };
    service = new PipelinesService(kubectl, notificationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('listPipelines', () => {
    it('should return pipeline list', async () => {
      kubectl.getPipelinesList.mockResolvedValue({
        items: [
          { spec: { name: 'pipe1', phases: [] } },
          { spec: { name: 'pipe2', phases: [] } },
        ],
      });
      const result = await service.listPipelines();
      expect(result.items.length).toBe(2);
      expect(result.items[0].name).toBe('pipe1');
    });

    it('should redact git keys and registry password', async () => {
      kubectl.getPipelinesList.mockResolvedValue({
        items: [
          {
            spec: {
              name: 'pipe1',
              phases: [],
              git: { keys: { priv: 'priv', pub: 'pub' } },
              registry: { host: 'docker.io', username: 'user', password: 'x' },
            },
          },
        ],
      });
      const result = await service.listPipelines();
      expect(result.items[0].git.keys.priv).toBeUndefined();
      expect(result.items[0].git.keys.pub).toBeUndefined();
      expect(result.items[0].registry.password).toBe('');
    });
  });

  describe('listPipelinesWithAppSummary', () => {
    const phase = (name: string, enabled = true) => ({
      name,
      enabled,
      context: 'ctx',
    });
    const app = (namespace: string, name: string, extra: object = {}) => ({
      metadata: { namespace, name },
      spec: {
        name,
        image: { repository: `ghcr.io/x/${name}`, tag: 'latest' },
        envVars: [{ name: 'SECRET', value: 'no-debe-salir' }],
        ...extra,
      },
    });

    beforeEach(() => {
      // el usuario solo ve "uct-map" (la lista ya viene filtrada por equipo)
      kubectl.getPipelinesList.mockResolvedValue({
        items: [
          {
            spec: {
              name: 'uct-map',
              phases: [
                phase('production'),
                phase('test'),
                phase('stage', false),
              ],
            },
          },
        ],
      });
      kubectl.listAppsInAllNamespaces = jest.fn().mockResolvedValue([
        app('uct-map-production', 'frontend'),
        app('uct-map-production', 'api'),
        app('uct-map-test', 'api'),
        app('roomies-test', 'ajena'), // de otro equipo
      ]);
    });

    it('agrupa las apps por fase con una sola lista de apps', async () => {
      const result = await service.listPipelinesWithAppSummary(['team']);
      const phases = result.items[0].phases as any[];
      expect(phases.map((p) => p.apps.map((a: any) => a.name))).toEqual([
        ['frontend', 'api'],
        ['api'],
        [],
      ]);
      expect(phases[0].apps[0]).toEqual({
        name: 'frontend',
        image: { repository: 'ghcr.io/x/frontend', tag: 'latest' },
      });
      expect(kubectl.listAppsInAllNamespaces).toHaveBeenCalledTimes(1);
      expect(kubectl.getPipelinesList).toHaveBeenCalledWith(['team']);
      expect(kubectl.getPipeline).not.toHaveBeenCalled();
    });

    it('no incluye apps de pipelines ajenos ni las variables de entorno', async () => {
      const json = JSON.stringify(
        await service.listPipelinesWithAppSummary(['team']),
      );
      expect(json).not.toContain('ajena');
      expect(json).not.toContain('no-debe-salir');
      expect(json).not.toContain('envVars');
    });

    it('propaga el error de Kubernetes en vez de mostrar cero apps', async () => {
      kubectl.listAppsInAllNamespaces.mockRejectedValue(new Error('boom'));
      await expect(service.listPipelinesWithAppSummary()).rejects.toThrow(
        'boom',
      );
    });
  });

  describe('getPipelineWithApps', () => {
    it('should return pipeline with apps', async () => {
      kubectl.setCurrentContext.mockResolvedValue(undefined);
      kubectl.getPipeline.mockResolvedValue({
        spec: {
          name: 'pipe1',
          git: { keys: { priv: 'priv', pub: 'pub' } },
          registry: { host: 'docker.io', username: 'user', password: 'x' },
          phases: [
            { name: 'dev', enabled: true },
            { name: 'prod', enabled: false },
          ],
        },
      });
      kubectl.getAppsList.mockResolvedValue({
        items: [{ spec: { name: 'app1' } }, { spec: { name: 'app2' } }],
      });
      jest.spyOn(service, 'getContext').mockResolvedValue('ctx');
      const result = await service.getPipelineWithApps('pipe1');
      expect(result?.name).toBe('pipe1');
      expect(result?.phases.length).toBe(2);
      expect(result?.git.keys.priv).toBeUndefined();
      expect(result?.git.keys.pub).toBeUndefined();
      expect(result?.registry?.password).toBe('');
    });

    it('should return undefined if pipeline spec or keys missing', async () => {
      kubectl.setCurrentContext.mockResolvedValue(undefined);
      kubectl.getPipeline.mockResolvedValue({ spec: undefined });
      const result = await service.getPipelineWithApps('pipe1');
      expect(result).toBeUndefined();
    });
  });

  describe('getContext', () => {
    it('should return context for phase', async () => {
      service.listPipelines = jest.fn().mockResolvedValue({
        items: [
          {
            name: 'pipe1',
            phases: [{ name: 'dev', context: 'ctx1' }],
          },
        ],
      });
      const ctx = await service.getContext('pipe1', 'dev', [
        'group1',
        'group2',
      ]);
      expect(ctx).toBe('ctx1');
    });

    it('should throw Forbidden if the user has no access to the pipeline', async () => {
      service.listPipelines = jest.fn().mockResolvedValue({
        items: [],
      });
      await expect(
        service.getContext('pipe1', 'dev', ['group1', 'group2']),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFound if the phase does not exist', async () => {
      service.listPipelines = jest.fn().mockResolvedValue({
        items: [{ name: 'pipe1', phases: [{ name: 'dev', context: 'ctx1' }] }],
      });
      await expect(
        service.getContext('pipe1', 'prod', ['group1']),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getPipeline', () => {
    it('should return pipeline spec with resourceVersion', async () => {
      kubectl.getPipeline.mockResolvedValue({
        spec: {
          name: 'pipe1',
          buildpack: {
            fetch: { securityContext: {} },
            build: { securityContext: {} },
            run: { securityContext: {} },
          },
          git: { keys: { priv: 'priv', pub: 'pub' } },
        },
        metadata: { resourceVersion: '123' },
      });
      const result = await service.getPipeline('pipe1');
      expect(result?.name).toBe('pipe1');
      expect(result?.resourceVersion).toBe('123');
      expect(result?.git.keys.priv).toBeUndefined();
      expect(result?.git.keys.pub).toBeUndefined();
    });

    it('should return undefined if getPipeline fails', async () => {
      kubectl.getPipeline.mockRejectedValue(new Error('fail'));
      const result = await service.getPipeline('pipe1');
      expect(result).toBeUndefined();
    });

    it('should not fail for a pipeline without git or buildpack', async () => {
      kubectl.getPipeline.mockResolvedValue({
        spec: { name: 'pipe1' },
        metadata: { resourceVersion: '5' },
      });
      const result = await service.getPipeline('pipe1');
      expect(result?.name).toBe('pipe1');
      expect(result?.resourceVersion).toBe('5');
    });

    it('should mask the registry password', async () => {
      kubectl.getPipeline.mockResolvedValue({
        spec: {
          name: 'pipe1',
          registry: { host: 'docker.io', username: 'user', password: 'secret' },
        },
      });
      const result = await service.getPipeline('pipe1');
      expect(result?.registry?.password).toBe('');
      expect(result?.registry?.host).toBe('docker.io');
    });
  });

  describe('userHasAccessToPipeline', () => {
    it('should return true when the pipeline is in the filtered list', async () => {
      service.listPipelines = jest.fn().mockResolvedValue({
        items: [{ name: 'pipe1' }, { name: 'pipe2' }],
      });
      const result = await service.userHasAccessToPipeline('pipe1', ['group1']);
      expect(service.listPipelines).toHaveBeenCalledWith(['group1']);
      expect(result).toBe(true);
    });

    it('should return false when the pipeline is not in the filtered list', async () => {
      service.listPipelines = jest.fn().mockResolvedValue({ items: [] });
      const result = await service.userHasAccessToPipeline('pipe1', ['group1']);
      expect(result).toBe(false);
    });
  });

  describe('deletePipeline', () => {
    it('should not delete if KUBERO_READONLY is true', async () => {
      process.env.KUBERO_READONLY = 'true';
      const user = { username: 'test' } as IUser;
      const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
      await service.deletePipeline('pipe1', user);
      expect(spy).toHaveBeenCalledWith(
        'KUBERO_READONLY is set to true, not deleting pipeline pipe1',
      );
      spy.mockRestore();
      delete process.env.KUBERO_READONLY;
    });

    it('should delete pipeline and send notification', async () => {
      kubectl.getPipeline.mockResolvedValue({ name: 'pipe1' });
      kubectl.deletePipeline.mockResolvedValue(undefined);
      const user = { username: 'test' } as IUser;
      await service.deletePipeline('pipe1', user);
      expect(kubectl.deletePipeline).toHaveBeenCalledWith('pipe1');
      expect(notificationsService.send).toHaveBeenCalled();
    });

    it('sends the notification with the secrets redacted', async () => {
      kubectl.getPipeline.mockResolvedValue({
        metadata: { resourceVersion: '1' },
        spec: {
          name: 'pipe1',
          git: { keys: { priv: 'priv', pub: 'pub' } },
          registry: { host: 'docker.io', username: 'user', password: 'x' },
        },
      });
      kubectl.deletePipeline.mockResolvedValue(undefined);
      const user = { username: 'test' } as IUser;
      await service.deletePipeline('pipe1', user);
      const notified = notificationsService.send.mock.calls[0][0];
      expect(notified.data.pipeline.spec.git.keys.priv).toBeUndefined();
      expect(notified.data.pipeline.spec.git.keys.pub).toBeUndefined();
      expect(notified.data.pipeline.spec.registry.password).toBe('');
      // la metadata (p.ej. resourceVersion) no se pierde al redactar
      expect(notified.data.pipeline.metadata.resourceVersion).toBe('1');
    });

    it('should propagate errors when deleting fails', async () => {
      kubectl.getPipeline.mockResolvedValue({ name: 'pipe1' });
      kubectl.deletePipeline.mockRejectedValue(new Error('boom'));
      const user = { username: 'test' } as IUser;
      await expect(service.deletePipeline('pipe1', user)).rejects.toThrow(
        'boom',
      );
    });
  });

  describe('updatePipeline', () => {
    it('should not update if KUBERO_READONLY is true', async () => {
      process.env.KUBERO_READONLY = 'true';
      const user = { username: 'test' } as IUser;
      const spy = jest
        .spyOn(service['logger'], 'log')
        .mockImplementation(() => {});
      await service.updatePipeline(mockPipeline, '1', user);
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
      delete process.env.KUBERO_READONLY;
    });

    it('should update pipeline and send notification', async () => {
      const user = { username: 'test' } as IUser;
      kubectl.getPipeline.mockResolvedValue({
        spec: { git: { keys: { priv: 'priv', pub: 'pub' } } },
      });
      kubectl.updatePipeline.mockResolvedValue(undefined);
      await service.updatePipeline(mockPipeline, '1', user);
      expect(kubectl.updatePipeline).toHaveBeenCalled();
      //expect(notificationsService.send).toHaveBeenCalled();
    });

    it('sends the notification with the secrets redacted, but writes the real keys to kubectl', async () => {
      const user = { username: 'test' } as IUser;
      kubectl.getPipeline.mockResolvedValue({
        spec: { git: { keys: { priv: 'real-priv', pub: 'real-pub' } } },
      });
      kubectl.updatePipeline.mockResolvedValue(undefined);
      await service.updatePipeline(
        { ...mockPipeline, git: { keys: {}, webhook: {} } },
        '1',
        user,
      );

      const sentToKubectl = kubectl.updatePipeline.mock.calls[0][0];
      expect(sentToKubectl.git.keys.priv).toBe('real-priv');
      expect(sentToKubectl.git.keys.pub).toBe('real-pub');

      const notified = notificationsService.send.mock.calls[0][0];
      expect(notified.data.pipeline.git.keys.priv).toBeUndefined();
      expect(notified.data.pipeline.git.keys.pub).toBeUndefined();
      expect(notified.data.pipeline.registry.password).toBe('');
    });

    it('propagates the error instead of sending a success notification', async () => {
      const user = { username: 'test' } as IUser;
      kubectl.getPipeline.mockResolvedValue({ spec: { name: 'pipe1' } });
      kubectl.updatePipeline.mockRejectedValue(new Error('boom'));
      await expect(
        service.updatePipeline(mockPipeline, '1', user),
      ).rejects.toThrow('boom');
      expect(notificationsService.send).not.toHaveBeenCalled();
    });

    it('should update a pipeline whose current version has no git', async () => {
      const user = { username: 'test' } as IUser;
      kubectl.getPipeline.mockResolvedValue({ spec: { name: 'pipe1' } });
      kubectl.updatePipeline.mockResolvedValue(undefined);
      await service.updatePipeline(
        { ...mockPipeline, git: { keys: {}, webhook: {} } },
        '1',
        user,
      );
      expect(kubectl.updatePipeline).toHaveBeenCalled();
    });

    it('should handle error in updatePipeline', async () => {
      const user = { username: 'test' } as IUser;
      kubectl.getPipeline.mockRejectedValue(new Error('fail'));
      const spy = jest
        .spyOn(service['logger'], 'error')
        .mockImplementation(() => {});
      await service.updatePipeline(mockPipeline, '1', user);
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  describe('createPipeline', () => {
    it('should not create if KUBERO_READONLY is true', async () => {
      process.env.KUBERO_READONLY = 'true';
      const user = { username: 'test' } as IUser;
      const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
      await service.createPipeline(mockPipeline, user);
      expect(spy).toHaveBeenCalledWith(
        'KUBERO_READONLY is set to true, not creting pipeline pipe1',
      );
      spy.mockRestore();
      delete process.env.KUBERO_READONLY;
    });

    it('should create pipeline and send notification', async () => {
      const user = { username: 'test' } as IUser;
      kubectl.createPipeline.mockResolvedValue(undefined);
      const result = await service.createPipeline(mockPipeline, user);
      expect(kubectl.createPipeline).toHaveBeenCalledWith(mockPipeline);
      expect(notificationsService.send).toHaveBeenCalled();
      expect(result?.status).toBe('ok');
    });

    it('sends the notification with the secrets redacted', async () => {
      const user = { username: 'test' } as IUser;
      kubectl.createPipeline.mockResolvedValue(undefined);
      await service.createPipeline(
        {
          ...mockPipeline,
          git: { keys: { priv: 'priv', pub: 'pub' }, webhook: {} },
        },
        user,
      );
      const notified = notificationsService.send.mock.calls[0][0];
      expect(notified.data.pipeline.git.keys.priv).toBeUndefined();
      expect(notified.data.pipeline.git.keys.pub).toBeUndefined();
      expect(notified.data.pipeline.registry.password).toBe('');
    });

    describe('countPipelines', () => {
      it('should return the number of pipelines', async () => {
        kubectl.getPipelinesList.mockResolvedValue({
          items: [{ spec: {} }, { spec: {} }, { spec: {} }],
        });
        const result = await service.countPipelines();
        expect(result).toBe(3);
      });

      it('should return 0 when no pipelines exist', async () => {
        kubectl.getPipelinesList.mockResolvedValue({ items: [] });
        const result = await service.countPipelines();
        expect(result).toBe(0);
      });
    });
  });
});
