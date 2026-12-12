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
  availableOfLatest,
  getRollout,
  isSameRevision,
  partitionRoundedDown,
  partitionRoundedUp,
  type RolloutInput,
} from './rollout';

const done: RolloutInput = {
  generation: 2,
  observedGeneration: 2,
  desired: 5,
  current: 5,
  expectedUpdated: 5,
  updated: 5,
  updatedAvailable: 5,
};

describe('getRollout', () => {
  it.each<[string, Partial<RolloutInput>, string]>([
    ['every pod is updated and available', {}, 'Available'],
    [
      'the workload is scaled to zero',
      { desired: 0, current: 0, expectedUpdated: 0, updated: 0, updatedAvailable: 0 },
      'Available',
    ],
    ['the controller has not seen the spec', { generation: 3 }, 'Pending'],
    ['there is no status yet', { observedGeneration: undefined }, 'Pending'],
    ['pods still run the old revision', { updated: 2, updatedAvailable: 2 }, 'Updating'],
    ['updated pods are not available yet', { updatedAvailable: 3 }, 'Updating'],
    ['pods of the old revision are not gone yet', { current: 6 }, 'Updating'],
    [
      'the partition is reached',
      { expectedUpdated: 2, updated: 2, updatedAvailable: 2 },
      'PartitionReached',
    ],
    [
      'the partition keeps every pod',
      { expectedUpdated: 0, updated: 0, updatedAvailable: 0 },
      'PartitionReached',
    ],
    [
      'the partition is not reached yet',
      { expectedUpdated: 2, updated: 2, updatedAvailable: 1 },
      'Updating',
    ],
    ['it is paused halfway', { paused: true, updated: 2, updatedAvailable: 2 }, 'Paused'],
    ['it is paused after it finished', { paused: true }, 'Available'],
    [
      'it is paused at the partition',
      { paused: true, expectedUpdated: 2, updated: 2, updatedAvailable: 2 },
      'Paused',
    ],
    ['the deadline passed', { timedOut: true, updated: 1, updatedAvailable: 0 }, 'TimedOut'],
    ['a new change follows a missed deadline', { timedOut: true, generation: 3 }, 'Pending'],
    [
      'pods are only updated when deleted',
      { manual: true, updated: 1, updatedAvailable: 1 },
      'Manual',
    ],
    [
      'updated pods of a manual rollout are down',
      { manual: true, updatedAvailable: 4 },
      'Updating',
    ],
    [
      'a selector limits the update',
      { selective: true, updated: 1, updatedAvailable: 1 },
      'Selective',
    ],
  ])('when %s', (_, change, phase) => {
    expect(getRollout({ ...done, ...change }).phase).toBe(phase);
  });

  it('keeps the numbers the pages show', () => {
    expect(getRollout({ ...done, expectedUpdated: 4, updated: 3, updatedAvailable: 2 })).toEqual({
      phase: 'Updating',
      desired: 5,
      expectedUpdated: 4,
      updated: 3,
      updatedAvailable: 2,
    });
  });
});

describe('partitions', () => {
  it.each<[number | string | undefined, number, number, number]>([
    // partition, pods, rounded up (CloneSet, SidecarSet), rounded down (DaemonSet)
    [undefined, 5, 0, 0],
    [0, 5, 0, 0],
    [2, 5, 2, 2],
    [9, 5, 5, 5],
    ['20%', 5, 1, 1],
    ['30%', 5, 2, 1],
    ['1%', 5, 1, 0],
    ['99%', 5, 4, 4],
    ['100%', 5, 5, 5],
    ['99%', 1, 1, 0],
    ['50%', 0, 0, 0],
  ])('%s of %i pods', (partition, total, up, down) => {
    expect(partitionRoundedUp(partition, total)).toBe(up);
    expect(partitionRoundedDown(partition, total)).toBe(down);
  });
});

describe('availableOfLatest', () => {
  it.each<[string, number | undefined, number, number, number]>([
    // case, available pods, all pods, updated pods, expected
    ['no updated pod is available yet', 3, 5, 2, 0],
    ['every pod is available', 5, 5, 2, 2],
    ['an old pod is down', 4, 5, 2, 1],
    ['all pods are updated and none is available', 0, 3, 3, 0],
    ['the status is empty', undefined, 0, 0, 0],
  ])('when %s', (_, available, current, updated, expected) => {
    expect(availableOfLatest(available, current, updated)).toBe(expected);
  });
});

describe('isSameRevision', () => {
  it.each<[string | undefined, string | undefined, boolean]>([
    ['web-6c7b8d9f4', 'web-6c7b8d9f4', true],
    ['6c7b8d9f4', 'web-6c7b8d9f4', true],
    ['web-6c7b8d9f4', 'web-5d8c9b7a6', false],
    [undefined, 'web-6c7b8d9f4', false],
    ['web-6c7b8d9f4', undefined, false],
    [undefined, undefined, false],
  ])('%s and %s', (a, b, same) => {
    expect(isSameRevision(a, b)).toBe(same);
  });
});
