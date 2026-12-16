import type { CSSProperties } from 'react';
import { cn } from '@/lib/quartz/utils';

export interface BrandMarkProps {
  variant?: 'lockup' | 'mark';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const LOCKUP_WIDTH: Record<'sm' | 'md' | 'lg', string> = {
  sm: '6.04rem',
  md: '7.55rem',
  lg: '9.06rem',
};

const MARK_SIZE: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-3.5 w-auto',
  md: 'h-4 w-auto',
  lg: 'h-5 w-auto',
};

export function BrandMark({
  variant = 'lockup',
  size = 'md',
  className,
}: BrandMarkProps) {
  if (variant === 'mark') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 135 100"
        fill="currentColor"
        role="img"
        aria-label="sidequest"
        className={cn('inline-block shrink-0 text-current select-none', MARK_SIZE[size], className)}
      >
        <title>sidequest</title>
        <path d="M0 0H42L82 50 42 100H0L40 50Z" />
        <path d="M53 0H95L135 50 95 100H53L93 50Z" />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={cn('sq-holiday inline-block align-middle select-none', className)}
      viewBox="40 46 880 254"
      width="880"
      height="254"
      overflow="hidden"
      fill="#101621"
      role="img"
      aria-label="Sidequest"
      style={{ width: LOCKUP_WIDTH[size], height: 'auto', maxWidth: '100%', verticalAlign: 'middle' }}
    >
      <title>Sidequest</title>
      <style>{`
    @media (hover: hover) and (prefers-reduced-motion: no-preference) {
      .sq-holiday .sq-stage:hover .sq-car { animation: sq-race 1.16s linear backwards; }
      .sq-holiday .sq-stage:hover .sq-wheel { animation: sq-spin 1.16s linear; }
      .sq-holiday .sq-stage:hover .sq-wind { animation: sq-wind .37s linear 3; }
      .sq-holiday .sq-stage:hover .sq-run { animation: sq-run 2.4s linear; }
      .sq-holiday .sq-stage:hover .sq-first { animation: sq-close 1.15s ease-in-out; }
      .sq-holiday .sq-stage:hover .sq-tail { animation: sq-tail 1.24s linear; }
      .sq-holiday .sq-stage:hover .sq-glyph { animation: sq-letter .3s ease-out var(--sq-start) backwards; }
      .sq-holiday .sq-stage:hover .sq-hat { animation: sq-drop .4s cubic-bezier(.2,0,0,1) 2.48s backwards; }
      .sq-holiday .sq-stage:hover .sq-pom { animation: sq-swing .3s cubic-bezier(.2,0,0,1) 2.57s backwards; }
      .sq-holiday .sq-stage:hover .sq-star { animation: sq-glint .45s ease-in-out var(--sq-start) both; }
    }
    @keyframes sq-race {
      0% { opacity: 1; transform: translateX(-403px); animation-timing-function: cubic-bezier(.333,.605,.667,.938); }
      37.93% { transform: translateX(351px); }
      68.97% { transform: translateX(465.48px); animation-timing-function: cubic-bezier(.333,.057,.667,.390); }
      94% { opacity: 1; }
      100% { opacity: 0; transform: translateX(1137px); }
    }
    @keyframes sq-spin { to { transform: rotate(1775deg); } }
    @keyframes sq-wind {
      0% { opacity: 0; transform: translateX(570px); }
      15%, 85% { opacity: .18; }
      100% { opacity: 0; transform: translateX(-570px); }
    }
    @keyframes sq-run {
      0% { transform: translateX(-800px); animation-timing-function: cubic-bezier(.333,.611,.667,.945); }
      18.33% { transform: translateX(42px); }
      33.33% { transform: translateX(156.48px); animation-timing-function: cubic-bezier(.333,.192,.667,1); }
      46.67% { transform: translateX(333px); animation-timing-function: ease-out; }
      50% { transform: translateX(324px); animation-timing-function: ease-in; }
      56.67% { transform: translateX(306px); }
      93.33% { transform: translateX(18px); animation-timing-function: ease-out; }
      100% { transform: translateX(0); }
    }
    @keyframes sq-close {
      0%, 63% { transform: translateX(-17px); }
      100% { transform: translateX(0); }
    }
    @keyframes sq-tail { 0%, 77% { opacity: 1; } 100% { opacity: 0; } }
    @keyframes sq-letter {
      from { opacity: 0; transform: translateY(12px); filter: blur(4px); }
      to { opacity: 1; transform: translateY(0); filter: blur(0); }
    }
    @keyframes sq-drop {
      from { opacity: 0; transform: translate(12px,-32px) rotate(12deg); }
      to { opacity: 1; transform: none; }
    }
    @keyframes sq-swing {
      from { transform: translateY(-56px); }
      to { transform: translateY(0); }
    }
    @keyframes sq-glint {
      0% { opacity: 0; transform: scale(.12); }
      50% { opacity: 1; transform: translateY(-6px) scale(1); }
      100% { opacity: 0; transform: translateY(-13px) scale(.12); }
    }
  `}</style>
      <g className="sq-stage">
        <rect x="40" y="46" width="880" height="254" fill="transparent" pointerEvents="all" />
        <g pointerEvents="none">
          <g className="sq-wind" opacity="0">
            <path d="M-220 115h200l-9 3zM120 127h154l-6 4zM420 96h230l-6 3zM730 124h322l-15 4zM990 104h190l-5 3zM-50 269h174l-9 4zM305 260h320l-7 5zM690 275h230l-8 4z" />
            <path fill="#ee243a" d="M-45 134h230l-6 3zM310 114h200l-10 3zM560 266h220l-9 3zM955 259h238l-6 4z" />
          </g>
          <g className="sq-car" opacity="0">
            <ellipse cx="215" cy="250" rx="214" ry="3" fill="#cfd5df" />
            <path fill="#ee243a" opacity=".48" d="M-95 158H23l-11 3zM-115 163H19l-7 2z" />
            <path opacity=".28" d="M-310 250H400l-28 3zM-90 232H30l-6 3zM-68 222H27l-9 3z" />
            <g transform="translate(0 249) scale(.211) translate(0 -641)">
              <g>
                <path fill="#101724" d="M17 175 L256 176 Q282 178 298 203 L328 247 L397 247 Q408 248 408 264 L402 321 L377 321 L369 265 L337 265 L323 311 L293 311 L313 263 L269 261 L240 307 L202 311 L225 263 L65 271 Z" />
                <path fill="#EE243A" d="M11 176 L98 175 Q153 174 204 194 Q226 203 241 231 Q251 250 249 271 Q246 295 226 307 L48 323 L31 312 Z" />
                <path fill="#FFFFFF" d="M25 211 Q93 207 153 228 Q198 243 248 255 L250 278 Q216 293 174 284 L39 256 Z" />
                <path fill="#B51027" d="M40 257 Q103 270 170 286 Q219 298 244 283 Q236 305 215 311 L49 323 Z" />
                <path fill="#101724" d="M16 176 L31 312 L48 323 L27 180 Z" />
                <path fill="#101724" d="M201 310 L213 333 L247 344 L255 326 L235 306 Z" />
                <path fill="#101724" d="M321 260 L345 260 L354 325 L334 330 L318 309 L294 310 Z" />
              </g>
              <g>
                <path fill="#101724" d="M92 456 L393 445 Q480 432 586 441 L717 470 L855 508 L1032 523 Q1132 518 1182 474 L1241 409 Q1283 369 1354 363 L1508 366 L1634 393 L1842 415 L2106 480 L2148 502 L2121 518 L2039 514 L1968 488 L1882 487 L1834 519 L1587 524 L1459 550 L1258 574 L1099 584 L772 586 L437 574 L139 587 L94 557 Z" />
                <path fill="#202A38" d="M482 520 Q576 500 650 528 Q711 551 775 558 L1041 558 Q1144 552 1239 510 L1301 487 Q1389 458 1478 470 L1579 494 L1575 520 L1435 523 L1306 550 L1123 570 L779 571 L602 554 Z" />
                <path fill="#8994A2" d="M475 521 Q564 512 632 540 L704 566 L1009 566 Q1135 557 1236 521 L1304 501 L1268 571 L1170 579 L776 580 L611 572 L575 542 Z" />
                <path fill="#101724" d="M1209 535 L1271 480 Q1327 438 1403 424 L1498 420 L1530 439 L1435 450 Q1361 455 1317 490 L1276 579 L1219 580 Z" />
                <path fill="#101724" d="M94 459 L150 455 L163 584 L96 559 Z" />
                <path fill="#101724" d="M376 436 L461 439 L467 469 L402 482 Z" />
                <path fill="#101724" d="M1481 528 L1556 527 L1572 580 L1480 581 Z" />
                <path fill="#101724" d="M1823 480 L1874 480 L1904 518 L1854 538 Z" />
              </g>
              <g>
                <path fill="#EE243A" d="M384 338 Q441 329 470 298 Q493 278 536 266 Q616 244 697 205 Q768 169 837 158 Q903 148 975 159 L1015 161 L1010 250 Q1008 270 1037 286 Q1070 306 1123 312 Q1244 329 1393 319 Q1502 315 1593 342 L1683 353 L1807 351 Q1900 360 1983 407 L2115 487 Q2129 495 2115 501 L2041 501 Q1983 489 1927 466 Q1886 449 1838 449 L1767 462 L1714 489 L1610 474 L1516 476 L1401 489 L1307 520 Q1246 531 1189 526 L1057 545 Q977 558 898 543 L811 520 Q745 486 702 458 Q660 432 601 432 L467 443 L405 422 Z" />
                <path fill="#B51027" d="M403 337 Q492 322 567 287 Q659 247 734 205 Q800 169 889 159 Q821 188 770 221 Q709 261 640 292 Q558 329 475 352 L421 393 Z" />
                <path fill="#B51027" d="M741 443 Q843 408 932 389 Q1033 367 1122 362 Q1215 354 1305 365 Q1242 386 1204 429 Q1164 477 1115 499 Q1062 522 991 523 Q902 525 840 499 Q782 475 741 443 Z" />
                <path fill="#B51027" d="M1271 409 Q1320 367 1402 365 L1503 369 Q1453 394 1420 425 L1351 457 L1273 458 L1300 423 Z" />
                <path fill="#B51027" d="M1853 448 Q1912 451 1978 475 Q2043 500 2117 501 L2040 506 Q1986 492 1924 474 L1868 467 Z" />
                <path fill="#FFFFFF" d="M399 371 Q517 349 619 317 Q723 284 802 280 Q865 277 928 286 Q1039 302 1129 314 Q1240 329 1368 322 Q1494 314 1591 341 L1669 353 L1598 356 Q1492 340 1389 343 Q1240 351 1125 337 Q1030 325 931 313 Q866 305 808 307 Q717 310 625 344 Q523 379 424 403 Z" />
                <path fill="#FFFFFF" d="M1771 355 Q1858 354 1942 389 L2089 476 Q2017 450 1939 420 Q1856 389 1779 379 Z" />
                <path fill="#FFFFFF" d="M1806 372 Q1891 376 1970 411 L2078 472 Q1980 431 1905 405 Q1856 389 1802 386 Z" />
                <path fill="#101724" d="M988 269 Q1009 250 1033 248 L1049 280 Q1066 297 1115 300 L1115 317 Q1051 313 1017 294 Q998 284 988 269 Z" />
                <path fill="#101724" d="M1497 387 Q1530 367 1586 369 L1617 381 L1587 410 L1504 411 L1476 410 Z" />
                <path fill="#101724" d="M1853 415 Q1895 418 1942 439 L1997 466 L1936 454 L1873 439 Z" />
                <path fill="#B51027" d="M1018 325 Q1128 339 1247 342 Q1384 346 1513 336 L1586 342 Q1493 357 1384 357 Q1239 359 1111 347 Z" />
                <g transform="translate(977 374) scale(1.06)" fill="white">
                  <path d="M0 0H42L82 50 42 100H0L40 50Z" />
                  <path d="M53 0H95L135 50 95 100H53L93 50Z" />
                </g>
                <path fill="#101724" d="M1011 156 Q1022 139 1042 141 L1086 143 Q1098 145 1098 157 L1095 168 Q1087 177 1078 177 L1077 190 L1017 190 L1017 173 Q1002 169 995 159 Z" />
                <path fill="#EE243A" d="M1008 155 Q1022 152 1036 154 L1085 155 L1083 160 L1018 163 Z" />
              </g>
              <g>
                <path fill="#101724" d="M1030 278 Q1039 247 1061 229 Q1084 211 1113 216 Q1148 220 1166 252 L1180 305 Q1144 316 1102 310 Q1057 307 1030 292 Z" />
                <path fill="#FFFFFF" d="M1045 271 Q1051 243 1070 228 Q1090 216 1115 222 Q1143 228 1157 256 L1165 287 Q1128 291 1095 284 Q1067 280 1045 271 Z" />
                <path fill="#D6DCE3" d="M1044 268 Q1072 279 1102 282 Q1133 287 1164 284 L1167 296 Q1134 302 1096 294 Q1065 288 1046 280 Z" />
                <path fill="#101724" d="M1087 254 Q1102 253 1113 264 Q1119 270 1117 279 Q1100 278 1085 271 Q1079 265 1087 254 Z" />
                <circle cx="1081" cy="268" r="5" fill="#8994A2" />
                <path fill="#FFFFFF" d="M1067 218 Q1083 208 1104 210 L1123 215 L1100 215 Q1082 215 1067 223 Z" />
                <path fill="#101724" d="M1001 258 Q1022 236 1038 224 Q1050 213 1073 209 Q1114 200 1167 204 L1268 202 Q1369 198 1419 235 Q1442 253 1461 307 L1433 312 Q1407 265 1377 245 Q1337 220 1266 222 L1164 224 Q1112 221 1080 231 Q1057 239 1049 260 L1037 293 L1022 287 Z" />
                <path fill="#202A38" d="M1087 216 Q1128 210 1166 212 L1266 210 Q1358 207 1400 239 Q1422 257 1443 302 L1432 306 Q1410 266 1377 246 Q1338 226 1266 228 L1163 231 Q1123 226 1089 232 Z" />
                <path fill="#101724" d="M1237 308 L1239 286 Q1240 278 1249 278 L1262 278 Q1270 279 1270 287 L1268 343 L1243 344 Q1237 342 1237 335 Z" />
                <path fill="#EE243A" d="M1245 270 L1286 270 Q1302 271 1312 281 Q1321 291 1311 301 Q1301 311 1282 310 L1246 307 Q1238 304 1238 294 L1238 280 Q1238 273 1245 270 Z" />
              </g>
              <g>
                <circle cx="311" cy="475" r="166" fill="#0c121c" />
                <circle cx="311" cy="475" r="147" fill="none" stroke="#202A38" strokeWidth="13" />
                <circle cx="311" cy="475" r="125" fill="none" stroke="#EE243A" strokeWidth="13" />
                <circle cx="311" cy="475" r="37" fill="#adb8c7" />
                <circle cx="311" cy="475" r="15" fill="#101724" />
              </g>
              <g>
                <circle cx="1691" cy="475" r="166" fill="#0c121c" />
                <circle cx="1691" cy="475" r="147" fill="none" stroke="#202A38" strokeWidth="13" />
                <circle cx="1691" cy="475" r="125" fill="none" stroke="#EE243A" strokeWidth="13" />
                <circle cx="1691" cy="475" r="37" fill="#adb8c7" />
                <circle cx="1691" cy="475" r="15" fill="#101724" />
              </g>
              <g>
                <path fill="#101724" d="M1839 483 Q1904 477 1954 487 L2078 520 Q2117 531 2147 575 L2157 605 L1849 605 Q1832 599 1841 580 L1861 555 Q1880 542 1910 541 L2056 545 Q2029 523 1986 511 L1871 506 Z" />
                <path fill="#adb8c7" d="M1880 565 L2039 566 Q2094 571 2127 593 L1867 593 Q1854 589 1864 579 Z" />
                <path fill="#101724" d="M1807 484 L1855 482 L1864 511 L1827 521 Z" />
                <path fill="#EE243A" d="M1836 486 Q1865 483 1892 488 L1874 503 L1843 501 Z" />
              </g>
              <g transform="translate(311 475)">
                <g className="sq-wheel">
                  <path d="M-102 0A102 102 0 0 1 -48 -90M102 0A102 102 0 0 1 48 90" fill="none" stroke="#454e5e" strokeWidth="9" />
                  <path d="M-126 0A126 126 0 0 1 -103 -72" fill="none" stroke="#ff969b" strokeWidth="11" />
                </g>
              </g>
              <g transform="translate(1691 475)">
                <g className="sq-wheel">
                  <path d="M-102 0A102 102 0 0 1 -48 -90M102 0A102 102 0 0 1 48 90" fill="none" stroke="#454e5e" strokeWidth="9" />
                  <path d="M-126 0A126 126 0 0 1 -103 -72" fill="none" stroke="#ff969b" strokeWidth="11" />
                </g>
              </g>
            </g>
          </g>
          <g transform="translate(108 146)">
            <g className="sq-run">
              <g className="sq-tail" opacity="0">
                <path opacity=".36" d="M-185 18H-14l-8 4zM-340 47H8l-8 5zM-272 74H-3l-6 4zM-139 84H-9l-9 3z" />
                <path fill="#ee243a" opacity=".68" d="M-206 56H7l-6 4z" />
              </g>
              <g transform="scale(1.01)">
                <g className="sq-first">
                  <path d="M0 0H42L82 50 42 100H0L40 50Z" />
                </g>
                <path d="M53 0H95L135 50 95 100H53L93 50Z" />
              </g>
              <g fontFamily="Geist" fontWeight="700" transform="translate(-8 -11.5)">
                <path className="sq-glyph" style={{ '--sq-start': '1.28s' } as CSSProperties} d="M207.4 110.63Q195.68 110.63 188.14 107.46Q180.59 104.3 176.74 98.75Q172.89 93.2 172.35 86.05L193.05 85.31Q193.97 90.53 197.27 93.35Q200.58 96.16 207.49 96.16Q212.95 96.16 215.82 94.36Q218.69 92.55 218.69 88.88Q218.69 86.59 217.6 85.1Q216.51 83.6 213.4 82.46Q210.29 81.32 204.25 80.28Q192.8 78.3 186.31 75.52Q179.83 72.75 177.19 68.47Q174.55 64.18 174.55 57.82Q174.55 47.35 182.71 40.92Q190.87 34.49 207.02 34.49Q218.01 34.49 225.04 37.78Q232.07 41.07 235.69 46.74Q239.3 52.41 239.82 59.56L219.37 60.38Q219.26 56.98 217.86 54.39Q216.46 51.81 213.74 50.38Q211.02 48.95 206.75 48.95Q201.37 48.95 198.47 51.17Q195.57 53.39 195.57 57.11Q195.57 59.75 196.76 61.46Q197.94 63.18 200.85 64.24Q203.76 65.3 208.71 66.06Q220.21 67.66 227.01 70.55Q233.81 73.43 236.76 77.85Q239.71 82.27 239.71 88.55Q239.71 99.21 231.05 104.92Q222.39 110.63 207.4 110.63Z" />
                <path className="sq-glyph" style={{ '--sq-start': '1.38s' } as CSSProperties} d="M247.77 109V36.12H268.17V109ZM247.42 27.2V10.77H268.52V27.2Z" />
                <path className="sq-glyph" style={{ '--sq-start': '1.48s' } as CSSProperties} d="M306.01 110.63Q296.79 110.63 290.09 105.97Q283.38 101.3 279.75 92.75Q276.12 84.2 276.12 72.56Q276.12 60.92 279.79 52.37Q283.47 43.81 290.21 39.15Q296.95 34.49 306.01 34.49Q313.79 34.49 319.44 37.67Q325.1 40.85 328.01 46.51V12.46H348.41V109H328.85L328.45 98.29Q325.45 104.13 319.54 107.38Q313.62 110.63 306.01 110.63ZM312.73 94.94Q317.65 94.94 321.05 92.41Q324.45 89.88 326.23 84.89Q328.01 79.9 328.01 72.56Q328.01 65.11 326.23 60.14Q324.45 55.18 321.05 52.68Q317.65 50.18 312.73 50.18Q305.58 50.18 301.36 56.17Q297.14 62.17 297.14 72.56Q297.14 82.73 301.4 88.84Q305.66 94.94 312.73 94.94Z" />
                <path className="sq-glyph" style={{ '--sq-start': '1.58s' } as CSSProperties} d="M392 110.63Q380.82 110.63 372.56 105.93Q364.29 101.22 359.75 92.64Q355.21 84.06 355.21 72.56Q355.21 61.06 359.75 52.54Q364.29 44.03 372.5 39.26Q380.72 34.49 391.78 34.49Q402.63 34.49 410.7 39.23Q418.76 43.98 423.14 52.82Q427.52 61.65 427.52 73.92V78.05H376.31Q376.75 86.67 381.03 90.93Q385.31 95.19 392.33 95.19Q397.52 95.19 401.02 92.96Q404.51 90.73 405.95 86.27L426.51 87.46Q423.57 98.42 414.36 104.53Q405.14 110.63 392 110.63ZM376.31 65.54H406.69Q406.28 57.52 402.23 53.56Q398.17 49.61 391.78 49.61Q385.45 49.61 381.3 53.77Q377.15 57.93 376.31 65.54Z" />
                <path className="sq-glyph" style={{ '--sq-start': '1.68s' } as CSSProperties} d="M505.1 129.4H484.71V93.66L486.42 94.75Q484.95 99.62 481.62 103.18Q478.29 106.74 473.66 108.69Q469.04 110.63 463.71 110.63Q453.54 110.63 446.67 105.57Q439.81 100.52 436.31 91.87Q432.82 83.22 432.82 72.56Q432.82 61.82 436.27 53.21Q439.73 44.6 446.55 39.54Q453.38 34.49 463.55 34.49Q471.82 34.49 477.97 38.67Q484.13 42.86 486.72 50.8L485 51.54L485.44 36.12H505.1ZM469.29 94.94Q474.21 94.94 477.62 92.44Q481.03 89.94 482.87 84.93Q484.71 79.93 484.71 72.56Q484.71 65.19 482.84 60.19Q480.98 55.18 477.53 52.68Q474.07 50.18 469.29 50.18Q462.11 50.18 457.97 56.15Q453.84 62.12 453.84 72.56Q453.84 83 457.97 88.97Q462.11 94.94 469.29 94.94Z" />
                <path className="sq-glyph" style={{ '--sq-start': '1.78s' } as CSSProperties} d="M539.29 110.63Q528.06 110.63 521.68 103.36Q515.3 96.08 515.3 83.06V36.12H535.7V78.22Q535.7 86.65 538.34 90.55Q540.97 94.45 546.52 94.45Q552.8 94.45 556.23 90.17Q559.66 85.88 559.66 77.29V36.12H580.05V109H561.51L560.93 88.01L563.44 88.55Q561.91 99.51 555.79 105.07Q549.68 110.63 539.29 110.63Z" />
                <path className="sq-glyph" style={{ '--sq-start': '1.88s' } as CSSProperties} d="M624.35 110.63Q613.17 110.63 604.9 105.93Q596.64 101.22 592.09 92.64Q587.55 84.06 587.55 72.56Q587.55 61.06 592.09 52.54Q596.64 44.03 604.85 39.26Q613.06 34.49 624.13 34.49Q634.98 34.49 643.04 39.23Q651.11 43.98 655.48 52.82Q659.86 61.65 659.86 73.92V78.05H608.66Q609.09 86.67 613.37 90.93Q617.66 95.19 624.67 95.19Q629.87 95.19 633.36 92.96Q636.86 90.73 638.3 86.27L658.86 87.46Q655.92 98.42 646.7 104.53Q637.48 110.63 624.35 110.63ZM608.66 65.54H639.03Q638.62 57.52 634.57 53.56Q630.52 49.61 624.13 49.61Q617.79 49.61 613.65 53.77Q609.5 57.93 608.66 65.54Z" />
                <path className="sq-glyph" style={{ '--sq-start': '1.98s' } as CSSProperties} d="M700.72 110.63Q689 110.63 681.45 107.46Q673.9 104.3 670.06 98.75Q666.21 93.2 665.66 86.05L686.36 85.31Q687.28 90.53 690.59 93.35Q693.89 96.16 700.8 96.16Q706.27 96.16 709.13 94.36Q712 92.55 712 88.88Q712 86.59 710.92 85.1Q709.83 83.6 706.71 82.46Q703.6 81.32 697.56 80.28Q686.11 78.3 679.63 75.52Q673.14 72.75 670.5 68.47Q667.87 64.18 667.87 57.82Q667.87 47.35 676.02 40.92Q684.18 34.49 700.34 34.49Q711.32 34.49 718.35 37.78Q725.38 41.07 729 46.74Q732.62 52.41 733.13 59.56L712.68 60.38Q712.57 56.98 711.17 54.39Q709.77 51.81 707.05 50.38Q704.33 48.95 700.06 48.95Q694.68 48.95 691.78 51.17Q688.89 53.39 688.89 57.11Q688.89 59.75 690.07 61.46Q691.25 63.18 694.16 64.24Q697.07 65.3 702.02 66.06Q713.53 67.66 720.32 70.55Q727.12 73.43 730.07 77.85Q733.02 82.27 733.02 88.55Q733.02 99.21 724.36 104.92Q715.7 110.63 700.72 110.63Z" />
                <path className="sq-glyph" style={{ '--sq-start': '2.08s' } as CSSProperties} d="M772.73 109Q761.39 109 756.08 103.74Q750.78 98.48 750.78 87.08V19.01H771.18V84.69Q771.18 89.91 773.39 91.85Q775.61 93.8 780.18 93.8H790.35V109ZM739.03 51.32V36.12H790.35V51.32Z" />
              </g>
              <g transform="translate(50 15)">
                <g className="sq-hat">
                  <g transform="rotate(-9) scale(.103 .105) translate(-884 -890)">
                    <g>
                      <path fill="#EE243A" d="M258 544 C354 391 468 213 641 158 C853 91 1040 163 1170 316 C1272 436 1348 577 1394 690 C1192 659 1028 644 883 644 C691 644 527 657 389 688 C349 631 304 568 258 544 Z" />
                      <path fill="#B51027" d="M265 543 C369 409 477 315 608 295 C751 273 808 347 858 412 C889 450 924 472 966 484 C899 472 850 442 800 403 C751 365 706 346 657 361 C558 390 491 518 389 688 C348 631 304 568 265 543 Z" />
                      <path fill="#FFFFFF" stroke="#101621" strokeWidth="16" strokeLinejoin="round" d="M883 643 C1083 643 1270 656 1409 687 C1461 699 1487 741 1487 797 C1487 854 1450 890 1392 900 C1240 894 1076 887 884 887 C690 887 518 894 390 900 C328 898 287 858 287 802 C287 745 321 706 371 687 C503 655 687 643 883 643 Z" />
                      <path fill="#D7DEE6" d="M290 797 C316 826 350 840 390 838 C537 818 699 803 884 803 C1070 803 1246 820 1388 838 C1431 840 1465 826 1484 797 C1484 852 1448 887 1392 897 C1240 891 1076 884 884 884 C690 884 518 891 390 897 C330 895 290 855 290 802 Z" />
                      <path fill="none" stroke="#101621" strokeWidth="16" strokeLinejoin="round" d="M883 643 C1083 643 1270 656 1409 687 C1461 699 1487 741 1487 797 C1487 854 1450 890 1392 900 C1240 894 1076 887 884 887 C690 887 518 894 390 900 C328 898 287 858 287 802 C287 745 321 706 371 687 C503 655 687 643 883 643 Z" />
                      <path className="sq-pom" fill="#FFFFFF" stroke="#101621" strokeWidth="16" strokeLinejoin="round" d="M171 459 C205 459 233 480 241 506 C268 510 289 530 289 557 C312 573 319 603 307 625 C316 652 304 680 281 694 C283 723 264 747 237 754 C222 780 194 792 168 782 C143 796 113 787 98 764 C70 765 47 746 42 720 C17 707 7 679 17 654 C-1 632 1 601 19 581 C13 554 27 528 52 517 C55 489 77 468 105 466 C118 439 148 430 171 459 Z" />
                    </g>
                  </g>
                </g>
              </g>
              <g transform="translate(-37 -62)">
                <g className="sq-star" opacity="0" style={{ '--sq-start': '2.73s' } as CSSProperties}>
                  <path fill="#ee243a" transform="scale(9)" d="M0 -1Q.09 -.09 1 0Q.09 .09 0 1Q-.09 .09 -1 0Q-.09 -.09 0 -1" />
                </g>
              </g>
              <g transform="translate(119 -46)">
                <g className="sq-star" opacity="0" style={{ '--sq-start': '2.79s' } as CSSProperties}>
                  <path fill="#ee243a" transform="scale(11)" d="M0 -1Q.09 -.09 1 0Q.09 .09 0 1Q-.09 .09 -1 0Q-.09 -.09 0 -1" />
                </g>
              </g>
              <g transform="translate(137 -64)">
                <g className="sq-star" opacity="0" style={{ '--sq-start': '2.89s' } as CSSProperties}>
                  <path fill="#ee243a" transform="scale(5)" d="M0 -1Q.09 -.09 1 0Q.09 .09 0 1Q-.09 .09 -1 0Q-.09 -.09 0 -1" />
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
