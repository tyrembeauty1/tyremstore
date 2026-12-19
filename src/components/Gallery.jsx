import { useEffect, useRef, useState, useCallback } from 'react';
import { Placeholder } from './bits';

const Icon = ({ d }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;

function Lightbox({ images, start, onClose }) {
  const [i, setI] = useState(start), [zoom, setZoom] = useState(false), [pos, setPos] = useState({ x: 50, y: 50 });
  const ref = useRef(null);
  const go = useCallback((d) => { setZoom(false); setI((n) => (n + d + images.length) % images.length); }, [images.length]);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
    window.addEventListener('keydown', k); document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [go, onClose]);
  const fullscreen = () => { const el = ref.current; if (document.fullscreenElement) document.exitFullscreen(); else el?.requestFullscreen?.(); };
  const move = (e) => { if (!zoom) return; const r = e.currentTarget.getBoundingClientRect(); const p = e.touches?.[0] || e; setPos({ x: ((p.clientX - r.left) / r.width) * 100, y: ((p.clientY - r.top) / r.height) * 100 }); };
  const im = images[i];
  return (
    <div className="lightbox" ref={ref} role="dialog" aria-modal="true" aria-label="Image viewer">
      <div className="lb-top"><span>{i + 1} / {images.length}</span>
        <span><button className="icon-btn" onClick={() => setZoom((z) => !z)} aria-label={zoom ? 'Zoom out' : 'Zoom in'}><Icon d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3M8 11h6M11 8v6" /></button>
          <button className="icon-btn" onClick={fullscreen} aria-label="Toggle full screen"><Icon d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></button>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon d="M6 6l12 12M18 6 6 18" /></button></span></div>
      <div className="lb-stage" onMouseMove={move} onTouchMove={move}>
        <img src={im.url} alt={im.alt || ''} className={zoom ? 'zoomed' : ''} onClick={() => setZoom((z) => !z)} style={zoom ? { transform: 'scale(2.4)', transformOrigin: `${pos.x}% ${pos.y}%` } : undefined} draggable="false" />
        {images.length > 1 && <><button className="lb-nav prev" onClick={() => go(-1)} aria-label="Previous image">‹</button><button className="lb-nav next" onClick={() => go(1)} aria-label="Next image">›</button></>}
      </div>
    </div>
  );
}

/** Swipeable (scroll-snap) gallery with thumbnails, zoom and full-screen viewing. Resets when the shade changes (key it). */
export default function Gallery({ images, name }) {
  const track = useRef(null);
  const [idx, setIdx] = useState(0), [open, setOpen] = useState(false);
  const onScroll = () => { const t = track.current; if (t) setIdx(Math.round(t.scrollLeft / t.clientWidth)); };
  const goTo = (n) => { const t = track.current; if (t) t.scrollTo({ left: n * t.clientWidth, behavior: 'smooth' }); setIdx(n); };
  useEffect(() => { const t = track.current; if (t) t.scrollTo({ left: 0 }); setIdx(0); }, [images]);
  if (!images.length) return <div className="gallery"><div className="g-track"><div className="g-slide" style={{ cursor: 'default' }}><Placeholder label={`${name} — photos coming soon`} /></div></div></div>;
  return (
    <div className="gallery">
      <div className="g-track" ref={track} onScroll={onScroll} tabIndex={0} aria-label={`${name} images`}>
        {images.map((im, n) => (
          <button className="g-slide" key={im.id} onClick={() => setOpen(true)} aria-label={`Open image ${n + 1} of ${images.length} full screen`}>
            <img src={im.thumb_url && n > 0 ? im.url : im.url} srcSet={im.thumb_url ? `${im.thumb_url} 480w, ${im.url} 1600w` : undefined} sizes="(max-width:860px) 100vw, 50vw" alt={im.alt || `${name} — photo ${n + 1}`} loading={n === 0 ? 'eager' : 'lazy'} decoding="async" />
          </button>
        ))}
      </div>
      {images.length > 1 && <>
        <button className="g-btn prev" onClick={() => goTo(Math.max(idx - 1, 0))} aria-label="Previous image">‹</button>
        <button className="g-btn next" onClick={() => goTo(Math.min(idx + 1, images.length - 1))} aria-label="Next image">›</button>
        <span className="g-count">{idx + 1} / {images.length}</span>
        <div className="g-thumbs">{images.map((im, n) => <button key={im.id} className={`g-thumb${n === idx ? ' on' : ''}`} onClick={() => goTo(n)} aria-label={`Show image ${n + 1}`} aria-current={n === idx}><img src={im.thumb_url || im.url} alt="" loading="lazy" decoding="async" /></button>)}</div></>}
      {open && <Lightbox images={images} start={idx} onClose={() => setOpen(false)} />}
    </div>
  );
}
