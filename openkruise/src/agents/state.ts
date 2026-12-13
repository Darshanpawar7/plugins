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

import type { IntOrPercent } from '../rollout';
import type {
  SandboxClaimData,
  SandboxData,
  SandboxSetData,
  SandboxUpdateOpsData,
} from './resources';

// Plain functions, so they can be tested without Headlamp.

type Conditions = { type: string; status: string; reason?: string; message?: string }[];

function isTrue(conditions: Conditions | undefined, conditionType: string): boolean {
  return !!conditions?.some(({ type, status }) => type === conditionType && status === 'True');
}

/**
 * Annotations that hold an access token, or something that may contain one: requests, headers for
 * outgoing requests, and the copy of the whole resource that kubectl apply keeps.
 */
const secretAnnotations = new Set([
  'agents.kruise.io/runtime-access-token',
  'agents.kruise.io/init-runtime-request',
  'agents.kruise.io/security-rules',
  'agents.kruise.io/security-profile',
  'agents.kruise.io/e2b-network',
  'e2b.agents.kruise.io/envd-access-token',
  'kubectl.kubernetes.io/last-applied-configuration',
]);

/** Headlamp prints every annotation on the detail page. This keeps the names, but not the secrets. */
export function hideSecrets(metadata: SandboxData['metadata']): SandboxData['metadata'] {
  if (!metadata.annotations) return metadata;
  const annotations = Object.entries(metadata.annotations).map(([name, value]) => [
    name,
    secretAnnotations.has(name) ? '***' : value,
  ]);
  return { ...metadata, annotations: Object.fromEntries(annotations) };
}

/**
 * - `Creating`, `Available`: an unclaimed sandbox of a pool, not ready or ready to be claimed.
 * - `NotReady`, `Running`: a claimed sandbox, or one that never belonged to a pool.
 * - `Expired`: past its shutdown time, but still there.
 * - `Ended`: deleted, finished, failed or terminating.
 */
export type SandboxState =
  | 'Creating'
  | 'Available'
  | 'NotReady'
  | 'Running'
  | 'Paused'
  | 'Resuming'
  | 'Upgrading'
  | 'Recycling'
  | 'Expired'
  | 'Ended';

/** A sandbox belongs to its pool until it is claimed: the claim takes the owner reference away. */
export function isInPool({ metadata }: SandboxData): boolean {
  return !!metadata.ownerReferences?.some(
    ({ apiVersion, kind, controller }) =>
      controller && kind === 'SandboxSet' && apiVersion === 'agents.kruise.io/v1alpha1'
  );
}

/**
 * Follows GetSandboxState of OpenKruise Agents, which sums up resuming, upgrading and recycling as
 * paused. They are kept apart here, because they tell what a sandbox is waiting for.
 */
export function sandboxState(sandbox: SandboxData, now = Date.now()): SandboxState {
  const { metadata, spec, status = {} } = sandbox;
  const { phase } = status;

  if (metadata.deletionTimestamp) return 'Ended';
  if (spec.shutdownTime && now > Date.parse(spec.shutdownTime)) return 'Expired';
  if (phase === 'Succeeded' || phase === 'Failed' || phase === 'Terminating') return 'Ended';
  if (!phase || phase === 'Pending') return 'Creating';

  const isReady = isTrue(status.conditions, 'Ready');
  if (isInPool(sandbox)) return isReady ? 'Available' : 'Creating';
  if (phase === 'Resuming' || phase === 'Upgrading' || phase === 'Recycling') return phase;
  if (phase === 'Paused' || spec.paused) return 'Paused';
  return isReady ? 'Running' : 'NotReady';
}

/** The conditions that tell what a sandbox in this state is waiting for, the most telling one first. */
function openConditions(state: SandboxState): string[] {
  switch (state) {
    case 'Paused':
      return ['SandboxPaused'];
    case 'Resuming':
      return ['SandboxResumed'];
    case 'Recycling':
      return ['Recycling'];
    case 'Ended':
      return [];
    default:
      return ['Upgrading', 'Ready'];
  }
}

/** What a sandbox is waiting for, in the words of its controller. */
export function waitingFor(sandbox: SandboxData): string | undefined {
  const { conditions, message } = sandbox.status ?? {};
  const unmet = openConditions(sandboxState(sandbox))
    .map(type => conditions?.find(c => c.type === type && c.status !== 'True'))
    .find(Boolean);
  return [unmet?.reason, unmet?.message || message].filter(Boolean).join(': ') || undefined;
}

