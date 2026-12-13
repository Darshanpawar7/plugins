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
  claimState,
  hideSecrets,
  isInPool,
  poolState,
  sandboxState,
  updateBudget,
  updateState,
  waitingFor,
} from './state';

const apiVersion = 'agents.kruise.io/v1alpha1';

function meta(extra: object = {}) {
  return { name: 'coder', namespace: 'ai', uid: 'coder', creationTimestamp: '', ...extra };
}

describe('sandboxState', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  const pool = [{ apiVersion, kind: 'SandboxSet', name: 'coder', uid: 'pool', controller: true }];
  const ready = [{ type: 'Ready', status: 'True' }];
  const notReady = [{ type: 'Ready', status: 'False', reason: 'Unschedulable' }];

  function state(metadata: object, spec: object, status?: object) {
    return sandboxState(
      { apiVersion, kind: 'Sandbox', metadata: meta(metadata), spec, status },
      now
    );
  }

  it.each([
    ['in the pool and ready', { phase: 'Running', conditions: ready }, 'Available'],
    ['in the pool and not ready', { phase: 'Running', conditions: notReady }, 'Creating'],
    ['in the pool and pending', { phase: 'Pending', conditions: notReady }, 'Creating'],
    ['in the pool while the pool updates it', { phase: 'Upgrading' }, 'Creating'],
  ])('%s', (_, status, expected) => {
    expect(state({ ownerReferences: pool }, {}, status)).toBe(expected);
  });

  it.each([
    ['claimed and ready', {}, { phase: 'Running', conditions: ready }, 'Running'],
    ['claimed and not ready', {}, { phase: 'Running', conditions: notReady }, 'NotReady'],
    ['about to pause', { paused: true }, { phase: 'Running', conditions: ready }, 'Paused'],
    ['paused', { paused: true }, { phase: 'Paused' }, 'Paused'],
    ['resuming', {}, { phase: 'Resuming' }, 'Resuming'],
    ['upgrading', {}, { phase: 'Upgrading' }, 'Upgrading'],
    ['going back to its pool', {}, { phase: 'Recycling' }, 'Recycling'],
    ['new, without a status', {}, undefined, 'Creating'],
    ['failed', {}, { phase: 'Failed' }, 'Ended'],
    ['finished', {}, { phase: 'Succeeded' }, 'Ended'],
  ])('%s', (_, spec, status, expected) => {
    expect(state({}, spec, status)).toBe(expected);
  });

  it('is expired only after its shutdown time', () => {
    const status = { phase: 'Running', conditions: ready };
    expect(state({}, { shutdownTime: '2026-12-12T11:59:59Z' }, status)).toBe('Expired');
    expect(state({}, { shutdownTime: '2026-12-12T12:00:01Z' }, status)).toBe('Running');
  });

  it('has ended when it is being deleted', () => {
    const metadata = { ownerReferences: pool, deletionTimestamp: '2026-12-12T11:00:00Z' };
    expect(state(metadata, {}, { phase: 'Running', conditions: ready })).toBe('Ended');
  });

  it('is in a pool only when a SandboxSet controls it', () => {
    const sandbox = (ownerReferences?: object[]) =>
      isInPool({ apiVersion, kind: 'Sandbox', metadata: meta({ ownerReferences }), spec: {} });

    expect(sandbox(pool)).toBe(true);
    expect(sandbox()).toBe(false);
    expect(sandbox([{ ...pool[0], controller: false }])).toBe(false);
    expect(sandbox([{ ...pool[0], kind: 'SandboxClaim' }])).toBe(false);
  });
});

