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
  K8s,
  registerRoute,
  registerSidebarEntry,
  registerSidebarEntryFilter,
  useTranslation,
} from '@kinvolk/headlamp-plugin/lib';
import { EmptyContent, Loader } from '@kinvolk/headlamp-plugin/lib/components/common';
import { type ComponentType, useEffect, useState } from 'react';
import {
  SandboxClaimDetail,
  SandboxClaimList,
  SandboxDetail,
  SandboxList,
  SandboxSetDetail,
  SandboxSetList,
  SandboxUpdateOpsDetail,
  SandboxUpdateOpsList,
} from './agents/pages';
import { Sandbox, SandboxClaim, SandboxSet, SandboxUpdateOps } from './agents/resources';
import { discover, type Discovery, isMissing } from './discovery';
import { SidecarSetDetail, SidecarSetList } from './pages/sidecarSet';
import {
  CloneSetDetail,
  CloneSetList,
  DaemonSetDetail,
  DaemonSetList,
  StatefulSetDetail,
  StatefulSetList,
} from './pages/workload';
import { AdvancedDaemonSet, AdvancedStatefulSet, CloneSet, SidecarSet } from './resources';

const rootEntry = {
  name: 'openkruise',
  label: 'OpenKruise',
  url: '/openkruise/clonesets',
  icon: 'mdi:sail-boat',
  parent: '',
};

const pages = [
  {
    label: 'CloneSets',
    resource: CloneSet,
    list: CloneSetList,
    detail: CloneSetDetail,
  },
  {
    label: 'Advanced StatefulSets',
    resource: AdvancedStatefulSet,
    list: StatefulSetList,
    detail: StatefulSetDetail,
  },
  {
    label: 'Advanced DaemonSets',
    resource: AdvancedDaemonSet,
    list: DaemonSetList,
    detail: DaemonSetDetail,
  },
  {
    label: 'SidecarSets',
    resource: SidecarSet,
    list: SidecarSetList,
    detail: SidecarSetDetail,
  },
  {
    label: 'SandboxSets',
    resource: SandboxSet,
    list: SandboxSetList,
    detail: SandboxSetDetail,
  },
  {
    label: 'Sandboxes',
    resource: Sandbox,
    list: SandboxList,
    detail: SandboxDetail,
  },
  {
    label: 'SandboxClaims',
    resource: SandboxClaim,
    list: SandboxClaimList,
    detail: SandboxClaimDetail,
  },
  {
    label: 'SandboxUpdateOps',
    resource: SandboxUpdateOps,
    list: SandboxUpdateOpsList,
    detail: SandboxUpdateOpsDetail,
  },
];

const entryName = (apiName: string) => `openkruise-${apiName}`;

// The sidebar is filtered outside of React, so it needs the latest answer in a variable.
let latest: Discovery[] = [];

registerSidebarEntryFilter(entry => {
  const page = pages.find(({ resource }) => entryName(resource.apiName) === entry.name);
  return page && isMissing(latest, page.resource.apiName) ? null : entry;
});

/** Shows the page unless every selected cluster says it doesn't serve the resource. */
function withDiscovery(Page: ComponentType, apiName: string) {
  return function OpenKruisePage() {
    const { t } = useTranslation();
    const clusters = K8s.useSelectedClusters().join('+');
    const [answer, setAnswer] = useState<{ clusters: string; discoveries: Discovery[] }>();

    useEffect(() => {
      let current = true;
      Promise.all(clusters.split('+').filter(Boolean).map(discover)).then(discoveries => {
        if (!current) return;
        latest = discoveries;
        setAnswer({ clusters, discoveries });
        const first = pages.find(({ resource }) => !isMissing(discoveries, resource.apiName));
        // Registering an entry again makes Headlamp filter the sidebar with the new answer.
        registerSidebarEntry({
          ...rootEntry,
          url: first ? `/openkruise/${first.resource.apiName}` : rootEntry.url,
        });
      });
      return () => {
        current = false;
      };
    }, [clusters]);

    if (answer?.clusters !== clusters) return <Loader title={t('Looking for OpenKruise')} />;
    if (isMissing(answer.discoveries, apiName)) {
      return (
        <EmptyContent>
          {t('The selected clusters do not have this OpenKruise resource installed.')}
        </EmptyContent>
      );
    }
    return <Page />;
  };
}

registerSidebarEntry(rootEntry);

for (const { label, resource, list, detail } of pages) {
  const name = entryName(resource.apiName);

  registerSidebarEntry({
    name,
    label,
    url: `/openkruise/${resource.apiName}`,
    parent: rootEntry.name,
  });

  registerRoute({
    path: `/openkruise/${resource.apiName}`,
    sidebar: name,
    name,
    exact: true,
    component: withDiscovery(list, resource.apiName),
  });

  registerRoute({
    path: resource.detailsRoute,
    sidebar: name,
    name: `${name}-detail`,
    exact: true,
    component: withDiscovery(detail, resource.apiName),
  });
}
