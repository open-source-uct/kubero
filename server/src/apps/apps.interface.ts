import { IAddon } from '../addons/addons.interface';
import { IPodSize, ISecurityContext } from '../config/config.interface';

export interface IApp {
  name: string;
  pipeline: string;
  phase: string;
  sleep: string;
  buildpack: string;
  deploymentstrategy: 'git' | 'docker';
  buildstrategy: 'plain' | 'dockerfile' | 'nixpacks' | 'buildpacks';
  gitrepo?: IGithubRepository;
  branch: string;
  autodeploy: boolean;
  podsize: IPodSize;
  autoscale: boolean;
  basicAuth: {
    enabled: boolean;
    realm: string;
    accounts: {
      user: string;
      pass: string;
      hash?: string;
    }[];
  };
  envVars: object[];
  image: {
    repository: string;
    tag: string;
    command: [string];
    pullPolicy: 'Always';
    containerPort: number;
    fetch: {
      repository: string;
      tag: string;
      securityContext?: ISecurityContext;
    };
    build: {
      repository: string;
      tag: string;
      securityContext?: ISecurityContext;
    };
    run: {
      repository: string;
      readOnlyAppStorage?: boolean;
      tag: string;
      readOnly?: boolean;
      securityContext: ISecurityContext;
    };
  };

  web: {
    replicaCount: number;
    autoscaling: {
      minReplicas: number;
      maxReplicas: number;
      targetCPUUtilizationPercentage?: number;
      targetMemoryUtilizationPercentage?: number;
    };
  };

  worker: {
    replicaCount: number;
    autoscaling: {
      minReplicas: number;
      maxReplicas: number;
      targetCPUUtilizationPercentage?: number;
      targetMemoryUtilizationPercentage?: number;
    };
  };

  extraVolumes: IExtraVolume[];
  cronjobs: ICronjob[];
  addons: IAddon[];
  ingress: {
    annotations: object;
    className: string;
    enabled: boolean;
    hosts: [
      {
        host: string;
        paths: [{ path: string; pathType: string }];
      },
    ];
    tls:
      | [
          {
            hosts: string[];
            secretName: string;
          },
        ]
      | [];
  };
  /*
  affinity: {},
  fullnameOverride: string,
  imagePullSecrets: [],
  ingress?: {
      annotations: {},
      className: string,
      enabled: boolean,
      hosts: [
          {host: string}
      ],
      paths: [
          {path: string, pathType: string}
      ],
      tls: [],
  },
  nameOverride: string,
  nodeSelector: {},
  podAnnotations: {},
  podSecurityContext: {},
  replicaCount: number,
*/
  resources: object;
  /*
  service: {
      port: number,
      type: string
  },
  */
  serviceAccount: {
    annotations: object;
    create: boolean;
    name: string;
  };
  //tolerations: [],
  healthcheck: {
    enabled: boolean;
    path: string;
    startupSeconds: number;
    timeoutSeconds: number;
    periodSeconds: number;
  };
}

export interface IExtraVolume {
  name: string;
  mountPath: string;
  emptyDir: boolean;
  size: string;
  storageClass: string;
  accessModes: string[];
}

export interface IGithubRepository {
  admin: boolean;
  description?: string;
  id?: number;
  name?: string;
  node_id?: string;
  owner?: string;
  private?: boolean;
  ssh_url?: string;
  clone_url?: string;
}

export interface ICronjob {
  name: string;
  schedule: string;
  command: [string];
  image: string;
  imagePullPolicy: string;
}

export interface Workload {
  name: string;
  namespace: string;
  phase: string;
  pipeline: string;
  status: string;
  restarts: number;
  age: Date | undefined;
  startTime: Date | undefined;
  containers: WorkloadContainer[];
  // por qué Kubernetes no pudo programar el pod (memoria o CPU insuficiente,
  // volumen sin enlazar...), tal cual lo informa la condición PodScheduled
  unschedulable?: string;
}

// pods de un addon de la app (PostgreSQL, Redis...), para su estado en el resumen
export interface AddonStatus {
  name: string;
  kind: string;
  pods: Workload[];
}

export interface WorkloadContainer {
  name: string;
  image: string;
  restartCount?: number;
  ready?: boolean;
  started?: boolean;
  // motivo por el que el contenedor no está corriendo (ej. CrashLoopBackOff)
  waitingReason?: string;
  // cómo terminó la vez anterior, si se reinició (ej. OOMKilled, Error)
  lastTerminationReason?: string;
  lastExitCode?: number;
  lastTerminatedAt?: Date;
  age: Date | undefined;
}
