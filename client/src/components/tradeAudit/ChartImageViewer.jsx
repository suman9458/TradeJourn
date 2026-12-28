import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize,
  Minimize,
  ChevronLeft,
  ChevronRight,
  X,
  ImageOff
} from 'lucide-react';

const MIN_SCALE = 0.75;
const MAX_SCALE = 3.5;

const ChartImageViewerInner = ({
  charts,
  initialIndex,
  pairLabel,
  onClose
}) => {
  const viewerRef = useRef(null);
  const [index, setIndex] = useState(() => (
    Math.min(Math.max(0, initialIndex), Math.max(0, charts.length - 1))
  ));
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [failedSrc, setFailedSrc] = useState('');

  const dragStartRef = useRef({ x: 0, y: 0, origX: 0, origY: 0 });
  const pinchStartRef = useRef({ dist: 0, scale: 1 });

  const safeIndex = Math.min(index, Math.max(0, charts.length - 1));
  const currentUrl = charts[safeIndex] || charts[0];
  const imgError = Boolean(currentUrl) && failedSrc === currentUrl;

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const goPrev = useCallback(() => {
    if (charts.length <= 1) return;
    setIndex((prev) => (prev - 1 + charts.length) % charts.length);
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setFailedSrc('');
  }, [charts.length]);

  const goNext = useCallback(() => {
    if (charts.length <= 1) return;
    setIndex((prev) => (prev + 1) % charts.length);
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setFailedSrc('');
  }, [charts.length]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setScale((s) => Math.min(MAX_SCALE, Number((s + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setScale((s) => {
          const next = Math.max(MIN_SCALE, Number((s - 0.25).toFixed(2)));
          if (next <= 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoom();
      }
    };

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [onClose, goPrev, goNext, resetZoom]);

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    setScale((prev) => {
      const next = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number((prev + delta).toFixed(2))));
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handlePointerDown = (e) => {
    if (scale <= 1) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!isDragging || scale <= 1) return;
    setOffset({
      x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.y)
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const handleTouchStart = (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartRef.current = { dist: Math.hypot(dx, dy), scale };
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches.length === 2 && pinchStartRef.current.dist > 0) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartRef.current.dist;
      const next = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number((pinchStartRef.current.scale * ratio).toFixed(2))));
      setScale(next);
      if (next <= 1) setOffset({ x: 0, y: 0 });
    }
  };

  const toggleDoubleClick = () => {
    if (scale > 1.05) {
      resetZoom();
    } else {
      setScale(2);
    }
  };

  const toggleFullscreen = () => {
    if (!viewerRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      viewerRef.current.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      ref={viewerRef}
      className="tam-viewer-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${pairLabel || 'Trade'} Chart ${safeIndex + 1} of ${charts.length}`}
      onClick={onClose}
    >
      <div className="tam-viewer-card" onClick={(e) => e.stopPropagation()}>
        <div className="tam-viewer-toolbar">
          <div className="tam-viewer-title-group">
            <span className="tam-viewer-count">
              Chart {safeIndex + 1} of {charts.length}
            </span>
            {pairLabel && <span className="tam-viewer-pair">{pairLabel}</span>}
          </div>

          <div className="tam-viewer-controls">
            <div className="tam-viewer-zoom-pill">
              <button
                type="button"
                className="tam-viewer-ctrl-btn"
                onClick={() => setScale((s) => {
                  const next = Math.max(MIN_SCALE, Number((s - 0.25).toFixed(2)));
                  if (next <= 1) setOffset({ x: 0, y: 0 });
                  return next;
                })}
                disabled={scale <= MIN_SCALE}
                aria-label="Zoom Out"
                title="Zoom Out"
              >
                <ZoomOut size={15} />
              </button>

              <button
                type="button"
                className="tam-viewer-zoom-pct"
                onClick={resetZoom}
                aria-label="Reset Zoom"
                title="Reset Zoom"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>{Math.round(scale * 100)}%</span>
              </button>

              <button
                type="button"
                className="tam-viewer-ctrl-btn"
                onClick={() => setScale((s) => Math.min(MAX_SCALE, Number((s + 0.25).toFixed(2))))}
                disabled={scale >= MAX_SCALE}
                aria-label="Zoom In"
                title="Zoom In"
              >
                <ZoomIn size={15} />
              </button>
            </div>

            <button
              type="button"
              className="tam-viewer-ctrl-btn"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
            </button>

            <button
              type="button"
              className="tam-viewer-ctrl-btn is-close"
              onClick={onClose}
              aria-label="Close chart viewer"
              title="Close (Esc)"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div
          className="tam-viewer-stage"
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onDoubleClick={toggleDoubleClick}
          style={{ cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in' }}
        >
          {charts.length > 1 && (
            <button
              type="button"
              className="tam-viewer-nav prev"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Previous Chart"
              title="Previous Chart"
            >
              <ChevronLeft size={20} />
            </button>
          )}

          {imgError ? (
            <div className="tam-preview-broken">
              <ImageOff size={28} />
              <span>Original chart attachment could not be loaded</span>
            </div>
          ) : (
            <img
              src={currentUrl}
              alt={`${pairLabel || 'Trade'} Chart ${safeIndex + 1}`}
              className="tam-viewer-img"
              draggable={false}
              onLoad={() => setFailedSrc('')}
              onError={() => setFailedSrc(currentUrl)}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`
              }}
            />
          )}

          {charts.length > 1 && (
            <button
              type="button"
              className="tam-viewer-nav next"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Next Chart"
              title="Next Chart"
            >
              <ChevronRight size={20} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const ChartImageViewer = ({
  isOpen,
  charts = [],
  initialIndex = 0,
  pairLabel = '',
  onClose
}) => {
  if (!isOpen || charts.length === 0) return null;

  return (
    <ChartImageViewerInner
      key={`${initialIndex}-${charts.length}`}
      charts={charts}
      initialIndex={initialIndex}
      pairLabel={pairLabel}
      onClose={onClose}
    />
  );
};
