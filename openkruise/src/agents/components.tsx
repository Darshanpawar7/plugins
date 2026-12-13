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
  DateLabel,
  Link,
  SectionBox,
  ShowHideLabel,
  SimpleTable,
  StatusLabel,
  type StatusLabelProps,
} from '@kinvolk/headlamp-plugin/lib/components/common';
import type { KubeObject } from '@kinvolk/headlamp-plugin/lib/k8s/cluster';
import { Sandbox, SandboxClaim, SandboxSet } from './resources';
import type { Claim, Pool, SandboxState, Update } from './state';

type Translate = (key: string, options?: Record<string, unknown>) => string;
type Status = StatusLabelProps['status'];

export const poolLabel = 'agents.kruise.io/sandbox-pool';
export const claimLabel = 'agents.kruise.io/claim-name';
export const updateLabel = 'agents.kruise.io/update-ops';

const sandboxStatus: Record<SandboxState, Status> = {
  Creating: 'warning',
  Available: 'success',
  NotReady: 'warning',
  Running: 'success',
  Paused: '',
  Resuming: 'warning',
  Upgrading: 'warning',
  Recycling: 'warning',
  Expired: 'error',
  Ended: 'error',
};

function sandboxStateLabel(state: SandboxState, t: Translate): string {
  switch (state) {
    case 'Creating':
      return t('Creating');
    case 'Available':
      return t('Ready to claim');
    case 'NotReady':
      return t('Not ready');
    case 'Running':
      return t('Running');
    case 'Paused':
      return t('Paused');
    case 'Resuming':
      return t('Resuming');
    case 'Upgrading':
      return t('Updating');
    case 'Recycling':
      return t('Returning to pool');
    case 'Expired':
      return t('Expired');
    case 'Ended':
      return t('Ended');
  }
}

export function SandboxStatus({ sandbox }: { sandbox: Sandbox }) {
  const { t } = useTranslation();
  const { state } = sandbox;
  return <StatusLabel status={sandboxStatus[state]}>{sandboxStateLabel(state, t)}</StatusLabel>;
}

/** What a sandbox is waiting for, cut short for a table: messages about images can be very long. */
export function ShortReason({ sandbox }: { sandbox: Sandbox }) {
  return (
    <ShowHideLabel labelId={`${sandbox.metadata.uid}-reason`} maxChars={80}>
      {sandbox.waitingFor}
    </ShowHideLabel>
  );
}

const poolStatus: Record<Pool['phase'], Status> = {
  Pending: '',
  Blocked: 'error',
  Filling: 'warning',
  Updating: 'warning',
  Ready: 'success',
  Empty: '',
};

function poolPhaseLabel(phase: Pool['phase'], t: Translate): string {
  switch (phase) {
    case 'Pending':
      return t('Waiting for controller');
    case 'Blocked':
      return t('Blocked');
    case 'Filling':
      return t('Filling up');
    case 'Updating':
      return t('Updating');
    case 'Ready':
      return t('Ready');
    case 'Empty':
      return t('Empty');
  }
}

/** Says in one sentence how many sandboxes can be claimed, and why not more. */
export function explainPool({ phase, ...counts }: Pool, t: Translate): string {
  switch (phase) {
    case 'Pending':
      return t('OpenKruise has not processed the latest change yet.');
    case 'Blocked':
      return t(
        '{{ available }} of {{ desired }} sandboxes are ready to be claimed. Too many fail to start, so no new ones are created.',
        counts
      );
    case 'Filling':
    case 'Ready':
      return t('{{ available }} of {{ desired }} sandboxes are ready to be claimed.', counts);
    case 'Updating':
      return t('{{ updated }} of {{ current }} sandboxes run the latest template.', counts);
    case 'Empty':
      return t('This pool keeps no sandboxes ready.');
  }
}

export function PoolStatus({ pool }: { pool: Pool }) {
  const { t } = useTranslation();
  return (
    <StatusLabel status={poolStatus[pool.phase]} title={explainPool(pool, t)}>
      {poolPhaseLabel(pool.phase, t)}
    </StatusLabel>
  );
}

const claimStatus: Record<Claim['phase'], Status> = {
  Pending: '',
  Claiming: 'warning',
  Completed: 'success',
  TimedOut: 'error',
  Incomplete: 'error',
};

function claimPhaseLabel(phase: Claim['phase'], t: Translate): string {
  switch (phase) {
    case 'Pending':
      return t('Waiting for controller');
    case 'Claiming':
      return t('Claiming');
    case 'Completed':
      return t('Completed');
    case 'TimedOut':
      return t('Timed out');
    case 'Incomplete':
      return t('Incomplete');
  }
}

export function explainClaim({ phase, ...counts }: Claim, t: Translate): string {
  switch (phase) {
    case 'Pending':
      return t('OpenKruise has not processed the latest change yet.');
    case 'Claiming':
      return t('{{ claimed }} of {{ desired }} sandboxes claimed so far.', counts);
    case 'Completed':
      return t('{{ claimed }} of {{ desired }} sandboxes claimed.', counts);
    case 'TimedOut':
      return t('The time ran out with {{ claimed }} of {{ desired }} sandboxes claimed.', counts);
    case 'Incomplete':
      return t('Ended with {{ claimed }} of {{ desired }} sandboxes claimed.', counts);
  }
}

