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

import { useTranslation } from '@kinvolk/headlamp-plugin/lib';
import {
  ConditionsSection,
  DetailsGrid,
  Loader,
  ResourceListView,
} from '@kinvolk/headlamp-plugin/lib/components/common';
import { useParams } from 'react-router-dom';
import { explainRollout, RevisionPods, RolloutStatus } from '../components';
import { AdvancedDaemonSet, AdvancedStatefulSet, CloneSet } from '../resources';
import type { IntOrPercent } from '../rollout';

type Workload = CloneSet | AdvancedStatefulSet | AdvancedDaemonSet;
type WorkloadClass = typeof CloneSet | typeof AdvancedStatefulSet | typeof AdvancedDaemonSet;

function show(value?: IntOrPercent) {
  return value === undefined || value === null ? '-' : String(value);
}

function images(workload: Workload) {
  const containers = workload.spec.template?.spec?.containers ?? [];
  return containers.map(container => container.image).join(', ');
}

/** Which way pods are updated, in the words each workload kind uses for it. */
function updateType(workload: Workload): string {
  if (workload instanceof CloneSet) return workload.updateStrategy.type ?? 'ReCreate';

  const type = workload.spec.updateStrategy?.type ?? 'RollingUpdate';
  const detail =
    workload instanceof AdvancedStatefulSet
      ? workload.updateStrategy.podUpdatePolicy
      : workload.updateStrategy.rollingUpdateType;
  return detail ? `${type} (${detail})` : type;
}

function WorkloadList({ title, resourceClass }: { title: string; resourceClass: WorkloadClass }) {
  const { t, ready, i18n } = useTranslation();

  if (!ready) {
    return <Loader title="" />;
  }

  return (
    <ResourceListView
      key={i18n?.language}
      title={title}
      resourceClass={resourceClass as typeof CloneSet}
      headerProps={{ titleSideActions: [] }}
      enableRowActions={false}
      enableRowSelection={false}
      columns={[
        'name',
        'namespace',
        'cluster',
        {
          id: 'ready',
          label: t('Ready'),
          getValue: item => `${item.ready} / ${item.desired}`,
        },
        {
          id: 'updated',
          label: t('Updated'),
          getValue: item => `${item.rollout.updated} / ${item.rollout.expectedUpdated}`,
        },
        {
          id: 'rollout',
          label: t('Rollout'),
          getValue: item => item.rollout.phase,
          render: item => <RolloutStatus rollout={item.rollout} />,
        },
        { id: 'images', label: t('Images'), getValue: item => images(item) },
        'age',
      ]}
    />
  );
}

function WorkloadDetail({ resourceClass }: { resourceClass: WorkloadClass }) {
  const { namespace, name } = useParams<{ namespace: string; name: string }>();
  const { t } = useTranslation();

  return (
    <DetailsGrid
      resourceType={resourceClass as typeof CloneSet}
      name={name}
      namespace={namespace}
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
          { name: t('Ready'), value: `${item.ready} / ${item.desired}` },
          {
            name: t('Updated'),
            value: `${item.rollout.updated} / ${item.rollout.expectedUpdated}`,
          },
          {
            name: t('Updated and available'),
            value: `${item.rollout.updatedAvailable} / ${item.rollout.expectedUpdated}`,
          },
          { name: t('Update type'), value: updateType(item) },
          { name: t('Partition'), value: show(item.updateStrategy.partition) },
          { name: t('Max unavailable'), value: show(item.updateStrategy.maxUnavailable) },
          { name: t('Latest revision'), value: item.updateRevision ?? '-' },
          { name: t('Images'), value: images(item) },
        ]
      }
      extraSections={item =>
        item
          ? [
              {
                id: 'openkruise-pods',
                section: <RevisionPods workload={item} updateRevision={item.updateRevision} />,
              },
              {
                id: 'openkruise-conditions',
                section: <ConditionsSection resource={item.jsonData} />,
              },
            ]
          : []
      }
    />
  );
}

export function CloneSetList() {
  const { t } = useTranslation();
  return <WorkloadList title={t('CloneSets')} resourceClass={CloneSet} />;
}

export function CloneSetDetail() {
  return <WorkloadDetail resourceClass={CloneSet} />;
}

export function StatefulSetList() {
  const { t } = useTranslation();
  return <WorkloadList title={t('Advanced StatefulSets')} resourceClass={AdvancedStatefulSet} />;
}

export function StatefulSetDetail() {
  return <WorkloadDetail resourceClass={AdvancedStatefulSet} />;
}

export function DaemonSetList() {
  const { t } = useTranslation();
  return <WorkloadList title={t('Advanced DaemonSets')} resourceClass={AdvancedDaemonSet} />;
}

export function DaemonSetDetail() {
  return <WorkloadDetail resourceClass={AdvancedDaemonSet} />;
}
