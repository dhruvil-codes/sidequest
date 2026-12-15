export function HeroBackdropSvg() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1120 540"
      preserveAspectRatio="xMidYMid slice"
      className="sq-backdrop-svg"
    >
      {/* Calm flat muted Frost-slate mineral ground (no sky gradient, no clouds, no sun) */}
      <rect x="0" y="0" width="1120" height="540" className="sq-mtn-ground" />

      {/* Distant architectural alpine horizon ridges */}
      <path
        d="M-20 330 L96 205 L218 264 L348 188 L478 292 L624 256 L762 198 L896 254 L1034 176 L1140 242 L1140 540 L-20 540 Z"
        className="sq-mtn-distant"
      />
      <path
        d="M96 205 L154 258 L218 264 L278 238 L348 188 L412 272 L478 292 L96 314 Z"
        className="sq-mtn-distant-shade"
      />
      <path
        d="M762 198 L830 258 L896 254 L968 220 L1034 176 L1088 256 L1140 242 L1140 340 L762 320 Z"
        className="sq-mtn-distant-shade"
      />

      {/* Left sculpted alpine massif framing the floating window */}
      <g>
        <polygon points="-24,386 58,236 146,126 232,216 334,340 -24,412" className="sq-mtn-peak-mid" />
        {/* Sunlit Frost-white facets */}
        <polygon points="146,126 78,242 128,274 158,216 182,232 146,126" className="sq-mtn-peak-light" />
        <polygon points="58,236 0,322 58,342 88,284" className="sq-mtn-peak-light" />
        <polygon points="146,126 182,232 238,260 214,204" className="sq-mtn-peak-light" />
        {/* Cool mineral slate crag shadows */}
        <polygon points="146,126 158,216 128,274 196,342 254,334 214,204 182,232" className="sq-mtn-peak-shade" />
        <polygon points="58,236 88,284 58,342 120,356 128,274 78,242" className="sq-mtn-peak-deep" />
        <polygon points="232,216 274,296 346,368 254,356 214,254" className="sq-mtn-peak-shade" />
        {/* Delicate contour ridge strokes */}
        <path d="M-24 386 L58 236 L146 126 L232 216 L334 340" className="sq-mtn-ridge-line" />
        <path d="M146 126 L158 216 L128 274 L196 342" className="sq-mtn-ridge-line" />
      </g>

      {/* Right sculpted alpine massif framing the floating window */}
      <g>
        <polygon points="782,348 906,214 994,116 1076,204 1144,274 1144,414 782,402" className="sq-mtn-peak-mid" />
        {/* Sunlit Frost-white facets */}
        <polygon points="994,116 918,228 964,260 1004,204 1028,226 994,116" className="sq-mtn-peak-light" />
        <polygon points="906,214 844,302 902,324 934,266" className="sq-mtn-peak-light" />
        <polygon points="1076,204 1034,264 1086,302 1130,268" className="sq-mtn-peak-light" />
        {/* Cool mineral slate crag shadows */}
        <polygon points="994,116 1004,204 964,260 1034,344 1086,332 1054,228 1028,226" className="sq-mtn-peak-shade" />
        <polygon points="906,214 934,266 902,324 970,346 964,260 918,228" className="sq-mtn-peak-deep" />
        <polygon points="1076,204 1130,268 1144,354 1068,350 1034,264" className="sq-mtn-peak-shade" />
        {/* Delicate contour ridge strokes */}
        <path d="M782 348 L906 214 L994 116 L1076 204 L1144 274" className="sq-mtn-ridge-line" />
        <path d="M994 116 L1004 204 L964 260 L1034 344" className="sq-mtn-ridge-line" />
      </g>

      {/* Midground mineral-sage rolling alpine slopes */}
      <path
        d="M-20 348 Q138 310 300 358 T658 394 T972 336 Q1062 318 1140 342 L1140 540 L-20 540 Z"
        className="sq-mtn-slope-far"
      />
      <path
        d="M-20 384 Q165 340 358 404 Q525 454 714 408 Q902 358 1140 378 L1140 540 L-20 540 Z"
        className="sq-mtn-slope-mid"
      />
      <path
        d="M-20 400 Q148 358 326 414 Q212 432 64 442 L-20 448 Z"
        className="sq-mtn-slope-highlight"
      />
      <path
        d="M782 400 Q945 346 1140 380 L1140 434 Q980 410 832 428 Z"
        className="sq-mtn-slope-highlight"
      />

      {/* Foreground frost-pine sweeping ridges */}
      <path
        d="M-20 446 Q195 400 432 470 Q680 518 920 440 Q1038 406 1140 432 L1140 540 L-20 540 Z"
        className="sq-mtn-slope-near"
      />

      {/* Subtle, fine-grained evergreen ridgeline silhouettes along lower flanks */}
      <path
        d="M0 540 L0 494 L8 506 L16 482 L25 504 L34 474 L43 500 L52 486 L61 508 L70 478 L80 506 L90 490 L100 514 L110 496 L122 520 L134 504 L146 526 L162 514 L178 534 L196 540 Z"
        className="sq-mtn-pine"
      />
      <path
        d="M926 540 L942 522 L956 532 L968 508 L980 524 L992 496 L1004 516 L1016 482 L1028 510 L1040 488 L1052 514 L1064 476 L1076 504 L1088 486 L1100 510 L1112 490 L1120 506 L1120 540 Z"
        className="sq-mtn-pine"
      />
    </svg>
  );
}
