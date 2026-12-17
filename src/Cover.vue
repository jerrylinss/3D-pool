<template>
  <svg class="rack-art" viewBox="0 0 640 392" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="pearl" cx=".37" cy=".22" r=".8">
        <stop stop-color="#fffef4" />
        <stop offset=".42" stop-color="#f9f4dc" />
        <stop offset=".77" stop-color="#a7a798" />
        <stop offset=".93" stop-color="#476156" />
        <stop offset="1" stop-color="#8aab93" />
      </radialGradient>
      <radialGradient id="black" cx=".36" cy=".21" r=".82">
        <stop stop-color="#42505e" />
        <stop offset=".38" stop-color="#101a23" />
        <stop offset=".7" stop-color="#03070e" />
        <stop offset=".93" stop-color="#08161b" />
        <stop offset="1" stop-color="#275656" />
      </radialGradient>
      <radialGradient id="amber" cx=".33" cy=".2" r=".84">
        <stop stop-color="#ffec8d" />
        <stop offset=".42" stop-color="#ffbb2c" />
        <stop offset=".76" stop-color="#d47306" />
        <stop offset=".95" stop-color="#753607" />
        <stop offset="1" stop-color="#917639" />
      </radialGradient>
      <radialGradient id="scarlet" cx=".33" cy=".2" r=".85">
        <stop stop-color="#ff8e69" />
        <stop offset=".42" stop-color="#e83224" />
        <stop offset=".76" stop-color="#8e1014" />
        <stop offset=".95" stop-color="#421214" />
        <stop offset="1" stop-color="#745240" />
      </radialGradient>
      <linearGradient id="maple" x2="0" y2="1">
        <stop stop-color="#ad6e37" />
        <stop offset=".33" stop-color="#ffe8b7" />
        <stop offset=".65" stop-color="#dfa668" />
        <stop offset="1" stop-color="#724322" />
      </linearGradient>
      <linearGradient id="light" x2="0.85" y2=".35">
        <stop stop-color="white" stop-opacity=".24" />
        <stop offset=".6" stop-color="#fff" stop-opacity=".87" />
        <stop offset="1" stop-color="#fff" stop-opacity=".14" />
      </linearGradient>
      <filter id="blur" x="-70%" y="-90%" width="240%" height="280%">
        <feGaussianBlur stdDeviation="14" />
      </filter>
      <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="1.3" />
      </filter>
      <g id="reflection">
        <path
          d="M-92 24Q-114 -36 -60 -79Q-23 -109 25 -93Q-68 -93 -92 24"
          fill="url(#light)"
          opacity=".76"
        />
        <path
          d="M-70 -54Q-51 -79 -25 -81L-31 -68Q-53 -64 -72 -42Z M-19 -82Q-5 -84 10 -82L4 -71L-24 -69Z"
          fill="#fff"
          opacity=".83"
          filter="url(#soft)"
        />
        <path d="M30 -73Q78 -59 88 -14Q76 -45 21 -62Z" fill="url(#light)" opacity=".57" />
        <path
          d="M-93 12Q-65 -20 -42 -18T14 -19Q66 -30 96 9Q73 -20 14 -12Q-53 -10 -93 12"
          fill="#fae8c7"
          opacity=".09"
        />
        <path
          d="M-75 58Q-8 113 67 67Q8 130 -75 58"
          fill="#3eada9"
          opacity=".14"
          filter="url(#soft)"
        />
        <circle cx="-73" cy="-28" r="3.7" fill="#ffdfac" />
        <circle cx="-79" cy="-23" r="2" fill="white" />
      </g>
      <g id="cast" fill="#001711">
        <ellipse cx="27" cy="88" rx="127" ry="31" filter="url(#blur)" opacity=".7" />
        <ellipse cy="94" rx="59" ry="9" filter="url(#soft)" opacity=".82" />
      </g>
      <clipPath id="shell"><circle r="100" /></clipPath>
    </defs>
    <g transform="translate(38 105) rotate(-15)">
      <path d="M-410 -5 L475 10 L475 19 L-410 22Z" fill="#000" opacity=".8" filter="url(#blur)" />
      <path d="M-410 -18 L459 -7 L459 7 L-410 18Z" fill="url(#maple)" />
      <path d="M454 -7H481V7H454Z" fill="url(#pearl)" />
      <path d="M481 -7Q489 -6 489 0T481 7Z" fill="#4d9bba" />
      <path d="M-410 -18 L65 -12 L65 12 L-410 18Z" fill="#100e0b" />
      <path d="M60 -12H65V12H60Z M50 -12H53V12H50Z" fill="url(#maple)" />
    </g>
    <g transform="translate(182 169) scale(.89)">
      <use href="#cast" />
      <circle r="100" fill="url(#scarlet)" />
      <g transform="translate(-23 -6) rotate(-25) scale(.96 1)">
        <circle r="47" fill="url(#pearl)" />
        <text y="28">3</text>
      </g>
      <use href="#reflection" />
    </g>
    <g transform="translate(475 158)">
      <use href="#cast" />
      <circle r="100" fill="url(#pearl)" />
      <g clip-path="url(#shell)">
        <g transform="rotate(26)">
          <path d="M-105 -72Q0 -41 105 -72V61Q0 85 -105 61Z" fill="url(#amber)" />
          <g transform="translate(15 3)">
            <circle r="48" fill="#fff6da" />
            <text y="26">9</text>
            <path d="M-14 33H14" stroke="#20252a" stroke-width="3" />
          </g>
        </g>
      </g>
      <use href="#reflection" />
    </g>
    <g transform="translate(306 228) scale(1.285)">
      <use href="#cast" />
      <circle r="100" fill="url(#black)" />
      <g transform="translate(4 -8) rotate(-17)">
        <circle r="48" fill="url(#pearl)" />
        <text y="28">8</text>
      </g>
      <use href="#reflection" />
    </g>
  </svg>
</template>
<style scoped>
.rack-art {
  width: 100%;
  margin-top: 5%;
  overflow: visible;
  pointer-events: none;
}
text {
  fill: #0b0f16;
  text-anchor: middle;
  font: 900 80px Arial;
}
@media (max-width: 760px) and (orientation: portrait), (max-width: 529px) {
  .rack-art {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    width: auto;
    height: 70%;
    bottom: -3%;
  }
}
</style>
