import React from 'react';
import { ArrowLeft, Sun, Moon } from 'lucide-react';

/**
 * Split-screen atmospheric midnight-emerald artwork panel for Authentication pages.
 * Renders the 45% desktop hero artwork and a compact mobile banner without distortion,
 * preserving the original TradeJourn logo asset (/logo.png).
 */
export const AuthArtworkPanel = ({ activeTheme, onToggleTheme, onNavigate }) => {
  const handleHomeClick = (e) => {
    if (!onNavigate) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate('/');
  };

  return (
    <>
      {/* Desktop / Large Tablet Left 45% Atmospheric Panel */}
      <aside className="auth-artwork-panel" aria-hidden="false">
        {/* Bespoke Atmospheric Emerald Night Sky, Circular Moon, Candlesticks & Lake SVG */}
        <svg
          className="auth-artwork-svg"
          viewBox="0 0 720 1000"
          preserveAspectRatio="xMidYMax slice"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            {/* Sky background depth */}
            <linearGradient id="tjSkyGrad" x1="0" y1="0" x2="0.15" y2="1">
              <stop offset="0%" stopColor="#06232A" />
              <stop offset="38%" stopColor="#082E35" />
              <stop offset="68%" stopColor="#0D484A" />
              <stop offset="100%" stopColor="#0A343B" />
            </linearGradient>

            {/* Ambient emerald moonlight glow around moon */}
            <radialGradient id="tjMoonHalo" cx="480" cy="410" r="260" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E5FFEB" stopOpacity="0.42" />
              <stop offset="28%" stopColor="#8AF2CF" stopOpacity="0.24" />
              <stop offset="62%" stopColor="#48A790" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#0A343B" stopOpacity="0" />
            </radialGradient>

            {/* Crisp circular moon body gradient */}
            <radialGradient id="tjMoonBody" cx="465" cy="395" r="78" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="52%" stopColor="#E5FFEB" />
              <stop offset="100%" stopColor="#8AF2CF" />
            </radialGradient>

            {/* Distant mist glow along lake horizon */}
            <radialGradient id="tjHorizonMist" cx="460" cy="650" r="340" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8AF2CF" stopOpacity="0.19" />
              <stop offset="48%" stopColor="#48A790" stopOpacity="0.11" />
              <stop offset="100%" stopColor="#0A343B" stopOpacity="0" />
            </radialGradient>

            {/* Layered mountain shading */}
            <linearGradient id="tjMtnFar" x1="0" y1="430" x2="0" y2="660" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1A6F69" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#0A343B" stopOpacity="0.92" />
            </linearGradient>

            <linearGradient id="tjMtnMid" x1="0" y1="470" x2="0" y2="675" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#115354" />
              <stop offset="100%" stopColor="#07272E" />
            </linearGradient>

            <linearGradient id="tjMtnNear" x1="0" y1="535" x2="0" y2="690" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0A343B" />
              <stop offset="100%" stopColor="#051B21" />
            </linearGradient>

            {/* Calm night lake gradient */}
            <linearGradient id="tjLakeGrad" x1="0" y1="670" x2="0" y2="1000" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0C4144" />
              <stop offset="32%" stopColor="#082D34" />
              <stop offset="72%" stopColor="#06232A" />
              <stop offset="100%" stopColor="#04181E" />
            </linearGradient>

            {/* Ascending candlestick gradient */}
            <linearGradient id="tjCandleGlow" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#48A790" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#8AF2CF" stopOpacity="0.34" />
            </linearGradient>
          </defs>

          {/* Night sky canvas */}
          <rect width="720" height="1000" fill="url(#tjSkyGrad)" />

          {/* Soft ambient aurora / skylight gradient behind clouds & peaks */}
          <ellipse cx="480" cy="410" rx="330" ry="270" fill="url(#tjMoonHalo)" />

          {/* Subtle glowing stars across upper-mid sky */}
          <g fill="#E5FFEB">
            <circle cx="96" cy="92" r="1.2" opacity="0.45" />
            <circle cx="178" cy="68" r="1" opacity="0.35" />
            <circle cx="294" cy="112" r="1.4" opacity="0.52" />
            <circle cx="386" cy="76" r="1.1" opacity="0.38" />
            <circle cx="468" cy="128" r="1.5" opacity="0.60" />
            <circle cx="564" cy="84" r="1.1" opacity="0.42" />
            <circle cx="642" cy="146" r="1.4" opacity="0.50" />
            <circle cx="614" cy="222" r="1.1" opacity="0.42" />
            <circle cx="536" cy="198" r="1.6" opacity="0.62" />
            <circle cx="412" cy="212" r="1" opacity="0.36" />
            <circle cx="142" cy="196" r="1" opacity="0.32" />
            <circle cx="242" cy="248" r="1.2" opacity="0.38" />
            <circle cx="654" cy="296" r="1.3" opacity="0.48" />
            <circle cx="348" cy="304" r="1.2" opacity="0.44" />
            <circle cx="598" cy="356" r="1" opacity="0.40" />
            <circle cx="114" cy="352" r="1.1" opacity="0.35" />
            <circle cx="212" cy="382" r="1.4" opacity="0.45" />
            <circle cx="678" cy="402" r="1.1" opacity="0.35" />
          </g>

          {/* Subtle 4-point star sparkles */}
          <g fill="#8AF2CF" opacity="0.65">
            <path d="M536 186 L538 196 L548 198 L538 200 L536 210 L534 200 L524 198 L534 196 Z" transform="scale(0.65)" transform-origin="536 198" />
            <path d="M294 102 L296 110 L304 112 L296 114 L294 122 L292 114 L284 112 L292 110 Z" transform="scale(0.55)" transform-origin="294 112" />
            <path d="M642 138 L644 144 L650 146 L644 148 L642 154 L640 148 L634 146 L640 144 Z" transform="scale(0.6)" transform-origin="642 146" />
          </g>

          {/* Subtle ascending trading candlesticks drifting across the night sky */}
          <g className="auth-art-candlesticks" aria-hidden="true">
            {/* Soft trend curve connecting candlesticks */}
            <path
              d="M 88 532 C 185 508, 255 486, 338 446 C 412 410, 495 362, 622 292"
              fill="none"
              stroke="#8AF2CF"
              strokeWidth="1.25"
              strokeDasharray="4 6"
              opacity="0.22"
            />
            {[
              { x: 108, y: 504, h: 24, wt: 14, wb: 12, op: 0.14 },
              { x: 146, y: 492, h: 18, wt: 10, wb: 14, op: 0.16 },
              { x: 184, y: 472, h: 28, wt: 14, wb: 10, op: 0.18 },
              { x: 222, y: 478, h: 15, wt: 10, wb: 13, op: 0.13 },
              { x: 260, y: 452, h: 32, wt: 16, wb: 10, op: 0.21 },
              { x: 298, y: 432, h: 26, wt: 14, wb: 12, op: 0.24 },
              { x: 336, y: 416, h: 30, wt: 16, wb: 11, op: 0.25 },
              { x: 374, y: 422, h: 16, wt: 10, wb: 14, op: 0.15 },
              { x: 412, y: 392, h: 34, wt: 15, wb: 10, op: 0.22 },
              { x: 450, y: 372, h: 26, wt: 12, wb: 10, op: 0.20 },
              { x: 534, y: 332, h: 28, wt: 14, wb: 10, op: 0.22 },
              { x: 572, y: 308, h: 36, wt: 16, wb: 12, op: 0.26 },
              { x: 610, y: 286, h: 26, wt: 14, wb: 10, op: 0.24 },
            ].map((c, idx) => (
              <g key={idx} opacity={c.op}>
                <line
                  x1={c.x}
                  y1={c.y - c.wt}
                  x2={c.x}
                  y2={c.y + c.h + c.wb}
                  stroke="#8AF2CF"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <rect
                  x={c.x - 5.5}
                  y={c.y}
                  width="11"
                  height={c.h}
                  rx="2.5"
                  fill="url(#tjCandleGlow)"
                  stroke="#8AF2CF"
                  strokeWidth="0.8"
                  strokeOpacity="0.45"
                />
              </g>
            ))}
          </g>

          {/* Large circular glowing pale mint Moon */}
          <circle cx="480" cy="410" r="96" fill="#48A790" opacity="0.16" />
          <circle cx="480" cy="410" r="74" fill="#8AF2CF" opacity="0.18" />
          <circle cx="480" cy="410" r="56" fill="url(#tjMoonBody)" />
          {/* Subtle lunar texture craters */}
          <g fill="#48A790" opacity="0.13">
            <circle cx="464" cy="396" r="9" />
            <circle cx="497" cy="424" r="6" />
            <circle cx="466" cy="432" r="4.5" />
          </g>

          {/* Horizon mist behind far mountain ridge */}
          <ellipse cx="460" cy="640" rx="360" ry="110" fill="url(#tjHorizonMist)" />

          {/* Far Mountain Layer */}
          <path
            d="M -20 675 L 75 565 L 155 605 L 245 485 L 348 565 L 430 502 L 520 558 L 620 456 L 740 568 L 740 690 L -20 690 Z"
            fill="url(#tjMtnFar)"
          />
          {/* Subtle moonlight rim highlight on far peaks */}
          <path
            d="M 245 485 L 348 565 M 430 502 L 520 558 M 620 456 L 520 558"
            fill="none"
            stroke="#8AF2CF"
            strokeWidth="1.2"
            opacity="0.22"
          />

          {/* Mid-Ground Alpine Ridge */}
          <path
            d="M -20 685 L 45 600 L 118 632 L 198 538 L 285 620 L 382 548 L 478 628 L 575 535 L 668 605 L 740 562 L 740 690 L -20 690 Z"
            fill="url(#tjMtnMid)"
          />
          <path
            d="M 198 538 L 285 620 M 382 548 L 478 628 M 575 535 L 478 628"
            fill="none"
            stroke="#48A790"
            strokeWidth="1.4"
            opacity="0.34"
          />

          {/* Near Mountain Flanks framing the mountain lake */}
          <path
            d="M -20 688 L 64 590 L 158 652 L 244 614 L 336 672 L 452 672 L 548 632 L 635 588 L 740 644 L 740 692 L -20 692 Z"
            fill="url(#tjMtnNear)"
          />

          {/* Delicate valley mist along shoreline */}
          <ellipse cx="360" cy="674" rx="390" ry="22" fill="#8AF2CF" opacity="0.11" />

          {/* Dark Pine Forest Silhouettes along left and right shorelines */}
          <g fill="#04191F">
            {/* Left pine cluster */}
            <path d="M 12 686 L 26 628 L 40 686 Z" />
            <path d="M 30 686 L 47 616 L 64 686 Z" />
            <path d="M 54 686 L 69 634 L 84 686 Z" />
            <path d="M 74 686 L 92 610 L 110 686 Z" />
            <path d="M 98 686 L 113 640 L 128 686 Z" />
            <path d="M 118 686 L 136 624 L 154 686 Z" />
            <path d="M 142 686 L 155 648 L 168 686 Z" />
            <path d="M 162 686 L 178 638 L 194 686 Z" />
            <path d="M 186 686 L 198 656 L 210 686 Z" />

            {/* Center subtle distant shore pines */}
            <path d="M 272 686 L 281 660 L 290 686 Z" opacity="0.82" />
            <path d="M 288 686 L 299 652 L 310 686 Z" opacity="0.82" />
            <path d="M 305 686 L 314 664 L 323 686 Z" opacity="0.78" />

            {/* Right pine cluster */}
            <path d="M 548 686 L 560 650 L 572 686 Z" />
            <path d="M 564 686 L 578 636 L 592 686 Z" />
            <path d="M 584 686 L 601 616 L 618 686 Z" />
            <path d="M 608 686 L 624 634 L 640 686 Z" />
            <path d="M 628 686 L 646 608 L 664 686 Z" />
            <path d="M 652 686 L 668 628 L 684 686 Z" />
            <path d="M 672 686 L 690 618 L 708 686 Z" />
            <path d="M 696 686 L 712 638 L 728 686 Z" />
          </g>

          {/* Calm Midnight Lake Surface */}
          <rect x="0" y="684" width="720" height="316" fill="url(#tjLakeGrad)" />

          {/* Reflected mountain shadows in lake */}
          <g fill="#051C22" opacity="0.45">
            <path d="M -20 684 L 64 780 L 158 722 L 244 756 L 336 696 L 452 696 L 548 738 L 635 782 L 740 726 L 740 684 Z" />
          </g>

          {/* Horizontal water shimmer line */}
          <line x1="0" y1="684.5" x2="720" y2="684.5" stroke="#8AF2CF" strokeWidth="1" opacity="0.24" />

          {/* Calm moonlight reflection column directly below moon (cx = 480) */}
          <g fill="#E5FFEB">
            <rect x="424" y="692" width="112" height="3.2" rx="1.6" opacity="0.58" />
            <rect x="436" y="704" width="88" height="2.8" rx="1.4" opacity="0.50" />
            <rect x="444" y="717" width="72" height="2.8" rx="1.4" opacity="0.45" />
            <rect x="432" y="732" width="96" height="2.6" rx="1.3" opacity="0.38" />
            <rect x="450" y="748" width="60" height="2.5" rx="1.25" opacity="0.34" />
            <rect x="440" y="766" width="80" height="2.4" rx="1.2" opacity="0.28" />
            <rect x="456" y="786" width="48" height="2.2" rx="1.1" opacity="0.24" />
            <rect x="446" y="808" width="68" height="2" rx="1" opacity="0.20" />
            <rect x="460" y="832" width="40" height="2" rx="1" opacity="0.17" />
            <rect x="452" y="858" width="56" height="1.8" rx="0.9" opacity="0.14" />
            <rect x="464" y="886" width="32" height="1.6" rx="0.8" opacity="0.11" />
            <rect x="458" y="916" width="44" height="1.5" rx="0.75" opacity="0.08" />
          </g>

          {/* Secondary subtle mint water ripples */}
          <g fill="#8AF2CF" opacity="0.18">
            <rect x="112" y="712" width="64" height="1.5" rx="0.75" />
            <rect x="180" y="744" width="92" height="1.5" rx="0.75" />
            <rect x="82" y="796" width="78" height="1.4" rx="0.7" />
            <rect x="572" y="728" width="68" height="1.5" rx="0.75" />
            <rect x="268" y="822" width="84" height="1.3" rx="0.65" />
            <rect x="546" y="804" width="76" height="1.4" rx="0.7" />
          </g>
        </svg>

        {/* Top-left Original TradeJourn Branding & Upper-Half Headline */}
        <div className="auth-artwork-overlay">
          <a
            href="/"
            onClick={handleHomeClick}
            className="auth-art-brand-link"
            aria-label="TradeJourn Home"
          >
            <img src="/logo.png" alt="TradeJourn" className="auth-art-logo-img" />
            <span className="auth-art-brand-name">TradeJourn</span>
          </a>

          <div className="auth-art-headline-wrap">
            <h2 className="auth-art-headline">
              Every trade
              <span className="auth-art-headline-accent">tells a story.</span>
            </h2>
          </div>
        </div>
      </aside>

      {/* Compact Mobile Top Artwork Banner (110-150px) */}
      <div className="auth-mobile-banner">
        <svg
          className="auth-mobile-banner-svg"
          viewBox="0 0 640 160"
          preserveAspectRatio="xMaxYMid slice"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="tjMobSky" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#06232A" />
              <stop offset="55%" stopColor="#0A343B" />
              <stop offset="100%" stopColor="#116362" />
            </linearGradient>
            <radialGradient id="tjMobMoon" cx="385" cy="56" r="34" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="60%" stopColor="#E5FFEB" />
              <stop offset="100%" stopColor="#8AF2CF" />
            </radialGradient>
          </defs>
          <rect width="640" height="160" fill="url(#tjMobSky)" />
          <circle cx="385" cy="56" r="52" fill="#48A790" opacity="0.22" />
          <circle cx="385" cy="56" r="22" fill="url(#tjMobMoon)" />
          <g fill="#E5FFEB" opacity="0.55">
            <circle cx="242" cy="36" r="1.2" />
            <circle cx="290" cy="48" r="1" />
            <circle cx="332" cy="26" r="1.3" />
            <circle cx="448" cy="42" r="1" />
            <circle cx="512" cy="30" r="1.2" />
          </g>
          {/* Subtle ascending candlesticks */}
          <g opacity="0.25" stroke="#8AF2CF" fill="#48A790">
            <line x1="278" y1="88" x2="278" y2="118" strokeWidth="1.2" />
            <rect x="274" y="95" width="8" height="14" rx="1.5" />
            <line x1="304" y1="74" x2="304" y2="108" strokeWidth="1.2" />
            <rect x="300" y="82" width="8" height="16" rx="1.5" />
            <line x1="330" y1="58" x2="330" y2="96" strokeWidth="1.2" />
            <rect x="326" y="68" width="8" height="18" rx="1.5" />
          </g>
          {/* Silhouetted mountain ridge & lake shimmer */}
          <path d="M 0 160 L 140 120 L 245 142 L 350 105 L 445 135 L 545 96 L 640 128 L 640 160 Z" fill="#07272E" opacity="0.9" />
          <path d="M 0 160 L 95 132 L 195 148 L 315 124 L 410 144 L 520 122 L 640 142 L 640 160 Z" fill="#04191F" />
          <rect x="365" y="148" width="40" height="2" rx="1" fill="#E5FFEB" opacity="0.45" />
          <rect x="372" y="153" width="26" height="1.5" rx="0.75" fill="#8AF2CF" opacity="0.3" />
        </svg>

        <div className="auth-mobile-banner-inner">
          <a href="/" onClick={handleHomeClick} className="auth-art-brand-link">
            <img src="/logo.png" alt="TradeJourn" className="auth-art-logo-img mobile" />
            <span className="auth-art-brand-name mobile">TradeJourn</span>
          </a>

          <div className="auth-mobile-banner-actions">
            {onNavigate && (
              <a
                href="/"
                onClick={handleHomeClick}
                className="auth-banner-icon-btn"
                aria-label="Back to Home"
              >
                <ArrowLeft size={16} />
                <span>Home</span>
              </a>
            )}
            <button
              type="button"
              className="auth-banner-circle-btn"
              onClick={handleToggleThemeSafe(onToggleTheme)}
              title={activeTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle color theme"
            >
              {activeTheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

function handleToggleThemeSafe(fn) {
  return typeof fn === 'function' ? fn : undefined;
}
