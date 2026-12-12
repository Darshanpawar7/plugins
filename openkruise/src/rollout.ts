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

export type IntOrPercent = number | string;

/**
 * - `Pending`: the controller has not seen the latest spec yet.
 * - `Available`: every replica runs the latest revision and is available.
 * - `Paused`: the update strategy is paused before the update finished.
 * - `PartitionReached`: the update went as far as the partition allows.
 * - `TimedOut`: the controller reports that the progress deadline passed.
 * - `Manual`: the controller does not replace running pods by itself.
 * - `Selective`: the update only covers the pods or nodes a selector picks.
 * - `Updating`: everything else.
 */
export type RolloutPhase =
  | 'Pending'
  | 'Available'
  | 'Paused'
  | 'PartitionReached'
  | 'TimedOut'
  | 'Manual'
  | 'Selective'
  | 'Updating';

export interface Rollout {
  phase: RolloutPhase;
  /** Replicas the workload should have. */
  desired: number;
  /** Replicas the partition allows on the latest revision. */
  expectedUpdated: number;
  updated: number;
  updatedAvailable: number;
}

export interface RolloutInput extends Omit<Rollout, 'phase'> {
  generation?: number;
  observedGeneration?: number;
  /** Replicas that exist right now. */
  current: number;
  paused?: boolean;
  manual?: boolean;
  selective?: boolean;
  timedOut?: boolean;
}

/**
 * Follows the order the CloneSet controller uses for its Progressing condition:
 * available, paused, partition reached, deadline exceeded, still progressing.
 * That condition only exists when progressDeadlineSeconds is set, so it can't be read directly.
 */
export function getRollout(input: RolloutInput): Rollout {
  const { desired, expectedUpdated, updated, updatedAvailable } = input;
  const result = (phase: RolloutPhase): Rollout => ({
    phase,
    desired,
    expectedUpdated,
    updated,
    updatedAvailable,
  });

  if ((input.observedGeneration ?? 0) < (input.generation ?? 0)) return result('Pending');
  if (input.current === desired && updated === desired && updatedAvailable === desired) {
    return result('Available');
  }
  if (input.paused) return result('Paused');
  if (expectedUpdated < desired && updatedAvailable >= expectedUpdated) {
    return result('PartitionReached');
  }
  if (input.timedOut) return result('TimedOut');
  if (updated < expectedUpdated) {
    if (input.manual) return result('Manual');
    if (input.selective) return result('Selective');
  }
  return result('Updating');
}

/**
 * The number of available pods on the latest revision, for a status that doesn't have it.
 *
 * OpenKruise leaves the field out when it is zero, and a DaemonSet status never has it. Taking
 * every pod of the old revision as available is exact in the first case. In the others it may
 * count too few for a moment, but it never calls a rollout finished too early.
 */
export function availableOfLatest(available = 0, current = 0, updated = 0): number {
  return Math.max(available - (current - updated), 0);
}

function scaled(value: IntOrPercent, total: number, round: (value: number) => number): number {
  const count =
    typeof value === 'string' && value.endsWith('%')
      ? round((parseInt(value, 10) * total) / 100)
      : Number(value);
  return Number.isFinite(count) ? Math.min(Math.max(count, 0), total) : 0;
}

/** CloneSet and SidecarSet keep at least one old pod, and update at least one, below 100%. */
export function partitionRoundedUp(partition: IntOrPercent | undefined, total: number): number {
  if (partition === undefined || partition === null) return 0;
  const count = scaled(partition, total, Math.ceil);
  const isPartial = typeof partition === 'string' && partition !== '100%';
  return total > 1 && count === total && isPartial ? total - 1 : count;
}

/** The Advanced DaemonSet rounds a percentage down. */
export function partitionRoundedDown(partition: IntOrPercent | undefined, total: number): number {
  if (partition === undefined || partition === null) return 0;
  return scaled(partition, total, Math.floor);
}

/**
 * Pods carry either the full revision name or only its hash, depending on the workload kind and
 * on OpenKruise's CloneSetShortHash feature gate, so only the hash at the end is compared.
 */
export function isSameRevision(a?: string, b?: string): boolean {
  const hash = (revision: string) => revision.split('-').pop();
  return !!a && !!b && hash(a) === hash(b);
}
