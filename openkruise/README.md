# OpenKruise plugin for Headlamp

Read-only views for [OpenKruise](https://openkruise.io/) workloads and
[OpenKruise Agents](https://github.com/openkruise/agents) sandboxes in
[Headlamp](https://headlamp.dev/).

## Workloads

The plugin lists CloneSets, Advanced StatefulSets, Advanced DaemonSets and SidecarSets, and answers
the question their raw status makes hard: what is this rollout waiting for?

| Rollout                | Meaning                                                        |
| ---------------------- | -------------------------------------------------------------- |
| Up to date             | Every pod runs the latest revision and is available.           |
| Updating               | Pods are still being updated, or are not available yet.        |
| Held by partition      | The update went as far as the partition allows.                |
| Paused                 | The update strategy is paused before the update finished.      |
| Timed out              | `progressDeadlineSeconds` passed without progress.             |
| Manual update          | `OnDelete` or `NotUpdate`: running pods are left alone.        |
| Selected only          | The update only covers what its selector matches.              |
| Waiting for controller | OpenKruise has not processed the latest change yet.            |

The detail pages also show which pods still run an old revision, and when a pod was last updated in
place.

## Sandboxes for AI agents

| Page             | Answers                                                                     |
| ---------------- | --------------------------------------------------------------------------- |
| SandboxSets      | How many sandboxes are ready to be claimed, and why not more?               |
| Sandboxes        | Which ones are in use, by which claim, and what are the others waiting for? |
| SandboxClaims    | Did the claim get all its sandboxes, or did it run out of time?             |
| SandboxUpdateOps | How far is the batch update, and what blocks it?                            |

OpenKruise Agents keeps access tokens in annotations of a sandbox, and `kubectl apply` keeps a copy
of the whole resource in another one. The plugin shows that these annotations exist, but not their
values. Headlamp's own pages for custom resources still show them.

## Requirements

- OpenKruise with the `apps.kruise.io` API, OpenKruise Agents with the `agents.kruise.io` API, or
  both. Resources the cluster doesn't serve are hidden.
- Permission to get, list and watch the resources above, pods and events.

## Development

```bash
npm install
npm start
```

Before opening a pull request, run `npm run build`, `npm run tsc`, `npm run lint`,
`npm run format -- --check` and `npm run test`.
