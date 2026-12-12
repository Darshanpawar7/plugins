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
import type { IntOrPercent, Rollout } from './rollout';
import {
  cloneSetRollout,
  daemonSetRollout,
  sidecarSetRollout,
  statefulSetRollout,
} from './workloadRollout';

export interface Condition {
  type: string;
  status: string;
  reason?: string;
  message?: string;
  lastTransitionTime?: string;
}

interface PodTemplate {
  spec?: { containers?: { name: string; image?: string }[] };
}

// These interfaces only model the fields the read-only views use.

export interface CloneSetData extends KubeObjectInterface {
  spec: {
    replicas?: number;
    selector: LabelSelector;
    template: PodTemplate;
    updateStrategy?: {
      type?: string;
      partition?: IntOrPercent;
      maxUnavailable?: IntOrPercent;
      maxSurge?: IntOrPercent;
      paused?: boolean;
    };
  };
  status?: {
    observedGeneration?: number;
    replicas?: number;
    readyReplicas?: number;
    availableReplicas?: number;
    updatedReplicas?: number;
    updatedReadyReplicas?: number;
    updatedAvailableReplicas?: number;
    expectedUpdatedReplicas?: number;
    currentRevision?: string;
    updateRevision?: string;
    conditions?: Condition[];
  };
}

export interface AdvancedStatefulSetData extends KubeObjectInterface {
  spec: {
    replicas?: number;
    serviceName?: string;
    podManagementPolicy?: string;
    selector: LabelSelector;
    template: PodTemplate;
    updateStrategy?: {
      type?: string;
      rollingUpdate?: {
        partition?: number;
        maxUnavailable?: IntOrPercent;
        paused?: boolean;
        podUpdatePolicy?: string;
      };
    };
  };
  status?: {
    observedGeneration?: number;
    replicas?: number;
    readyReplicas?: number;
    availableReplicas?: number;
    updatedReplicas?: number;
    updatedReadyReplicas?: number;
    updatedAvailableReplicas?: number;
    currentRevision?: string;
    updateRevision?: string;
    conditions?: Condition[];
  };
}

export interface AdvancedDaemonSetData extends KubeObjectInterface {
  spec: {
    selector: LabelSelector;
    template: PodTemplate;
    updateStrategy?: {
      type?: string;
      rollingUpdate?: {
        rollingUpdateType?: string;
        partition?: IntOrPercent;
        maxUnavailable?: IntOrPercent;
        maxSurge?: IntOrPercent;
        paused?: boolean;
        selector?: LabelSelector;
      };
    };
  };
  status?: {
    observedGeneration?: number;
    desiredNumberScheduled?: number;
    currentNumberScheduled?: number;
    updatedNumberScheduled?: number;
    numberReady?: number;
    numberAvailable?: number;
    numberMisscheduled?: number;
    updateRevision?: string;
    conditions?: Condition[];
  };
}

export interface SidecarSetData extends KubeObjectInterface {
  spec: {
    selector?: LabelSelector;
    /** Only in v1alpha1, replaced by namespaceSelector in v1beta1. */
    namespace?: string;
    namespaceSelector?: LabelSelector;
    containers?: { name: string; image?: string }[];
    initContainers?: { name: string; image?: string }[];
    updateStrategy?: {
      type?: string;
      partition?: IntOrPercent;
      maxUnavailable?: IntOrPercent;
      paused?: boolean;
      selector?: LabelSelector;
    };
  };
  status?: {
    observedGeneration?: number;
    matchedPods?: number;
    updatedPods?: number;
    readyPods?: number;
    updatedReadyPods?: number;
    latestRevision?: string;
  };
}

export class CloneSet extends KubeObject<CloneSetData> {
  static kind = 'CloneSet';
  static apiName = 'clonesets';
  static apiVersion = 'apps.kruise.io/v1alpha1';
  static isNamespaced = true;

  static get detailsRoute() {
    return '/openkruise/clonesets/:namespace/:name';
  }

  get spec() {
    return this.jsonData.spec;
  }

  get status() {
    return this.jsonData.status ?? {};
  }

  get updateStrategy() {
    return this.spec.updateStrategy ?? {};
  }

  get desired() {
    return this.spec.replicas ?? 1;
  }

  get ready() {
    return this.status.readyReplicas ?? 0;
  }

  get updateRevision() {
    return this.status.updateRevision;
  }

  get rollout(): Rollout {
    return cloneSetRollout(this.jsonData);
  }
}

export class AdvancedStatefulSet extends KubeObject<AdvancedStatefulSetData> {
  static kind = 'StatefulSet';
  static apiName = 'statefulsets';
  static apiVersion = ['apps.kruise.io/v1beta1', 'apps.kruise.io/v1alpha1'];
  static isNamespaced = true;

  static get detailsRoute() {
    return '/openkruise/statefulsets/:namespace/:name';
  }

  get spec() {
    return this.jsonData.spec;
  }

  get status() {
    return this.jsonData.status ?? {};
  }

  get updateStrategy() {
    return this.spec.updateStrategy?.rollingUpdate ?? {};
  }

  get desired() {
    return this.spec.replicas ?? 1;
  }

  get ready() {
    return this.status.readyReplicas ?? 0;
  }

  get updateRevision() {
    return this.status.updateRevision;
  }

  get rollout(): Rollout {
    return statefulSetRollout(this.jsonData);
  }
}

export class AdvancedDaemonSet extends KubeObject<AdvancedDaemonSetData> {
  static kind = 'DaemonSet';
  static apiName = 'daemonsets';
  static apiVersion = ['apps.kruise.io/v1beta1', 'apps.kruise.io/v1alpha1'];
  static isNamespaced = true;

  static get detailsRoute() {
    return '/openkruise/daemonsets/:namespace/:name';
  }

  get spec() {
    return this.jsonData.spec;
  }

  get status() {
    return this.jsonData.status ?? {};
  }

  get updateStrategy() {
    return this.spec.updateStrategy?.rollingUpdate ?? {};
  }

  get desired() {
    return this.status.desiredNumberScheduled ?? 0;
  }

  get ready() {
    return this.status.numberReady ?? 0;
  }

  get updateRevision() {
    return this.status.updateRevision;
  }

  get rollout(): Rollout {
    return daemonSetRollout(this.jsonData);
  }
}

export class SidecarSet extends KubeObject<SidecarSetData> {
  static kind = 'SidecarSet';
  static apiName = 'sidecarsets';
  static apiVersion = ['apps.kruise.io/v1beta1', 'apps.kruise.io/v1alpha1'];
  static isNamespaced = false;

  static get detailsRoute() {
    return '/openkruise/sidecarsets/:name';
  }

  get spec() {
    return this.jsonData.spec;
  }

  get status() {
    return this.jsonData.status ?? {};
  }

  get updateStrategy() {
    return this.spec.updateStrategy ?? {};
  }

  get desired() {
    return this.status.matchedPods ?? 0;
  }

  get ready() {
    return this.status.readyPods ?? 0;
  }

  get rollout(): Rollout {
    return sidecarSetRollout(this.jsonData);
  }
}
