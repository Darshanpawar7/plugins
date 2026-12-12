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

import { describe, expect, it } from 'vitest';
import {
  cloneSetRollout,
  daemonSetRollout,
  sidecarSetRollout,
  statefulSetRollout,
} from './workloadRollout';

// The specs and statuses below were written by OpenKruise 1.9.3 on Kubernetes 1.34.

function cloneSet(generation: number, spec: object, status?: object) {
  return cloneSetRollout({
    apiVersion: 'apps.kruise.io/v1alpha1',
    kind: 'CloneSet',
    metadata: { name: 'web', namespace: 'shop', uid: 'web', creationTimestamp: '', generation },
    spec: { selector: {}, template: {}, ...spec },
    status,
  });
}

describe('CloneSet', () => {
  it('finished its update', () => {
    const rollout = cloneSet(
      2,
      { replicas: 3, updateStrategy: { type: 'InPlaceIfPossible', partition: 0 } },
      {
        observedGeneration: 2,
        replicas: 3,
        readyReplicas: 3,
        availableReplicas: 3,
        updatedReplicas: 3,
        updatedReadyReplicas: 3,
        updatedAvailableReplicas: 3,
        expectedUpdatedReplicas: 3,
      }
    );
    expect(rollout.phase).toBe('Available');
  });

  it('stops at its partition', () => {
    const rollout = cloneSet(
      3,
      { replicas: 5, updateStrategy: { type: 'InPlaceIfPossible', partition: 3 } },
      {
        observedGeneration: 3,
        replicas: 5,
        readyReplicas: 5,
        availableReplicas: 5,
        updatedReplicas: 2,
        updatedReadyReplicas: 2,
        updatedAvailableReplicas: 2,
        expectedUpdatedReplicas: 2,
      }
    );
    expect(rollout).toEqual({
      phase: 'PartitionReached',
      desired: 5,
      expectedUpdated: 2,
      updated: 2,
      updatedAvailable: 2,
    });
  });

  it('is paused before the first pod', () => {
    const rollout = cloneSet(
      3,
      { replicas: 3, updateStrategy: { type: 'InPlaceIfPossible', partition: 0, paused: true } },
      {
        observedGeneration: 3,
        replicas: 3,
        readyReplicas: 3,
        availableReplicas: 3,
        updatedReplicas: 0,
        updatedReadyReplicas: 0,
        expectedUpdatedReplicas: 3,
      }
    );
    expect(rollout.phase).toBe('Paused');
  });

  it('missed its deadline with an image that does not exist', () => {
    const rollout = cloneSet(
      2,
      { replicas: 2, updateStrategy: { type: 'ReCreate', partition: 0 } },
      {
        observedGeneration: 2,
        replicas: 2,
        readyReplicas: 1,
        availableReplicas: 1,
        updatedReplicas: 1,
        updatedReadyReplicas: 0,
        expectedUpdatedReplicas: 2,
        conditions: [{ type: 'Progressing', status: 'False', reason: 'ProgressDeadlineExceeded' }],
      }
    );
    expect(rollout.phase).toBe('TimedOut');
    expect(rollout.updatedAvailable).toBe(0);
  });

  it('does not take ready pods for available ones during minReadySeconds', () => {
    // OpenKruise leaves updatedAvailableReplicas out when it is zero.
    const rollout = cloneSet(
      2,
      { replicas: 3, minReadySeconds: 3600, updateStrategy: { type: 'InPlaceIfPossible' } },
      {
        observedGeneration: 2,
        replicas: 3,
        readyReplicas: 3,
        availableReplicas: 0,
        updatedReplicas: 3,
        updatedReadyReplicas: 3,
        expectedUpdatedReplicas: 3,
      }
    );
    expect(rollout.phase).toBe('Updating');
    expect(rollout.updatedAvailable).toBe(0);
  });

  it('works out the partition when the status leaves zero out', () => {
    const rollout = cloneSet(
      2,
      { replicas: 4, updateStrategy: { partition: '100%' } },
      { observedGeneration: 2, replicas: 4, readyReplicas: 4, availableReplicas: 4 }
    );
    expect(rollout.expectedUpdated).toBe(0);
    expect(rollout.phase).toBe('PartitionReached');
  });

  it('waits for the controller when there is no status', () => {
    expect(cloneSet(1, {}).phase).toBe('Pending');
    expect(cloneSet(1, {}).desired).toBe(1);
  });
});

