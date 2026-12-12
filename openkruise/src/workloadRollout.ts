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

import type {
  AdvancedDaemonSetData,
  AdvancedStatefulSetData,
  CloneSetData,
  SidecarSetData,
} from './resources';
import {
  availableOfLatest,
  getRollout,
  partitionRoundedDown,
  partitionRoundedUp,
  type Rollout,
} from './rollout';

// Plain functions, so they can be tested without Headlamp.

export function cloneSetRollout({ metadata, spec, status = {} }: CloneSetData): Rollout {
  const desired = spec.replicas ?? 1;
  const updated = status.updatedReplicas ?? 0;
  const partition = partitionRoundedUp(spec.updateStrategy?.partition, desired);

  return getRollout({
    generation: metadata.generation,
    observedGeneration: status.observedGeneration,
    desired,
    current: status.replicas ?? 0,
    expectedUpdated: status.expectedUpdatedReplicas ?? desired - partition,
    updated,
    updatedAvailable:
      status.updatedAvailableReplicas ??
      availableOfLatest(status.availableReplicas, status.replicas, updated),
    paused: spec.updateStrategy?.paused,
    timedOut: status.conditions?.some(
      ({ type, reason }) => type === 'Progressing' && reason === 'ProgressDeadlineExceeded'
    ),
  });
}

export function statefulSetRollout({
  metadata,
  spec,
  status = {},
}: AdvancedStatefulSetData): Rollout {
  const desired = spec.replicas ?? 1;
  const updated = status.updatedReplicas ?? 0;
  const rollingUpdate = spec.updateStrategy?.rollingUpdate;

  return getRollout({
    generation: metadata.generation,
    observedGeneration: status.observedGeneration,
    desired,
    current: status.replicas ?? 0,
    expectedUpdated: Math.max(desired - (rollingUpdate?.partition ?? 0), 0),
    updated,
    updatedAvailable:
      status.updatedAvailableReplicas ??
      availableOfLatest(status.availableReplicas, status.replicas, updated),
    paused: rollingUpdate?.paused,
    manual: spec.updateStrategy?.type === 'OnDelete',
  });
}

export function daemonSetRollout({ metadata, spec, status = {} }: AdvancedDaemonSetData): Rollout {
  const desired = status.desiredNumberScheduled ?? 0;
  const updated = status.updatedNumberScheduled ?? 0;
  const rollingUpdate = spec.updateStrategy?.rollingUpdate;

  return getRollout({
    generation: metadata.generation,
    observedGeneration: status.observedGeneration,
    desired,
    current: status.currentNumberScheduled ?? 0,
    expectedUpdated: desired - partitionRoundedDown(rollingUpdate?.partition, desired),
    updated,
    updatedAvailable: availableOfLatest(status.numberAvailable, desired, updated),
    paused: rollingUpdate?.paused,
    manual: spec.updateStrategy?.type === 'OnDelete',
    selective: !!rollingUpdate?.selector,
  });
}

export function sidecarSetRollout({ metadata, spec, status = {} }: SidecarSetData): Rollout {
  const desired = status.matchedPods ?? 0;
  const updated = status.updatedPods ?? 0;

  return getRollout({
    generation: metadata.generation,
    observedGeneration: status.observedGeneration,
    desired,
    current: desired,
    expectedUpdated: desired - partitionRoundedUp(spec.updateStrategy?.partition, desired),
    updated,
    updatedAvailable:
      status.updatedReadyPods ?? availableOfLatest(status.readyPods, desired, updated),
    paused: spec.updateStrategy?.paused,
    manual: spec.updateStrategy?.type === 'NotUpdate',
    selective: !!spec.updateStrategy?.selector,
  });
}