export function ClaimStatus({ claim }: { claim: Claim }) {
  const { t } = useTranslation();
  return (
    <StatusLabel status={claimStatus[claim.phase]} title={explainClaim(claim, t)}>
      {claimPhaseLabel(claim.phase, t)}
    </StatusLabel>
  );
}

const updateStatus: Record<Update['phase'], Status> = {
  Pending: '',
  Updating: 'warning',
  Paused: 'warning',
  Blocked: 'error',
  Completed: 'success',
  NothingToDo: '',
  Failed: 'error',
};

function updatePhaseLabel(phase: Update['phase'], t: Translate): string {
  switch (phase) {
    case 'Pending':
      return t('Not started');
    case 'Updating':
      return t('Updating');
    case 'Paused':
      return t('Paused');
    case 'Blocked':
      return t('Blocked');
    case 'Completed':
      return t('Completed');
    case 'NothingToDo':
      return t('Nothing matched');
    case 'Failed':
      return t('Failed');
  }
}

/** Says in one sentence what a batch update is waiting for. */
export function explainUpdate({ phase, ...counts }: Update, t: Translate, ahead?: string): string {
  switch (phase) {
    case 'Pending':
      return ahead
        ? t('Waiting for {{ ahead }}. OpenKruise runs one update at a time in a namespace.', {
            ahead,
          })
        : t('OpenKruise has not started this update yet.');
    case 'Updating':
      return t(
        '{{ updated }} of {{ total }} sandboxes updated, {{ updating }} in progress.',
        counts
      );
    case 'Paused':
      return t('Paused with {{ updated }} of {{ total }} sandboxes updated.', counts);
    case 'Blocked':
      return t(
        '{{ updated }} of {{ total }} sandboxes updated. {{ failed }} failed, and only {{ budget }} may be unavailable at a time, so no other sandbox gets its turn.',
        counts
      );
    case 'Completed':
      return t('{{ updated }} of {{ total }} sandboxes updated.', counts);
    case 'NothingToDo':
      return t('No sandbox matched this update.');
    case 'Failed':
      return t('{{ failed }} of {{ total }} sandboxes could not be updated.', counts);
  }
}

export function UpdateStatus({ update, ahead }: { update: Update; ahead?: string }) {
  const { t } = useTranslation();
  return (
    <StatusLabel status={updateStatus[update.phase]} title={explainUpdate(update, t, ahead)}>
      {updatePhaseLabel(update.phase, t)}
    </StatusLabel>
  );
}

/** Links to a resource by name. The resource itself may already be gone. */
export function NameLink({
  resource,
  name,
  from,
}: {
  resource: typeof SandboxSet | typeof SandboxClaim;
  name?: string;
  from: KubeObject;
}) {
  if (!name) return <>-</>;
  return (
    <Link
      routeName={`openkruise-${resource.apiName}-detail`}
      params={{ namespace: from.metadata.namespace ?? '', name }}
      activeCluster={from.cluster}
    >
      {name}
    </Link>
  );
}

/** Lists the sandboxes that carry a label and tells who uses them and what they wait for. */
export function Sandboxes({
  of: owner,
  label,
  title,
  emptyMessage,
}: {
  of: KubeObject;
  label: string;
  title: string;
  emptyMessage: string;
}) {
  const { t } = useTranslation();
  const [sandboxes, error] = Sandbox.useList({
    namespace: owner.metadata.namespace,
    cluster: owner.cluster,
    labelSelector: `${label}=${owner.metadata.name}`,
  });

  return (
    <SectionBox title={title}>
      <SimpleTable
        data={sandboxes}
        errorMessage={error ? error.message : null}
        emptyMessage={emptyMessage}
        columns={[
          {
            label: t('Name'),
            getter: (sandbox: Sandbox) => <Link kubeObject={sandbox}>{sandbox.metadata.name}</Link>,
            sort: (a: Sandbox, b: Sandbox) => a.metadata.name.localeCompare(b.metadata.name),
          },
          {
            label: t('State'),
            getter: (sandbox: Sandbox) => <SandboxStatus sandbox={sandbox} />,
            sort: (a: Sandbox, b: Sandbox) => a.state.localeCompare(b.state),
          },
          {
            label: t('Claimed by'),
            getter: (sandbox: Sandbox) => (
              <NameLink
                resource={SandboxClaim}
                name={sandbox.metadata.labels?.[claimLabel]}
                from={sandbox}
              />
            ),
          },
          {
            label: t('Waiting for'),
            getter: (sandbox: Sandbox) => <ShortReason sandbox={sandbox} />,
          },
          { label: t('Node'), getter: (sandbox: Sandbox) => sandbox.status.nodeName || '-' },
          {
            label: t('Age'),
            getter: (sandbox: Sandbox) => (
              <DateLabel date={sandbox.metadata.creationTimestamp} format="mini" />
            ),
          },
        ]}
      />
    </SectionBox>
  );
}
