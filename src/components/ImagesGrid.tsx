import { useEffect, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Image as ImageIcon, X } from 'lucide-react';
import type { ImageSearchResult } from '../engine/metaParser';

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function ImageTile({
  item,
  onSelect,
}: {
  item: ImageSearchResult;
  onSelect: () => void;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group text-left flex flex-col border border-slate-200 rounded-xl overflow-hidden bg-white hover:border-blue-400 transition-colors cursor-pointer"
    >
      <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden flex items-center justify-center">
        {!failed && isSafeHttpUrl(item.thumbnailUrl) ? (
          <img
            src={item.thumbnailUrl}
            alt={item.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-slate-400 p-4 text-center">
            <ImageIcon className="w-6 h-6" aria-hidden="true" />
            <span className="text-[11px] line-clamp-2">{item.title}</span>
          </div>
        )}
      </div>
      <div className="p-2.5">
        <div className="text-xs font-medium text-slate-800 truncate">{item.title}</div>
        <div className="text-[11px] text-slate-500 truncate mt-0.5 tabular-nums">
          {item.domain}
          {item.width > 0 && item.height > 0 ? ` · ${item.width}×${item.height}` : ''}
        </div>
      </div>
    </button>
  );
}

export function ImagesGrid({ images }: { images: ImageSearchResult[] }) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  useEffect(() => {
    if (activeIdx === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setActiveIdx(null);
      if (e.key === 'ArrowRight') {
        setActiveIdx((prev) => (prev === null ? null : (prev + 1) % images.length));
      }
      if (e.key === 'ArrowLeft') {
        setActiveIdx((prev) =>
          prev === null ? null : (prev - 1 + images.length) % images.length
        );
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIdx, images.length]);

  const active = activeIdx !== null ? images[activeIdx] : null;

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {images.map((item, idx) => (
          <ImageTile key={item.id} item={item} onSelect={() => setActiveIdx(idx)} />
        ))}
      </div>

      {active && activeIdx !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Image preview: ${active.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveIdx(null);
          }}
        >
          <div className="relative w-full max-w-4xl bg-white rounded-xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">{active.title}</h2>
                <p className="text-xs text-slate-500 tabular-nums truncate">
                  {active.width > 0 && active.height > 0 ? `${active.width}×${active.height} · ` : ''}
                  {active.license || 'Wikimedia Commons'}
                  {active.author ? ` · ${active.author}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isSafeHttpUrl(active.sourceUrl) && (
                  <a
                    href={active.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg"
                  >
                    Source
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setActiveIdx(null)}
                  aria-label="Close image preview"
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="relative bg-slate-950 flex items-center justify-center max-h-[72vh] min-h-[260px]">
              <img
                src={active.imageUrl}
                alt={active.title}
                referrerPolicy="no-referrer"
                className="max-h-[72vh] max-w-full object-contain"
              />
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveIdx((activeIdx - 1 + images.length) % images.length)}
                    aria-label="Previous image"
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveIdx((activeIdx + 1) % images.length)}
                    aria-label="Next image"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
