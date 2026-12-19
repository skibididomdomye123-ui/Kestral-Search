import { useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Copy,
  Sun,
} from 'lucide-react';
import type {
  DictionaryCardData,
  KnowledgePanel,
  WeatherCardData,
} from '../engine/metaParser';

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function CopyButton({ text, label = 'Copy result' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={label}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer shrink-0"
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
          Copied
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          Copy
        </>
      )}
    </button>
  );
}

export function CalculatorCard({
  expression,
  result,
}: {
  expression: string;
  result: string;
}) {
  return (
    <section
      aria-label="Calculator instant answer"
      className="p-5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-4"
    >
      <div className="min-w-0">
        <div className="text-xs text-slate-500 font-mono truncate">{expression} =</div>
        <div className="text-3xl font-bold font-display text-slate-900 tracking-tight tabular-nums mt-0.5">
          {result}
        </div>
      </div>
      <CopyButton text={result} label="Copy calculator result" />
    </section>
  );
}

export function UnitConverterCard({
  inputValue,
  fromUnit,
  toUnit,
  formatted,
  category,
}: {
  inputValue: number;
  fromUnit: string;
  toUnit: string;
  formatted: string;
  category: string;
}) {
  return (
    <section
      aria-label="Unit conversion instant answer"
      className="p-5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-4"
    >
      <div className="min-w-0">
        <div className="text-xs text-slate-500">
          {category} conversion ·{' '}
          <span className="font-mono tabular-nums">
            {inputValue} {fromUnit} → {toUnit}
          </span>
        </div>
        <div className="text-3xl font-bold font-display text-slate-900 tracking-tight tabular-nums mt-0.5">
          {formatted}
        </div>
      </div>
      <CopyButton text={formatted} label="Copy converted value" />
    </section>
  );
}

function WeatherIcon({ code, className = 'w-5 h-5' }: { code: number; className?: string }) {
  if (code >= 95) return <CloudLightning className={className} aria-hidden="true" />;
  if (code >= 71 && code <= 86) return <CloudSnow className={className} aria-hidden="true" />;
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return <CloudRain className={className} aria-hidden="true" />;
  }
  if (code === 0 || code === 1) return <Sun className={className} aria-hidden="true" />;
  return <Cloud className={className} aria-hidden="true" />;
}

function cToF(c: number): number {
  return Math.round((c * 9) / 5 + 32);
}

export function WeatherCard({ data }: { data: WeatherCardData }) {
  const [unit, setUnit] = useState<'C' | 'F'>('C');
  const displayTemp = unit === 'C' ? Math.round(data.tempC) : cToF(data.tempC);
  const placeLabel = [data.location, data.region, data.country].filter(Boolean).join(', ');

  return (
    <section
      aria-label={`Live weather for ${placeLabel}`}
      className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <WeatherIcon code={data.weatherCode} className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs text-slate-500">{placeLabel}</div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-3xl font-bold font-display text-slate-900 tabular-nums">
                {displayTemp}°{unit}
              </span>
              <span className="text-sm text-slate-600">{data.condition}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setUnit('C')}
              className={`px-2 py-0.5 text-xs font-medium rounded cursor-pointer ${
                unit === 'C' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              °C
            </button>
            <button
              type="button"
              onClick={() => setUnit('F')}
              className={`px-2 py-0.5 text-xs font-medium rounded cursor-pointer ${
                unit === 'F' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              °F
            </button>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            Humidity {data.humidity}% · Wind {data.windKmh} km/h
          </div>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2 pt-3 border-t border-slate-200/80 text-center text-xs">
        {data.daily.map((day, idx) => {
          const dt = new Date(`${day.date}T12:00:00Z`);
          const label = idx === 0 ? 'Today' : dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
          const hi = unit === 'C' ? day.maxC : cToF(day.maxC);
          const lo = unit === 'C' ? day.minC : cToF(day.minC);
          return (
            <div key={day.date} className="py-1 space-y-1">
              <div className="text-slate-600 font-medium">{label}</div>
              <WeatherIcon code={day.weatherCode} className="w-4 h-4 text-slate-500 mx-auto" />
              <div className="font-mono tabular-nums text-[11px]">
                <span className="font-semibold text-slate-900">{hi}°</span>{' '}
                <span className="text-slate-400">{lo}°</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function DictionaryCard({ data }: { data: DictionaryCardData }) {
  return (
    <section
      aria-label={`Dictionary definition for ${data.word}`}
      className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
    >
      <div className="flex items-baseline gap-2.5">
        <BookOpen className="w-4 h-4 text-blue-700 shrink-0 self-center" aria-hidden="true" />
        <h2 className="text-2xl font-bold font-display text-slate-900">{data.word}</h2>
        {data.phonetic && (
          <span className="text-sm font-mono text-slate-500">{data.phonetic}</span>
        )}
      </div>

      <div className="space-y-3">
        {data.meanings.map((m, idx) => (
          <div key={`${m.partOfSpeech}-${idx}`} className="text-sm space-y-1">
            <div className="text-xs italic font-medium text-blue-800">{m.partOfSpeech}</div>
            <ol className="list-decimal list-inside space-y-1 text-slate-700">
              {m.definitions.map((d, dIdx) => (
                <li key={dIdx} className="leading-relaxed">
                  <span>{d.definition}</span>
                  {d.example && (
                    <span className="block pl-5 text-xs text-slate-500 italic mt-0.5">
                      &ldquo;{d.example}&rdquo;
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}

export function KnowledgePanelCard({
  panel,
  onSearchRelated,
}: {
  panel: KnowledgePanel;
  onSearchRelated: (topic: string) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <aside
      aria-label={`Summary for ${panel.title}`}
      className="border border-slate-200 rounded-xl bg-white overflow-hidden"
    >
      {panel.thumbnailUrl && isSafeHttpUrl(panel.thumbnailUrl) && !imgFailed && (
        <div className="w-full h-48 bg-slate-100 overflow-hidden border-b border-slate-100">
          <img
            src={panel.thumbnailUrl}
            alt={panel.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      <div className="p-5 space-y-3">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 leading-snug text-balance">
            {panel.title}
          </h2>
          {panel.subtitle && (
            <p className="text-xs text-slate-500 mt-0.5 capitalize">{panel.subtitle}</p>
          )}
        </div>

        <p className="text-[13.5px] leading-relaxed text-slate-700">{panel.extract}</p>

        {isSafeHttpUrl(panel.url) && (
          <a
            href={panel.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
          >
            Read full article on {panel.source}
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        )}

        {panel.relatedTopics.length > 0 && (
          <div className="pt-3 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-900 mb-2">Related topics</div>
            <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
              {panel.relatedTopics.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => onSearchRelated(topic)}
                  className="text-blue-700 hover:underline text-left cursor-pointer"
                >
                  {topic}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
