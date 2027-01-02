import { trpc } from './api.js';
import type { MixPreset } from '../server/mix.js';

const PRESETS: { value: MixPreset; label: string; hint: string }[] = [
  { value: 'normal', label: 'Normal (1:5)', hint: 'One grammar card per five vocabulary cards' },
  { value: 'weniger', label: 'Weniger (1:10)', hint: 'One grammar card per ten vocabulary cards — the default' },
  { value: 'sehrWenig', label: 'Sehr wenig (1:20)', hint: 'One grammar card per twenty vocabulary cards' },
];

// The grammar-mix control: preset chips, stored server-side, shaping the
// order of every future session queue. Labeled ratios instead of a bare
// slider so the density is visible at a glance.
export function MixPicker() {
  const mix = trpc.settings.get.useQuery();
  const setMix = trpc.settings.set.useMutation({
    onSuccess: () => mix.refetch(),
  });
  const current = mix.data?.grammarMix;

  return (
    <section className="mix" title="how densely grammar cards are mixed into your sessions">
      <p className="mix-label">
        Grammatik-Mischung <span className="muted">(grammar mix — dense cards, sprinkled, not stacked)</span>
      </p>
      <div className="mix-chips">
        {PRESETS.map((p) => (
          <button
            key={p.value}
            type="button"
            className={`chip${current === p.value ? ' active' : ''}`}
            title={p.hint}
            disabled={setMix.isPending || mix.isLoading}
            onClick={() => setMix.mutate({ grammarMix: p.value })}
          >
            {p.label}
          </button>
        ))}
      </div>
      {setMix.error && <p className="error">{setMix.error.message}</p>}
    </section>
  );
}