import { getCapoFret } from "@/lib/chords/chord-pro";

const SHAPE_KEYS = ["C", "A", "G", "E", "D"];

export function CapoShapeOptions({ soundingKey, fret, onSelect }: {
  soundingKey: string;
  fret: number;
  onSelect: (fret: number) => void;
}) {
  const options = SHAPE_KEYS.flatMap((shape) => {
    const position = getCapoFret(soundingKey, shape);
    return position === null || position === 0 ? [] : [{ shape, position }];
  }).sort((first, second) => first.position - second.position);
  if (!options.length) return null;

  const buttonClass = "min-h-11 rounded-lg border border-current/20 px-2 py-1 text-left text-[12px] font-semibold transition hover:border-[#ed1746] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ed1746] aria-pressed:border-[#ed1746] aria-pressed:bg-[#ed1746] aria-pressed:text-white";

  return (
    <div role="group" aria-label="Guitar capo shapes" className="grid gap-2">
      <div>
        <p className="text-[13px] font-bold">Guitar capo shapes</p>
        <p className="text-[12px] opacity-80">Choose a shape to keep sounding in {soundingKey} in standard tuning.</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={buttonClass} aria-pressed={fret === 0} onClick={() => onSelect(0)}>No capo</button>
        {options.map(({ shape, position }) => (
          <button key={shape} type="button" className={buttonClass} aria-pressed={fret === position} onClick={() => onSelect(position)}>
            <span className="block">{shape}</span>
            <span className="block text-[11px] font-normal">Fret {position}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
