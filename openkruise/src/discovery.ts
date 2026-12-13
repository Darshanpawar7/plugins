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

import { ApiProxy } from '@kinvolk/headlamp-plugin/lib';

/** The API versions OpenKruise and OpenKruise Agents have served their resources under. */
const apiVersions = [
  'apps.kruise.io/v1beta1',
  'apps.kruise.io/v1alpha1',
  'agents.kruise.io/v1alpha1',
];

export interface Discovery {
  /** Plural names of the resources the cluster serves. */
  served: ReadonlySet<string>;
  /** False when a request failed, so a missing name proves nothing. */
  complete: boolean;
}

async function discoverVersion(cluster: string, apiVersion: string): Promise<string[] | null> {
  try {
    // Every authenticated user may read API discovery, also without access to the resources.
    const list: { resources?: { name: string }[] } = await ApiProxy.request(
      `/apis/${apiVersion}`,
      { cluster },
      false
    );
    return (list.resources ?? []).map(resource => resource.name);
  } catch (error) {
    return (error as { status?: number } | undefined)?.status === 404 ? [] : null;
  }
}

export async function discover(cluster: string): Promise<Discovery> {
  const versions = await Promise.all(
    apiVersions.map(apiVersion => discoverVersion(cluster, apiVersion))
  );
  return {
    served: new Set(versions.flatMap(names => names ?? [])),
    complete: versions.every(names => names !== null),
  };
}

/** Only a complete answer can say that a resource is missing. */
export function isMissing(discoveries: Discovery[], apiName: string): boolean {
  return (
    discoveries.length > 0 &&
    discoveries.every(discovery => discovery.complete && !discovery.served.has(apiName))
  );
}
