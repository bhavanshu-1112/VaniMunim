interface DemoDrawerProps {
  onSendScriptedPrompt: (text: string) => void;
  onSetNoiseLevel: (level: 'QUIET' | 'MODERATE' | 'HIGH') => void;
  onSimulateDrop: () => void;
}

const DEMO_SCENARIOS: Array<{ label: string; text: string }> = [
  {
    label: 'S1 Credit Sale (Hinglish)',
    text: 'Sharma ji ko do kilo chawal aur ek litre tel udhaar likh do',
  },
  { label: 'S2 Barge-in Correction', text: 'nahi 1 kilo chawal kar do' },
  { label: 'S3 Tamil Stock Query', text: 'Murugan Annan, toor dal stock evvalavu irukku?' },
  { label: 'S7 Over-limit Approval', text: 'Kailash ko 5 kilo chawal udhaar likh do' },
  { label: 'Confirm Read-back', text: 'haan' },
  { label: 'S9 Payment Received', text: 'Sharma ji ne 500 rupaye jama kiye' },
  { label: 'S15 Undo Last Entry', text: 'pichli entry cancel karo' },
];

export function DemoDrawer({
  onSendScriptedPrompt,
  onSetNoiseLevel,
  onSimulateDrop,
}: DemoDrawerProps) {
  return (
    <aside className="card" aria-label="Presenter Demo Controls" style={{ marginTop: '1rem' }}>
      <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Presenter Demo Controls (?demo=1)</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
        {DEMO_SCENARIOS.map((sc) => (
          <button
            key={sc.label}
            type="button"
            className="btn"
            onClick={() => onSendScriptedPrompt(sc.text)}
          >
            {sc.label}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <button type="button" className="btn" onClick={() => onSetNoiseLevel('QUIET')}>
          Noise: QUIET
        </button>
        <button type="button" className="btn" onClick={() => onSetNoiseLevel('MODERATE')}>
          Noise: MODERATE
        </button>
        <button type="button" className="btn" onClick={() => onSetNoiseLevel('HIGH')}>
          Noise: HIGH
        </button>
        <button type="button" className="btn btn-danger" onClick={onSimulateDrop}>
          Simulate WS Drop &amp; Reconnect
        </button>
      </div>
    </aside>
  );
}