describe('waitingFor', () => {
  const notReady = { type: 'Ready', status: 'False', reason: 'PodReady' };

  function reason(status?: object) {
    return waitingFor({ apiVersion, kind: 'Sandbox', metadata: meta(), spec: {}, status });
  }

  it.each([
    ['a pod that is not ready', { phase: 'Running', conditions: [notReady] }, 'PodReady'],
    [
      'an update, with the message of the controller',
      {
        phase: 'Upgrading',
        conditions: [
          { ...notReady, reason: 'Upgrading' },
          {
            type: 'Upgrading',
            status: 'False',
            reason: 'UpgradePodFailed',
            message: 'ErrImagePull',
          },
        ],
      },
      'UpgradePodFailed: ErrImagePull',
    ],
    [
      'a pause that is not done yet',
      {
        phase: 'Paused',
        conditions: [
          notReady,
          { type: 'SandboxPaused', status: 'False', reason: 'CheckpointCreating' },
        ],
      },
      'CheckpointCreating',
    ],
    [
      'a new pod after a pause',
      {
        phase: 'Resuming',
        conditions: [notReady, { type: 'SandboxResumed', status: 'False', reason: 'CreatePod' }],
      },
      'CreatePod',
    ],
    [
      'the clean-up before it goes back to its pool',
      {
        phase: 'Recycling',
        conditions: [notReady, { type: 'Recycling', status: 'False', reason: 'RecyclingStarted' }],
      },
      'RecyclingStarted',
    ],
  ])('tells about %s', (_, status, expected) => {
    expect(reason(status)).toBe(expected);
  });

  it('is silent when there is nothing to wait for', () => {
    const paused = { type: 'SandboxPaused', status: 'True', reason: 'StopPauseSucceed' };

    expect(reason()).toBeUndefined();
    expect(
      reason({ phase: 'Running', conditions: [{ ...notReady, status: 'True' }] })
    ).toBeUndefined();
    expect(reason({ phase: 'Paused', conditions: [notReady, paused] })).toBeUndefined();
  });

  it('only repeats the message of a sandbox that has ended', () => {
    const status = { phase: 'Failed', message: 'Pod status phase is Failed' };
    expect(reason({ ...status, conditions: [notReady] })).toBe('Pod status phase is Failed');
  });
});

describe('hideSecrets', () => {
  const token = 'b1f0c1d2';

  it('keeps the names of annotations with access tokens, but not the tokens', () => {
    const metadata = {
      ...meta(),
      annotations: {
        'agents.kruise.io/owner': 'alice',
        'agents.kruise.io/runtime-access-token': token,
        'agents.kruise.io/init-runtime-request': JSON.stringify({ accessToken: token }),
        'e2b.agents.kruise.io/envd-access-token': token,
      },
    };
    const shown = hideSecrets(metadata);

    expect(shown.annotations).toEqual({
      'agents.kruise.io/owner': 'alice',
      'agents.kruise.io/runtime-access-token': '***',
      'agents.kruise.io/init-runtime-request': '***',
      'e2b.agents.kruise.io/envd-access-token': '***',
    });
    expect(shown.name).toBe('coder');
  });

  it('hides headers for outgoing requests and the copy that kubectl apply keeps', () => {
    const annotations = {
      'agents.kruise.io/e2b-network': JSON.stringify({
        network: {
          rules: { 'api.example.com': [{ transform: { headers: { Authorization: token } } }] },
        },
      }),
      'kubectl.kubernetes.io/last-applied-configuration': JSON.stringify({
        metadata: { annotations: { 'agents.kruise.io/runtime-access-token': token } },
        spec: { envVars: { API_KEY: token } },
      }),
    };
    const shown = hideSecrets({ ...meta(), annotations });

    expect(Object.keys(shown.annotations ?? {})).toEqual(Object.keys(annotations));
    expect(JSON.stringify(shown)).not.toContain(token);
  });

  it('leaves the resource itself alone', () => {
    const metadata = {
      ...meta(),
      annotations: { 'agents.kruise.io/runtime-access-token': token },
    };
    hideSecrets(metadata);
    expect(metadata.annotations).toEqual({ 'agents.kruise.io/runtime-access-token': token });
    expect(hideSecrets(meta())).toEqual(meta());
  });
});

