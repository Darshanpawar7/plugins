/*
 * Copyright 2026 The Kubernetes Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  KubeObject,
  KubeObjectInterface,
  LabelSelector,
} from '@kinvolk/headlamp-plugin/lib/k8s/cluster';
import type { Condition } from '../resources';
import type { IntOrPercent } from '../rollout';
import {
  type Claim,
  claimState,
  hideSecrets,
  type Pool,
  poolState,
  type SandboxState,
  sandboxState,
  type Update,
  updateState,
  waitingFor,
} from './state';

/** A template is written into the resource itself or kept in a SandboxTemplate. */
interface TemplateSource {
  template?: { spec?: { containers?: { name: string; image?: string }[] } };
  templateRef?: { name: string };
}

// These interfaces only model the fields the read-only views use.

export interface SandboxSetData extends KubeObjectInterface {
  spec: TemplateSource & {
    replicas: number;
    scaleStrategy?: { maxUnavailable?: IntOrPercent };
    updateStrategy?: { maxUnavailable?: IntOrPercent };
  };
  status?: {
    observedGeneration?: number;
    replicas?: number;
    availableReplicas?: number;
    updatedReplicas?: number;
    updatedAvailableReplicas?: number;
    updateRevision?: string;
    conditions?: Condition[];
  };
}

export interface SandboxData extends KubeObjectInterface {
  spec: TemplateSource & {
    paused?: boolean;
    pauseTime?: string;
    shutdownTime?: string;
  };
  status?: {
    phase?: string;
    message?: string;
    nodeName?: string;
    sandboxIp?: string;
    recycledCount?: number;
    conditions?: Condition[];
  };
}

export interface SandboxClaimData extends KubeObjectInterface {
  spec: {
    /** The name of the SandboxSet to claim from. */
    templateName: string;
    replicas?: number;
    claimTimeout?: string;
    ttlAfterCompleted?: string;
    createOnNoStock?: boolean;
  };
  status?: {
    phase?: string;
    message?: string;
    claimedReplicas?: number;
    claimStartTime?: string;
    completionTime?: string;
    conditions?: Condition[];
  };
}

export interface SandboxUpdateOpsData extends KubeObjectInterface {
  spec: {
    selector: LabelSelector;
    paused?: boolean;
    updateStrategy?: { type?: string; maxUnavailable?: IntOrPercent };
    stateFilter?: { states?: string[] };
  };
  status?: {
    phase?: string;
    replicas?: number;
    updatedReplicas?: number;
    updatingReplicas?: number;
    failedReplicas?: number;
    conditions?: Condition[];
  };
}

const apiVersion = 'agents.kruise.io/v1alpha1';

/** Headlamp prints every annotation on a detail page, so the secrets are taken out here. */
class AgentsResource<T extends KubeObjectInterface> extends KubeObject<T> {
  get metadata() {
    return hideSecrets(this.jsonData.metadata);
  }
}

export class SandboxSet extends AgentsResource<SandboxSetData> {
  static kind = 'SandboxSet';
  static apiName = 'sandboxsets';
  static apiVersion = apiVersion;
  static isNamespaced = true;

  static get detailsRoute() {
    return '/openkruise/sandboxsets/:namespace/:name';
  }

  get spec() {
    return this.jsonData.spec;
  }

  get status() {
    return this.jsonData.status ?? {};
  }

  get pool(): Pool {
    return poolState(this.jsonData);
  }
}

export class Sandbox extends AgentsResource<SandboxData> {
  static kind = 'Sandbox';
  static apiName = 'sandboxes';
  static apiVersion = apiVersion;
  static isNamespaced = true;

  static get detailsRoute() {
    return '/openkruise/sandboxes/:namespace/:name';
  }

  get spec() {
    return this.jsonData.spec;
  }

  get status() {
    return this.jsonData.status ?? {};
  }

  get state(): SandboxState {
    return sandboxState(this.jsonData);
  }

  get waitingFor(): string {
    return waitingFor(this.jsonData) ?? '-';
  }
}

export class SandboxClaim extends AgentsResource<SandboxClaimData> {
  static kind = 'SandboxClaim';
  static apiName = 'sandboxclaims';
  static apiVersion = apiVersion;
  static isNamespaced = true;

  static get detailsRoute() {
    return '/openkruise/sandboxclaims/:namespace/:name';
  }

  get spec() {
    return this.jsonData.spec;
  }

  get status() {
    return this.jsonData.status ?? {};
  }

  get claim(): Claim {
    return claimState(this.jsonData);
  }
}

export class SandboxUpdateOps extends AgentsResource<SandboxUpdateOpsData> {
  static kind = 'SandboxUpdateOps';
  static apiName = 'sandboxupdateops';
  static apiVersion = apiVersion;
  static isNamespaced = true;

  static get detailsRoute() {
    return '/openkruise/sandboxupdateops/:namespace/:name';
  }

  get spec() {
    return this.jsonData.spec;
  }

  get status() {
    return this.jsonData.status ?? {};
  }

  get progress(): Update {
    return updateState(this.jsonData);
  }
}
