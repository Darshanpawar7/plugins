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
  ConditionsSection,
  DateLabel,
  DetailsGrid,
  Loader,
  ResourceListView,
} from '@kinvolk/headlamp-plugin/lib/components/common';
import { useParams } from 'react-router-dom';
import type { IntOrPercent } from '../rollout';
import {
  claimLabel,
  ClaimStatus,
  explainClaim,
  explainPool,
  explainUpdate,
  NameLink,
  poolLabel,
  PoolStatus,
  Sandboxes,
  SandboxStatus,
  ShortReason,
  updateLabel,
  UpdateStatus,
} from './components';
import { Sandbox, SandboxClaim, SandboxSet, SandboxUpdateOps } from './resources';

function show(value?: IntOrPercent) {
  return value === undefined || value === null ? '-' : String(value);
}

/** The images of a template, or the name of the SandboxTemplate that has them. */
function template({ spec }: SandboxSet | Sandbox): string {
  const images = spec.template?.spec?.containers?.map(container => container.image).join(', ');
  return images || spec.templateRef?.name || '-';
}

function DateValue({ value }: { value?: string }) {
  return value ? <DateLabel date={value} /> : <>-</>;
}

export function SandboxSetList() {
  const { t, ready, i18n } = useTranslation();

  if (!ready) {
    return <Loader title="" />;
  }

  return (
    <ResourceListView
      key={i18n?.language}
      title={t('SandboxSets')}
      resourceClass={SandboxSet}
      headerProps={{ titleSideActions: [] }}
      enableRowActions={false}
      enableRowSelection={false}
      columns={[
        'name',
        'namespace',
        'cluster',
        {
          id: 'available',
          label: t('Ready to claim'),
          getValue: item => `${item.pool.available} / ${item.pool.desired}`,
        },
        {
          id: 'updated',
          label: t('Updated'),
          getValue: item => `${item.pool.updated} / ${item.pool.current}`,
        },
        {
          id: 'state',
          label: t('State'),
          getValue: item => item.pool.phase,
          render: item => <PoolStatus pool={item.pool} />,
        },
        { id: 'template', label: t('Template'), getValue: template },
        'age',
      ]}
    />
  );
}