describe('Advanced StatefulSet', () => {
  it('stops at its partition', () => {
    const rollout = statefulSetRollout({
      apiVersion: 'apps.kruise.io/v1beta1',
      kind: 'StatefulSet',
      metadata: { name: 'db', namespace: 'shop', uid: 'db', creationTimestamp: '', generation: 3 },
      spec: {
        replicas: 3,
        selector: {},
        template: {},
        updateStrategy: {
          type: 'RollingUpdate',
          rollingUpdate: { partition: 2, podUpdatePolicy: 'InPlaceIfPossible' },
        },
      },
      status: {
        observedGeneration: 3,
        replicas: 3,
        readyReplicas: 3,
        availableReplicas: 3,
        updatedReplicas: 1,
        updatedReadyReplicas: 1,
        updatedAvailableReplicas: 1,
      },
    });
    expect(rollout.phase).toBe('PartitionReached');
    expect(rollout.expectedUpdated).toBe(1);
  });
});

describe('Advanced DaemonSet', () => {
  const daemonSet = (rollingUpdate: object, status: object, type = 'RollingUpdate') =>
    daemonSetRollout({
      apiVersion: 'apps.kruise.io/v1beta1',
      kind: 'DaemonSet',
      metadata: {
        name: 'agent',
        namespace: 'shop',
        uid: 'a',
        creationTimestamp: '',
        generation: 2,
      },
      spec: { selector: {}, template: {}, updateStrategy: { type, rollingUpdate } },
      status: {
        observedGeneration: 2,
        desiredNumberScheduled: 10,
        currentNumberScheduled: 10,
        numberReady: 10,
        numberAvailable: 10,
        updatedNumberScheduled: 10,
        ...status,
      },
    });

  it('finished its update', () => {
    expect(daemonSet({}, {}).phase).toBe('Available');
  });

  it('rounds a percentage partition down', () => {
    const rollout = daemonSet({ partition: '25%' }, { updatedNumberScheduled: 8 });
    expect(rollout.expectedUpdated).toBe(8);
    expect(rollout.phase).toBe('PartitionReached');
  });

  it('counts an updated pod that is down', () => {
    const rollout = daemonSet({ partition: 6 }, { updatedNumberScheduled: 4, numberAvailable: 9 });
    expect(rollout.updatedAvailable).toBe(3);
    expect(rollout.phase).toBe('Updating');
  });

  it('only updates the nodes its selector picks', () => {
    const selector = { matchLabels: { pool: 'canary' } };
    expect(daemonSet({ selector }, { updatedNumberScheduled: 2 }).phase).toBe('Selective');
  });

  it('waits for someone to delete the pods', () => {
    expect(daemonSet({}, { updatedNumberScheduled: 2 }, 'OnDelete').phase).toBe('Manual');
  });
});

describe('SidecarSet', () => {
  const sidecarSet = (updateStrategy: object, status: object) =>
    sidecarSetRollout({
      apiVersion: 'apps.kruise.io/v1beta1',
      kind: 'SidecarSet',
      metadata: { name: 'logs', uid: 'logs', creationTimestamp: '', generation: 1 },
      spec: { updateStrategy },
      status: {
        observedGeneration: 1,
        matchedPods: 3,
        updatedPods: 3,
        readyPods: 3,
        updatedReadyPods: 3,
        ...status,
      },
    });

  it('finished its update', () => {
    expect(sidecarSet({ type: 'RollingUpdate', partition: 0 }, {}).phase).toBe('Available');
  });

  it('leaves running pods alone', () => {
    const status = { updatedPods: 1, updatedReadyPods: 1 };
    expect(sidecarSet({ type: 'NotUpdate' }, status).phase).toBe('Manual');
  });
});
