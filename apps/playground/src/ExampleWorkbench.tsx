import { lazy, Suspense } from 'react';

import type { WorkbenchEvents } from './workbench/workbenchEvents';

// The online tool (import pipeline, data panel, export) is loaded only on `/playground`, which
// keeps it out of the site entry chunk (buildOutput.test.ts bounds every chunk at 500 KB).
const OnlineWorkbench = lazy(() =>
  import('./workbench/OnlineWorkbench').then(module => ({ default: module.OnlineWorkbench })),
);

export interface ExampleWorkbenchProps {
  readonly onNavigate: (href: string) => void;
  /** Optional exits for anonymous usage measurement; the workbench works without them. */
  readonly events?: WorkbenchEvents;
}

export function ExampleWorkbench(props: ExampleWorkbenchProps): React.JSX.Element {
  return (
    <Suspense
      fallback={<main className="playground" aria-label="TellPlot 在线工具" aria-busy="true" />}
    >
      <OnlineWorkbench {...props} />
    </Suspense>
  );
}