describe('poolState', () => {
  function pool(replicas: number, status?: object, generation = 1) {
    return poolState({
      apiVersion,
      kind: 'SandboxSet',
      metadata: meta({ generation }),
      spec: { replicas },
      status,
    });
  }
  const limited = [{ type: 'ScalingLimited', status: 'True', reason: 'StartupBudgetExhausted' }];

  it.each([
    ['new', 3, undefined, 'Pending'],
    ['scaled to zero', 0, { observedGeneration: 1 }, 'Empty'],
    [
      'filling up',
      3,
      { observedGeneration: 1, replicas: 3, availableReplicas: 1, updatedReplicas: 3 },
      'Filling',
    ],
    [
      'blocked by sandboxes that do not start',
      3,
      { observedGeneration: 1, replicas: 3, availableReplicas: 1, conditions: limited },
      'Blocked',
    ],
    [
      'full, with old sandboxes left',
      3,
      { observedGeneration: 1, replicas: 3, availableReplicas: 3, updatedReplicas: 1 },
      'Updating',
    ],
    [
      'full and up to date',
      3,
      { observedGeneration: 1, replicas: 3, availableReplicas: 3, updatedReplicas: 3 },
      'Ready',
    ],
  ])('is %s', (_, replicas, status, phase) => {
    expect(pool(replicas, status).phase).toBe(phase);
  });

  it('waits for the controller after a change', () => {
    const status = { observedGeneration: 1, replicas: 3, availableReplicas: 3, updatedReplicas: 3 };
    expect(pool(5, status, 2).phase).toBe('Pending');
  });
});

describe('claimState', () => {
  function claim(replicas: number | undefined, status?: object) {
    return claimState({
      apiVersion,
      kind: 'SandboxClaim',
      metadata: meta(),
      spec: { templateName: 'coder', replicas },
      status,
    });
  }

  it('asks for one sandbox by default', () => {
    expect(claim(undefined, { phase: 'Completed', claimedReplicas: 1 })).toEqual({
      phase: 'Completed',
      desired: 1,
      claimed: 1,
    });
  });

  it.each([
    ['not processed', undefined, 'Pending'],
    ['claiming', { phase: 'Claiming', claimedReplicas: 1 }, 'Claiming'],
    ['completed', { phase: 'Completed', claimedReplicas: 3 }, 'Completed'],
    [
      'timed out',
      {
        phase: 'Completed',
        claimedReplicas: 1,
        conditions: [{ type: 'TimedOut', status: 'True', reason: 'ClaimTimeoutReached' }],
      },
      'TimedOut',
    ],
    [
      'ended without a pool',
      {
        phase: 'Completed',
        claimedReplicas: 0,
        conditions: [{ type: 'Completed', status: 'True', reason: 'SandboxSetNotFound' }],
      },
      'Incomplete',
    ],
  ])('is %s', (_, status, phase) => {
    expect(claim(3, status).phase).toBe(phase);
  });
});

describe('updateState', () => {
  function update(spec: object, status?: object) {
    return updateState({
      apiVersion,
      kind: 'SandboxUpdateOps',
      metadata: meta(),
      spec: { selector: {}, ...spec },
      status,
    });
  }

  it.each([
    ['not started', {}, undefined, 'Pending'],
    ['running', {}, { phase: 'Updating', replicas: 5, updatingReplicas: 1 }, 'Updating'],
    ['paused', { paused: true }, { phase: 'Updating', replicas: 5 }, 'Paused'],
    ['done', {}, { phase: 'Completed', replicas: 5, updatedReplicas: 5 }, 'Completed'],
    ['done without a match', {}, { phase: 'Completed', replicas: 0 }, 'NothingToDo'],
    [
      'done with failures',
      {},
      { phase: 'Failed', replicas: 5, updatedReplicas: 4, failedReplicas: 1 },
      'Failed',
    ],
  ])('is %s', (_, spec, status, phase) => {
    expect(update(spec, status).phase).toBe(phase);
  });

  it('is blocked once failed sandboxes use up the budget', () => {
    const failing = { phase: 'Updating', replicas: 5, updatedReplicas: 2, failedReplicas: 1 };

    expect(update({}, failing).phase).toBe('Blocked');
    expect(update({ updateStrategy: { maxUnavailable: 2 } }, failing).phase).toBe('Updating');
    expect(update({}, { ...failing, updatingReplicas: 1 }).phase).toBe('Updating');
  });

  it.each([
    [undefined, 10, 1],
    [3, 10, 3],
    [0, 10, 1],
    ['25%', 10, 3],
    ['0%', 10, 1],
  ])('allows %s of %i sandboxes at a time as %i', (maxUnavailable, total, budget) => {
    expect(updateBudget(maxUnavailable, total)).toBe(budget);
  });
});
