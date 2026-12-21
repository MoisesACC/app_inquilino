import React from 'react';

const DISPLACEMENT_MAP_SVG =
  "data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22420%22%20height%3D%2272%22%20viewBox%3D%220%200%20420%2072%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22Y%22%20x1%3D%220%22%20x2%3D%220%22%20y1%3D%228%25%22%20y2%3D%2292%25%22%3E%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%230F0%22%2F%3E%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%23000%22%2F%3E%3C%2FlinearGradient%3E%3ClinearGradient%20id%3D%22X%22%20x1%3D%224%25%22%20x2%3D%2296%25%22%20y1%3D%220%22%20y2%3D%220%22%3E%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%23F00%22%2F%3E%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%23000%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Crect%20width%3D%22420%22%20height%3D%2272%22%20fill%3D%22%23808080%22%2F%3E%3Cg%20filter%3D%22blur(2px)%22%3E%3Crect%20width%3D%22420%22%20height%3D%2272%22%20fill%3D%22%23000080%22%2F%3E%3Crect%20width%3D%22420%22%20height%3D%2272%22%20fill%3D%22url(%23Y)%22%20style%3D%22mix-blend-mode%3Ascreen%22%2F%3E%3Crect%20width%3D%22420%22%20height%3D%2272%22%20fill%3D%22url(%23X)%22%20style%3D%22mix-blend-mode%3Ascreen%22%2F%3E%3Crect%20x%3D%226%22%20y%3D%226%22%20width%3D%22408%22%20height%3D%2260%22%20rx%3D%2224%22%20ry%3D%2224%22%20fill%3D%22%23808080%22%20filter%3D%22blur(6px)%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E";

/**
 * Filtro SVG de refraccion Liquid Glass (atributos SVG estandar en ingles).
 * Se aplica de forma progresiva en navegadores Chromium; Safari iOS utiliza
 * -webkit-backdrop-filter + reflejos especulares CSS para maxima fluidez.
 */
export const LiquidGlassFilter: React.FC = () => (
  <svg
    width="0"
    height="0"
    style={{ position: 'absolute', pointerEvents: 'none' }}
    aria-hidden="true"
  >
    <defs>
      <filter
        id="lg-filter"
        x="0"
        y="0"
        width="100%"
        height="100%"
        colorInterpolationFilters="sRGB"
      >
        <feImage
          x="0"
          y="0"
          width="420"
          height="72"
          preserveAspectRatio="none"
          href={DISPLACEMENT_MAP_SVG}
          result="displacementMap"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="displacementMap"
          scale="18"
          xChannelSelector="R"
          yChannelSelector="G"
          result="displacedR"
        />
        <feColorMatrix
          in="displacedR"
          type="matrix"
          result="channelR"
          values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="displacementMap"
          scale="15"
          xChannelSelector="R"
          yChannelSelector="G"
          result="displacedG"
        />
        <feColorMatrix
          in="displacedG"
          type="matrix"
          result="channelG"
          values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="displacementMap"
          scale="12"
          xChannelSelector="R"
          yChannelSelector="G"
          result="displacedB"
        />
        <feColorMatrix
          in="displacedB"
          type="matrix"
          result="channelB"
          values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
        />
        <feBlend in="channelR" in2="channelG" mode="screen" result="rg" />
        <feBlend in="rg" in2="channelB" mode="screen" />
      </filter>
    </defs>
  </svg>
);