export function SandboxSetDetail() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>();
  const { t } = useTranslation();

  return (
    <DetailsGrid
      resourceType={SandboxSet}
      name={name}
      namespace={namespace}
      withEvents
      noDefaultActions
      extraInfo={item =>
        item && [
          {
            name: t('State'),
            value: (
              <>
                <PoolStatus pool={item.pool} /> {explainPool(item.pool, t)}
              </>
            ),
          },
          {
            name: t('Ready to claim'),
            value: `${item.pool.available} / ${item.pool.desired}`,
          },
          { name: t('Updated'), value: `${item.pool.updated} / ${item.pool.current}` },
          {
            name: t('Startup budget'),
            value: item.spec.scaleStrategy?.maxUnavailable ?? '100%',
          },
          {
            name: t('Max unavailable during an update'),
            value: item.spec.updateStrategy?.maxUnavailable ?? '20%',
          },
          { name: t('Latest revision'), value: item.status.updateRevision ?? '-' },
          { name: t('Template'), value: template(item) },
        ]
      }
      extraSections={item =>
        item
          ? [
              {
                id: 'openkruise-sandboxes',
                section: (
                  <Sandboxes
                    of={item}
                    label={poolLabel}
                    title={t('Sandboxes from this pool')}
                    emptyMessage={t('This pool has no sandboxes.')}
                  />
                ),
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

export function SandboxList() {
  const { t, ready, i18n } = useTranslation();

  if (!ready) {
    return <Loader title="" />;
  }

  return (
    <ResourceListView
      key={i18n?.language}
      title={t('Sandboxes')}
      resourceClass={Sandbox}
      headerProps={{ titleSideActions: [] }}
      enableRowActions={false}
      enableRowSelection={false}
      columns={[
        'name',
        'namespace',
        'cluster',
        {
          id: 'state',
          label: t('State'),
          getValue: item => item.state,
          render: item => <SandboxStatus sandbox={item} />,
        },
        {
          id: 'pool',
          label: t('Pool'),
          getValue: item => item.metadata.labels?.[poolLabel] ?? '',
          render: item => (
            <NameLink resource={SandboxSet} name={item.metadata.labels?.[poolLabel]} from={item} />
          ),
        },
        {
          id: 'claim',
          label: t('Claimed by'),
          getValue: item => item.metadata.labels?.[claimLabel] ?? '',
          render: item => (
            <NameLink
              resource={SandboxClaim}
              name={item.metadata.labels?.[claimLabel]}
              from={item}
            />
          ),
        },
        {
          id: 'reason',
          label: t('Waiting for'),
          getValue: item => item.waitingFor,
          render: item => <ShortReason sandbox={item} />,
        },
        { id: 'node', label: t('Node'), getValue: item => item.status.nodeName || '-' },
        'age',
      ]}
    />
  );
}

export function SandboxDetail() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>();
  const { t } = useTranslation();

  return (
    <DetailsGrid
      resourceType={Sandbox}
      name={name}
      namespace={namespace}
      withEvents
      noDefaultActions
      extraInfo={item =>
        item && [
          { name: t('State'), value: <SandboxStatus sandbox={item} /> },
          { name: t('Waiting for'), value: item.waitingFor },
          {
            name: t('Pool'),
            value: (
              <NameLink
                resource={SandboxSet}
                name={item.metadata.labels?.[poolLabel]}
                from={item}
              />
            ),
          },
          {
            name: t('Claimed by'),
            value: (
              <NameLink
                resource={SandboxClaim}
                name={item.metadata.labels?.[claimLabel]}
                from={item}
              />
            ),
          },
          { name: t('Pauses at'), value: <DateValue value={item.spec.pauseTime} /> },
          { name: t('Shuts down at'), value: <DateValue value={item.spec.shutdownTime} /> },
          { name: t('Returned to the pool'), value: item.status.recycledCount ?? 0 },
          { name: t('Node'), value: item.status.nodeName || '-' },
          { name: t('IP address'), value: item.status.sandboxIp || '-' },
          { name: t('Template'), value: template(item) },
        ]
      }
      extraSections={item =>
        item
          ? [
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

export function SandboxClaimList() {
  const { t, ready, i18n } = useTranslation();

  if (!ready) {
    return <Loader title="" />;
  }

  return (
    <ResourceListView
      key={i18n?.language}
      title={t('SandboxClaims')}
      resourceClass={SandboxClaim}
      headerProps={{ titleSideActions: [] }}
      enableRowActions={false}
      enableRowSelection={false}
      columns={[
        'name',
        'namespace',
        'cluster',
        {
          id: 'claimed',
          label: t('Claimed'),
          getValue: item => `${item.claim.claimed} / ${item.claim.desired}`,
        },
        {
          id: 'state',
          label: t('State'),
          getValue: item => item.claim.phase,
          render: item => <ClaimStatus claim={item.claim} />,
        },
        {
          id: 'pool',
          label: t('Pool'),
          getValue: item => item.spec.templateName,
          render: item => (
            <NameLink resource={SandboxSet} name={item.spec.templateName} from={item} />
          ),
        },
        { id: 'message', label: t('Message'), getValue: item => item.status.message || '-' },
        'age',
      ]}
    />
  );
}

export function SandboxClaimDetail() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>();
  const { t } = useTranslation();

  return (
    <DetailsGrid
      resourceType={SandboxClaim}
      name={name}
      namespace={namespace}
      withEvents
      noDefaultActions
      extraInfo={item =>
        item && [
          {
            name: t('State'),
            value: (
              <>
                <ClaimStatus claim={item.claim} /> {explainClaim(item.claim, t)}
              </>
            ),
          },
          { name: t('Claimed'), value: `${item.claim.claimed} / ${item.claim.desired}` },
          { name: t('Message'), value: item.status.message || '-' },
          {
            name: t('Pool'),
            value: <NameLink resource={SandboxSet} name={item.spec.templateName} from={item} />,
          },
          {
            name: t('Starts new sandboxes when the pool is empty'),
            value: item.spec.createOnNoStock === false ? t('No') : t('Yes'),
          },
          { name: t('Gives up after'), value: item.spec.claimTimeout ?? '-' },
          { name: t('Started'), value: <DateValue value={item.status.claimStartTime} /> },
          { name: t('Ended'), value: <DateValue value={item.status.completionTime} /> },
          { name: t('Deleted this long after the end'), value: item.spec.ttlAfterCompleted ?? '-' },
        ]
      }
      extraSections={item =>
        item
          ? [
              {
                id: 'openkruise-sandboxes',
                section: (
                  <Sandboxes
                    of={item}
                    label={claimLabel}
                    title={t('Claimed sandboxes')}
                    emptyMessage={t('This claim has no sandboxes.')}
                  />
                ),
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

/** The update that has to end before this one can start, if there is one. */
function useUpdateAhead(update: SandboxUpdateOps | null): string | undefined {
  const [updates] = SandboxUpdateOps.useList({
    namespace: update?.metadata.namespace,
    cluster: update?.cluster,
  });
  if (update?.progress.phase !== 'Pending') return undefined;
  return updates?.find(
    other =>
      other.metadata.namespace === update.metadata.namespace &&
      other.metadata.name !== update.metadata.name &&
      other.status.phase === 'Updating'
  )?.metadata.name;
}

function UpdateExplanation({ item }: { item: SandboxUpdateOps }) {
  const { t } = useTranslation();
  const ahead = useUpdateAhead(item);
  return (
    <>
      <UpdateStatus update={item.progress} ahead={ahead} /> {explainUpdate(item.progress, t, ahead)}
    </>
  );
}

export function SandboxUpdateOpsList() {
  const { t, ready, i18n } = useTranslation();

  if (!ready) {
    return <Loader title="" />;
  }

  return (
    <ResourceListView
      key={i18n?.language}
      title={t('SandboxUpdateOps')}
      resourceClass={SandboxUpdateOps}
      headerProps={{ titleSideActions: [] }}
      enableRowActions={false}
      enableRowSelection={false}
      columns={[
        'name',
        'namespace',
        'cluster',
        {
          id: 'updated',
          label: t('Updated'),
          getValue: item => `${item.progress.updated} / ${item.progress.total}`,
        },
        { id: 'updating', label: t('Updating'), getValue: item => item.progress.updating },
        { id: 'failed', label: t('Failed'), getValue: item => item.progress.failed },
        {
          id: 'state',
          label: t('State'),
          getValue: item => item.progress.phase,
          render: item => <UpdateStatus update={item.progress} />,
        },
        'age',
      ]}
    />
  );
}

export function SandboxUpdateOpsDetail() {
  const { namespace, name } = useParams<{ namespace: string; name: string }>();
  const { t } = useTranslation();

  return (
    <DetailsGrid
      resourceType={SandboxUpdateOps}
      name={name}
      namespace={namespace}
      withEvents
      noDefaultActions
      extraInfo={item =>
        item && [
          { name: t('State'), value: <UpdateExplanation item={item} /> },
          { name: t('Updated'), value: `${item.progress.updated} / ${item.progress.total}` },
          { name: t('Updating'), value: item.progress.updating },
          { name: t('Failed'), value: item.progress.failed },
          { name: t('Max unavailable'), value: show(item.spec.updateStrategy?.maxUnavailable) },
          { name: t('Update type'), value: item.spec.updateStrategy?.type ?? 'Recreate' },
          { name: t('Selector'), value: K8s.labelSelectorToQuery(item.spec.selector) || '-' },
          {
            name: t('Sandboxes it may update'),
            value: (item.spec.stateFilter?.states ?? ['Running']).join(', '),
          },
        ]
      }
      extraSections={item =>
        item
          ? [
              {
                id: 'openkruise-sandboxes',
                section: (
                  <Sandboxes
                    of={item}
                    label={updateLabel}
                    title={t('Sandboxes in this update')}
                    emptyMessage={t('This update has not started on any sandbox.')}
                  />
                ),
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
