import { Suspense, lazy } from 'react';
import type { AgentStatus, ProposalSnapshot } from '@vanimunim/shared';
import type { AuthUser } from '../api/client.js';
import { CounterView, type CaptionLine } from './CounterView.js';

const TimelineView = lazy(() =>
  import('./TimelineView.js').then((m) => ({ default: m.TimelineView })),
);
const ApprovalsView = lazy(() =>
  import('./ApprovalsView.js').then((m) => ({ default: m.ApprovalsView })),
);
const DashboardView = lazy(() =>
  import('./DashboardView.js').then((m) => ({ default: m.DashboardView })),
);
const StatementsView = lazy(() =>
  import('./StatementsView.js').then((m) => ({ default: m.StatementsView })),
);

export type ActiveTab = 'counter' | 'timeline' | 'approvals' | 'dashboard' | 'statements';

interface TabRouterProps {
  tab: ActiveTab;
  user: AuthUser;
  agentStatus: AgentStatus;
  micActive: boolean;
  audioMuted: boolean;
  micError: string | null;
  noiseLevel: 'QUIET' | 'MODERATE' | 'HIGH';
  lastLatencyMs: number | null;
  p50LatencyMs: number | null;
  captions: CaptionLine[];
  proposal: ProposalSnapshot | null;
  onToggleMic: () => void;
  onToggleMute: () => void;
  onSendText: (text: string) => Promise<void>;
  onTapConfirm: (id: string) => void;
  onTapCancel: (id: string) => void;
  onTapUndo: () => void;
  onSpeakSummary: (summary: string) => void;
}

export function TabRouter(props: TabRouterProps) {
  if (props.tab === 'counter') {
    return (
      <CounterView
        agentStatus={props.agentStatus}
        micActive={props.micActive}
        audioMuted={props.audioMuted}
        micError={props.micError}
        noiseLevel={props.noiseLevel}
        lastLatencyMs={props.lastLatencyMs}
        p50LatencyMs={props.p50LatencyMs}
        captions={props.captions}
        proposal={props.proposal}
        onToggleMic={props.onToggleMic}
        onToggleMute={props.onToggleMute}
        onSendText={props.onSendText}
        onTapConfirm={props.onTapConfirm}
        onTapCancel={props.onTapCancel}
        onTapUndo={props.onTapUndo}
      />
    );
  }
  if (props.tab === 'timeline') {
    return (
      <Suspense fallback={<p>Loading timeline...</p>}>
        <TimelineView />
      </Suspense>
    );
  }
  if (props.tab === 'approvals') {
    return (
      <Suspense fallback={<p>Loading approvals...</p>}>
        <ApprovalsView role={props.user.role} />
      </Suspense>
    );
  }
  if (props.tab === 'dashboard') {
    return (
      <Suspense fallback={<p>Loading dashboard...</p>}>
        <DashboardView lastLatencyMs={props.lastLatencyMs} p50LatencyMs={props.p50LatencyMs} />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={<p>Loading statements...</p>}>
      <StatementsView onSpeakSummary={props.onSpeakSummary} />
    </Suspense>
  );
}
