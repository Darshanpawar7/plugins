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

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { discover, isMissing } from './discovery';

const request = vi.hoisted(() => vi.fn());
vi.mock('@kinvolk/headlamp-plugin/lib', () => ({ ApiProxy: { request } }));

/** Answers per API version: a list of resource names, or the HTTP status of a failed request. */
function serve(answers: Record<string, string[] | number>) {
  request.mockImplementation(async (path: string) => {
    const answer = answers[path.replace('/apis/apps.kruise.io/', '')] ?? 404;
    if (typeof answer === 'number') throw Object.assign(new Error('failed'), { status: answer });
    return { resources: answer.map(name => ({ name })) };
  });
}

beforeEach(() => {
  request.mockReset();
});

describe('discover', () => {
  it('joins the resources of both API versions', async () => {
    serve({ v1beta1: ['statefulsets', 'daemonsets'], v1alpha1: ['clonesets', 'statefulsets'] });
    const discovery = await discover('prod');

    expect([...discovery.served].sort()).toEqual(['clonesets', 'daemonsets', 'statefulsets']);
    expect(discovery.complete).toBe(true);
    expect(request).toHaveBeenCalledWith(
      '/apis/apps.kruise.io/v1alpha1',
      { cluster: 'prod' },
      false
    );
  });

  it('reads 404 as a version the cluster does not serve', async () => {
    serve({ v1alpha1: ['clonesets'] });
    expect(await discover('old')).toEqual({ served: new Set(['clonesets']), complete: true });
  });

  it.each([403, 408, 502])('is incomplete when a request fails with %i', async status => {
    serve({ v1beta1: status, v1alpha1: ['clonesets'] });
    expect(await discover('flaky')).toEqual({ served: new Set(['clonesets']), complete: false });
  });
});

describe('isMissing', () => {
  const none = { served: new Set<string>(), complete: true };
  const unknown = { served: new Set<string>(), complete: false };
  const served = { served: new Set(['clonesets']), complete: true };

  it.each([
    ['no cluster answered yet', [], false],
    ['every cluster says no', [none, none], true],
    ['one cluster serves it', [none, served], false],
    ['one cluster could not be asked', [none, unknown], false],
  ])('when %s', (_, discoveries, missing) => {
    expect(isMissing(discoveries, 'clonesets')).toBe(missing);
  });
});
