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

import { K8s, useTranslation } from '@kinvolk/headlamp-plugin/lib';
import {
  DetailsGrid,
  Loader,
  ResourceListView,
  SectionBox,
  SimpleTable,
} from '@kinvolk/headlamp-plugin/lib/components/common';
import { useParams } from 'react-router-dom';
import { explainRollout, RolloutStatus } from '../components';
import { SidecarSet } from '../resources';

type Container = { name: string; image?: string };

function selected(selector?: SidecarSet['spec']['selector']) {
  return (selector && K8s.labelSelectorToQuery(selector)) || '-';
}

function containerNames(item: SidecarSet) {
  return (item.spec.containers ?? []).map(container => container.name).join(', ') || '-';
}

export function SidecarSetList() {
  const { t, ready, i18n } = useTranslation();

  if (!ready) {
    return <Loader title="" />;
  }

  return (
    <ResourceListView
      key={i18n?.language}
      title={t('SidecarSets')}
      resourceClass={SidecarSet}
      headerProps={{ titleSideActions: [], noNamespaceFilter: true }}
      enableRowActions={false}
      enableRowSelection={false}
      columns={[
        'name',
        'cluster',
        { id: 'matched', label: t('Matched pods'), getValue: item => item.desired },
        {
          id: 'updated',
          label: t('Updated'),
          getValue: item => `${item.rollout.updated} / ${item.rollout.expectedUpdated}`,
        },
        { id: 'ready', label: t('Ready'), getValue: item => `${item.ready} / ${item.desired}` },
        {
          id: 'rollout',
          label: t('Rollout'),
          getValue: item => item.rollout.phase,
          render: item => <RolloutStatus rollout={item.rollout} />,
        },
        { id: 'sidecars', label: t('Sidecars'), getValue: containerNames },
        'age',
      ]}
    />
  );
}

export function SidecarSetDetail() {
  const { name } = useParams<{ name: string }>();
  const { t } = useTranslation();

  return (
    <DetailsGrid
      resourceType={SidecarSet}
      name={name}
      withEvents
      noDefaultActions
      extraInfo={item =>
        item && [
          { name: t('API version'), value: item.jsonData.apiVersion },
          {
            name: t('Rollout'),
            value: (
              <>
                <RolloutStatus rollout={item.rollout} /> {explainRollout(item.rollout, t)}
              </>
            ),
          },
          { name: t('Matched pods'), value: item.desired },
          { name: t('Ready'), value: `${item.ready} / ${item.desired}` },
          { name: t('Update type'), value: item.updateStrategy.type ?? 'RollingUpdate' },
          { name: t('Pod selector'), value: selected(item.spec.selector) },
          {
            name: t('Namespaces'),
            value: item.spec.namespace ?? selected(item.spec.namespaceSelector),
          },
          { name: t('Latest revision'), value: item.status.latestRevision ?? '-' },
        ]
      }
      extraSections={item =>
        item
          ? [
              {
                id: 'openkruise-sidecars',
                section: (
                  <SectionBox title={t('Sidecars')}>
                    <SimpleTable
                      data={[...(item.spec.initContainers ?? []), ...(item.spec.containers ?? [])]}
                      columns={[
                        { label: t('Name'), getter: (container: Container) => container.name },
                        {
                          label: t('Image'),
                          getter: (container: Container) => container.image ?? '-',
                        },
                      ]}
                    />
                  </SectionBox>
                ),
              },
            ]
          : []
      }
    />
  );
}
