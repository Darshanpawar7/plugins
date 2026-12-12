# OpenKruise plugin for Headlamp

Read-only views for [OpenKruise](https://openkruise.io/) workloads in
[Headlamp](https://headlamp.dev/).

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

## Requirements

- OpenKruise with the `apps.kruise.io` API. Resources the cluster doesn't serve are hidden.
- Permission to get, list and watch the OpenKruise resources above, pods and events.

## Development

```bash
npm install
npm start
```

Before opening a pull request, run `npm run build`, `npm run tsc`, `npm run lint`,
`npm run format -- --check` and `npm run test`.
