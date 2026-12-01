import React from 'react';
import logoImg from '../assets/images/mindgrove-logo.png';

interface MindgroveLogoHeroProps {
  size?: 'lg' | 'sm';
  showTaglineBadge?: boolean;
}

export const MindgroveLogoHero: React.FC<MindgroveLogoHeroProps> = ({
  size = 'lg',
  showTaglineBadge = false,
}) => {
  const isLarge = size === 'lg';

  return (
    <div
      className={`relative mx-auto flex items-center justify-center select-none ${
        isLarge ? 'h-[320px] w-[320px] sm:h-[390px] sm:w-[390px]' : 'h-10 w-10'
      }`}
    >
      {/* Ambient radial halo */}
      {isLarge && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 rounded-full opacity-80 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(69,221,245,0.22) 0%, rgba(168,85,247,0.28) 42%, rgba(9,6,17,0) 76%)',
          }}
        />
      )}

      {/* Official Mindgrove Logo layered seamlessly into dark-purple glass */}
      <div
        className={`relative overflow-hidden rounded-full ${
          isLarge
            ? 'animate-mindgrove-breathe h-[240px] w-[240px] border border-[#C084FC]/30 bg-[#171126] shadow-[0_0_55px_rgba(168,85,247,0.28)] sm:h-[285px] sm:w-[285px]'
            : 'h-10 w-10 border border-[#C084FC]/35 bg-[#171126]'
        }`}
      >
        <img
          src={logoImg}
          alt="Mindgrove official brain-tree emblem"
          className="h-full w-full scale-[1.08] object-cover brightness-[0.94] contrast-[1.08]"
        />
        {/* Soft obsidian vignette so the light studio edge blends naturally into #090611 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(69,221,245,0.06) 28%, rgba(33,24,49,0.42) 66%, rgba(9,6,17,0.92) 96%)',
          }}
        />
      </div>

      {/* Layered SVG brain-tree neural pulses originating from the central chip */}
      {isLarge && (
        <svg
          viewBox="0 0 400 400"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="mgWaveCyanBlue" x1="50%" y1="50%" x2="10%" y2="10%">
              <stop offset="0%" stopColor="#45DDF5" />
              <stop offset="55%" stopColor="#4F8CFF" />
              <stop offset="100%" stopColor="#A855F7" />
            </linearGradient>
            <linearGradient id="mgWaveVioletPink" x1="50%" y1="50%" x2="90%" y2="20%">
              <stop offset="0%" stopColor="#45DDF5" />
              <stop offset="50%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#E879F9" />
            </linearGradient>
            <filter id="mgNeonGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle static guide brain-tree silhouettes */}
          <g fill="none" stroke="rgba(192,132,252,0.22)" strokeWidth="1.35" strokeLinecap="round">
            <path d="M 200 202 C 180 185, 148 166, 128 134 C 115 112, 122 86, 144 74" />
            <path d="M 200 202 C 186 172, 182 135, 190 98 C 194 78, 184 62, 174 52" />
            <path d="M 200 202 C 216 170, 224 134, 214 96 C 209 76, 224 58, 240 54" />
            <path d="M 200 202 C 222 184, 254 166, 274 132 C 288 108, 278 82, 256 72" />
            <path d="M 200 202 C 166 206, 126 196, 98 172 C 80 156, 78 132, 90 112" />
            <path d="M 200 202 C 234 206, 276 194, 304 170 C 322 154, 322 128, 308 108" />
            <path d="M 200 202 C 184 238, 162 272, 128 308 C 110 326, 92 332, 78 336" />
            <path d="M 200 202 C 200 246, 198 286, 192 330 C 188 348, 178 358, 168 364" />
            <path d="M 200 202 C 216 238, 238 274, 272 308 C 292 326, 310 332, 324 336" />
          </g>

          {/* Animated energy pulses radiating outward from the central chip */}
          <g fill="none" strokeLinecap="round" filter="url(#mgNeonGlow)">
            <path
              d="M 200 202 C 180 185, 148 166, 128 134 C 115 112, 122 86, 144 74"
              stroke="url(#mgWaveCyanBlue)"
              strokeWidth="2.4"
              className="animate-mindgrove-flow"
            />
            <path
              d="M 200 202 C 222 184, 254 166, 274 132 C 288 108, 278 82, 256 72"
              stroke="url(#mgWaveVioletPink)"
              strokeWidth="2.4"
              className="animate-mindgrove-flow"
            />
            <path
              d="M 200 202 C 186 172, 182 135, 190 98 C 194 78, 184 62, 174 52"
              stroke="#45DDF5"
              strokeWidth="2.1"
              className="animate-mindgrove-flow-delayed-1"
            />
            <path
              d="M 200 202 C 216 170, 224 134, 214 96 C 209 76, 224 58, 240 54"
              stroke="#C084FC"
              strokeWidth="2.1"
              className="animate-mindgrove-flow-delayed-1"
            />
            <path
              d="M 200 202 C 166 206, 126 196, 98 172 C 80 156, 78 132, 90 112"
              stroke="#4F8CFF"
              strokeWidth="2.2"
              className="animate-mindgrove-flow-delayed-2"
            />
            <path
              d="M 200 202 C 234 206, 276 194, 304 170 C 322 154, 322 128, 308 108"
              stroke="#E879F9"
              strokeWidth="2.2"
              className="animate-mindgrove-flow-delayed-2"
            />
            <path
              d="M 200 202 C 184 238, 162 272, 128 308 C 110 326, 92 332, 78 336"
              stroke="#45DDF5"
              strokeWidth="2.1"
              className="animate-mindgrove-flow-delayed-1"
            />
            <path
              d="M 200 202 C 216 238, 238 274, 272 308 C 292 326, 310 332, 324 336"
              stroke="#A855F7"
              strokeWidth="2.1"
              className="animate-mindgrove-flow-delayed-2"
            />
          </g>

          {/* Central AI Chip Core pulse */}
          <g className="animate-mindgrove-chip">
            <rect
              x="185"
              y="187"
              width="30"
              height="30"
              rx="7"
              fill="rgba(23,17,38,0.68)"
              stroke="#45DDF5"
              strokeWidth="1.6"
            />
            <circle cx="200" cy="202" r="5" fill="#45DDF5" />
          </g>
        </svg>
      )}

      {showTaglineBadge && isLarge && (
        <div className="mg-glass absolute -bottom-1 rounded-full px-4 py-1.5 text-xs font-medium tracking-wide text-[#45DDF5]">
          Central AI Chip · Living Brain-Tree Network
        </div>
      )}
    </div>
  );
};