/**
 * - `Pending`: the controller has not seen the latest spec yet.
 * - `Blocked`: so many sandboxes fail to start that the controller creates no new ones.
 * - `Filling`: fewer sandboxes than wanted are ready to be claimed.
 * - `Updating`: the pool is full, but not every sandbox runs the latest template.
 * - `Ready`: the pool is full and up to date.
 * - `Empty`: the pool is scaled to zero.
 */
export type PoolPhase = 'Pending' | 'Blocked' | 'Filling' | 'Updating' | 'Ready' | 'Empty';

export interface Pool {
  phase: PoolPhase;
  /** Unclaimed sandboxes the pool should hold. Claimed ones don't count. */
  desired: number;
  available: number;
  /** Unclaimed sandboxes that exist, ready or not. */
  current: number;
  updated: number;
}

export function poolState({ metadata, spec, status = {} }: SandboxSetData): Pool {
  const pool = {
    desired: spec.replicas,
    available: status.availableReplicas ?? 0,
    current: status.replicas ?? 0,
    updated: status.updatedReplicas ?? 0,
  };
  const result = (phase: PoolPhase): Pool => ({ phase, ...pool });

  if ((status.observedGeneration ?? 0) < (metadata.generation ?? 0)) return result('Pending');
  if (pool.desired === 0) return result('Empty');
  if (pool.available < pool.desired) {
    return result(isTrue(status.conditions, 'ScalingLimited') ? 'Blocked' : 'Filling');
  }
  return result(pool.updated < pool.current ? 'Updating' : 'Ready');
}

/**
 * - `Pending`: the controller has not looked at the claim yet.
 * - `Claiming`: the controller is still looking for sandboxes.
 * - `Completed`: every sandbox the claim asked for is claimed.
 * - `TimedOut`: the claim ended at its timeout with fewer.
 * - `Incomplete`: the claim ended with fewer for another reason, like a missing pool.
 */
export type ClaimPhase = 'Pending' | 'Claiming' | 'Completed' | 'TimedOut' | 'Incomplete';

export interface Claim {
  phase: ClaimPhase;
  desired: number;
  claimed: number;
}

export function claimState({ spec, status }: SandboxClaimData): Claim {
  const desired = spec.replicas ?? 1;
  const claimed = status?.claimedReplicas ?? 0;
  const result = (phase: ClaimPhase): Claim => ({ phase, desired, claimed });

  if (!status?.phase) return result('Pending');
  if (status.phase !== 'Completed') return result('Claiming');
  if (claimed >= desired) return result('Completed');
  return result(isTrue(status.conditions, 'TimedOut') ? 'TimedOut' : 'Incomplete');
}

/**
 * - `Pending`: not started. The controller runs one update per namespace at a time.
 * - `Blocked`: failed sandboxes use up the whole budget, so no other sandbox gets its turn.
 * - `NothingToDo`: the update ended because no sandbox matched it.
 */
export type UpdatePhase =
  | 'Pending'
  | 'Updating'
  | 'Paused'
  | 'Blocked'
  | 'Completed'
  | 'NothingToDo'
  | 'Failed';

export interface Update {
  phase: UpdatePhase;
  total: number;
  updated: number;
  updating: number;
  failed: number;
  /** How many sandboxes may be updating or failed at the same time. */
  budget: number;
}

/** A percentage is rounded up, and at least one sandbox may always be updated. */
export function updateBudget(maxUnavailable: IntOrPercent | undefined, total: number): number {
  const count =
    typeof maxUnavailable === 'string'
      ? Math.ceil((parseInt(maxUnavailable, 10) * total) / 100)
      : maxUnavailable ?? 1;
  return count > 0 ? count : 1;
}

export function updateState({ spec, status }: SandboxUpdateOpsData): Update {
  const total = status?.replicas ?? 0;
  const updated = status?.updatedReplicas ?? 0;
  const updating = status?.updatingReplicas ?? 0;
  const failed = status?.failedReplicas ?? 0;
  const budget = updateBudget(spec.updateStrategy?.maxUnavailable, total);
  const result = (phase: UpdatePhase): Update => ({
    phase,
    total,
    updated,
    updating,
    failed,
    budget,
  });

  switch (status?.phase) {
    case 'Completed':
      return result(total > 0 ? 'Completed' : 'NothingToDo');
    case 'Failed':
      return result('Failed');
    case 'Updating':
      if (spec.paused) return result('Paused');
      return result(
        updating === 0 && failed >= budget && updated + failed < total ? 'Blocked' : 'Updating'
      );
    default:
      return result('Pending');
  }
}
