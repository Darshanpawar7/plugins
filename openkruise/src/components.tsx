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
  DateLabel,
  Link,
  SectionBox,
  SimpleTable,
  StatusLabel,
  type StatusLabelProps,
} from '@kinvolk/headlamp-plugin/lib/components/common';
import type { KubeObject } from '@kinvolk/headlamp-plugin/lib/k8s/cluster';
import { isSameRevision, type Rollout, type RolloutPhase } from './rollout';

type Pod = InstanceType<typeof K8s.ResourceClasses.Pod>;
type Translate = (key: string, options?: Record<string, unknown>) => string;

const phaseStatus: Record<RolloutPhase, StatusLabelProps['status']> = {
  Pending: '',
  Available: 'success',
  Paused: 'warning',
  PartitionReached: '',
  TimedOut: 'error',
  Manual: '',
  Selective: '',
  Updating: 'warning',
};

export function rolloutLabel(phase: RolloutPhase, t: Translate): string {
  switch (phase) {
    case 'Pending':
      return t('Waiting for controller');
    case 'Available':
      return t('Up to date');
    case 'Paused':
      return t('Paused');
    case 'PartitionReached':
      return t('Held by partition');
    case 'TimedOut':
      return t('Timed out');
    case 'Manual':
      return t('Manual update');
    case 'Selective':
      return t('Selected only');
    case 'Updating':
      return t('Updating');
  }
}

/** Says in one sentence what the rollout is waiting for. */
export function explainRollout(rollout: Rollout, t: Translate): string {
  const { phase, desired, expectedUpdated, updated, updatedAvailable } = rollout;

  switch (phase) {
    case 'Pending':
      return t('OpenKruise has not processed the latest change yet.');
    case 'Available':
      return t('{{ updated }} of {{ desired }} pods run the latest revision.', {
        updated,
        desired,
      });
    case 'Paused':
      return t('Paused with {{ updated }} of {{ desired }} pods on the latest revision.', {
        updated,
        desired,
      });
    case 'PartitionReached':
      return t(
        '{{ updated }} of {{ desired }} pods run the latest revision. The partition keeps {{ old }} on the old one.',
        { updated, desired, old: desired - expectedUpdated }
      );
    case 'TimedOut':
      return t(
        'No progress before the deadline: {{ updatedAvailable }} of {{ expectedUpdated }} updated pods are available.',
        {
          updatedAvailable,
          expectedUpdated,
        }
      );
    case 'Manual':
      return t(
        '{{ updated }} of {{ desired }} pods run the latest revision. Running pods are not updated by themselves.',
        {
          updated,
          desired,
        }
      );
    case 'Selective':
      return t(
        '{{ updated }} of {{ desired }} pods run the latest revision. The update only covers what its selector matches.',
        {
          updated,
          desired,
        }
      );
    case 'Updating':
      return updated < expectedUpdated
        ? t('{{ updated }} of {{ expectedUpdated }} pods updated.', { updated, expectedUpdated })
        : t('{{ updatedAvailable }} of {{ expectedUpdated }} updated pods are available.', {
            updatedAvailable,
            expectedUpdated,
          });
  }
}

export function RolloutStatus({ rollout }: { rollout: Rollout }) {
  const { t } = useTranslation();
  return (
    <StatusLabel status={phaseStatus[rollout.phase]} title={explainRollout(rollout, t)}>
      {rolloutLabel(rollout.phase, t)}
    </StatusLabel>
  );
}

const revisionLabel = 'controller-revision-hash';
const lifecycleLabel = 'lifecycle.apps.kruise.io/state';
const inPlaceAnnotation = 'apps.kruise.io/inplace-update-state';

/** When the pod was last updated without being recreated, if it ever was. */
export function lastInPlaceUpdate(annotations?: Record<string, string>): string | undefined {
  try {
    return JSON.parse(annotations?.[inPlaceAnnotation] ?? '{}').updateTimestamp;
  } catch {
    return undefined;
  }
}

function isReady(pod: Pod) {
  return !!pod.status?.conditions?.some(
    condition => condition.type === 'Ready' && condition.status === 'True'
  );
}

/** Lists the pods of a workload and tells which of them still run an old revision. */
export function RevisionPods({
  workload,
  updateRevision,
}: {
  workload: KubeObject;
  updateRevision?: string;
}) {
  const { t } = useTranslation();
  const [pods, error] = K8s.ResourceClasses.Pod.useList({
    namespace: workload.metadata.namespace,
    cluster: workload.cluster,
    labelSelector: K8s.labelSelectorToQuery(workload.jsonData.spec.selector),
  });
  const owned = pods?.filter(pod =>
    pod.metadata.ownerReferences?.some(owner => owner.uid === workload.metadata.uid)
  );

  return (
    <SectionBox title={t('Pods by revision')}>
      <SimpleTable
        data={owned ?? null}
        errorMessage={error ? error.message : null}
        emptyMessage={t('This workload has no pods.')}
        columns={[
          {
            label: t('Name'),
            getter: (pod: Pod) => <Link kubeObject={pod}>{pod.metadata.name}</Link>,
            sort: (a: Pod, b: Pod) => a.metadata.name.localeCompare(b.metadata.name),
          },
          {
            label: t('Revision'),
            getter: (pod: Pod) => {
              const revision = pod.metadata.labels?.[revisionLabel];
              const isLatest = isSameRevision(revision, updateRevision);
              return (
                <>
                  <StatusLabel status={isLatest ? 'success' : ''}>
                    {isLatest ? t('Latest') : t('Old')}
                  </StatusLabel>{' '}
                  {revision?.split('-').pop() ?? '-'}
                </>
              );
            },
          },
          { label: t('Ready'), getter: (pod: Pod) => (isReady(pod) ? t('Yes') : t('No')) },
          { label: t('Status'), getter: (pod: Pod) => pod.getDetailedStatus().reason || '-' },
          {
            label: t('Lifecycle'),
            getter: (pod: Pod) => pod.metadata.labels?.[lifecycleLabel] ?? '-',
          },
          {
            label: t('Last in-place update'),
            getter: (pod: Pod) => {
              const date = lastInPlaceUpdate(pod.metadata.annotations);
              return date ? <DateLabel date={date} format="mini" /> : '-';
            },
          },
          { label: t('Node'), getter: (pod: Pod) => pod.spec?.nodeName ?? '-' },
          {
            label: t('Age'),
            getter: (pod: Pod) => <DateLabel date={pod.metadata.creationTimestamp} format="mini" />,
          },
        ]}
      />
    </SectionBox>
  );
}
