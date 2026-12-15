export function LandingBentoGrid() {
  return (
    <section
      id="sources"
      data-testid="landing-bento-grid"
      className="sq-bento-section border-b border-hair px-(--gutter-sm) py-16 sm:px-10 sm:py-20 lg:px-12 lg:py-24"
    >
      <div className="mb-10 max-w-2xl sm:mb-12">
        <p className="type-label-sm text-text-3">Built for real shipping proof</p>
        <h2 className="mt-2 type-heading-lg text-text-1 sm:type-display">
          Every signal verified before it reaches your workspace
        </h2>
      </div>

      {/* 3-Column Asymmetric Animated-SVG Bento Grid */}
      <div className="sq-bento-columns">
        {/* ==================== COLUMN 1: Short Top + Tall Bottom ==================== */}
        <div className="sq-bento-col">
          {/* Card 1 (Col 1 Top, Short): Strict UTC deadline gate */}
          <article className="sq-bento-card sq-bento-card--short" data-testid="bento-card-deadline">
            <div className="sq-bento-art" aria-hidden="true">
              <svg viewBox="0 0 340 164" className="sq-bento-svg">
                <defs>
                  <pattern id="sq-b1-grid-pat" width="14" height="14" patternUnits="userSpaceOnUse">
                    <path d="M 14 0 L 0 0 0 14" fill="none" className="sq-b1-grid" />
                  </pattern>
                  <linearGradient id="sq-b1-sweep-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" className="sq-stop-blue-0" />
                    <stop offset="50%" className="sq-stop-blue-mid" />
                    <stop offset="100%" className="sq-stop-blue-0" />
                  </linearGradient>
                  <linearGradient id="sq-b1-fade" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" className="sq-stop-white-0" />
                    <stop offset="85%" className="sq-stop-white-0" />
                    <stop offset="100%" className="sq-stop-white-1" />
                  </linearGradient>
                </defs>

                <rect x="0" y="0" width="340" height="164" fill="url(#sq-b1-grid-pat)" />

                <text x="68" y="25" className="sq-b1-label">utc-deadline-gate</text>

                {/* Blueprint outer box */}
                <rect x="68" y="34" width="204" height="130" className="sq-b1-frame-bg" />

                {/* Measurement lines */}
                <line x1="20" y1="54" x2="296" y2="54" className="sq-b1-guide" />
                <line x1="286" y1="34" x2="286" y2="152" className="sq-b1-guide" />
                <line x1="94" y1="34" x2="94" y2="152" className="sq-b1-guide-blue" />

                {/* Bold precision rounded verification frame */}
                <path
                  d="M94 156 V92 C94 64 114 54 148 54 H192 C226 54 246 64 246 92 V156"
                  className="sq-b1-stroke"
                />
                {/* Prompt chevron + check bar inside frame */}
                <path d="M128 96 L150 114 L128 132" className="sq-b1-stroke" />
                <path d="M168 128 H204" className="sq-b1-stroke" />

                {/* Animated UTC verification sweep */}
                <rect
                  x="94"
                  y="54"
                  width="152"
                  height="26"
                  fill="url(#sq-b1-sweep-grad)"
                  className="sq-b1-sweep"
                />

                {/* Left pink UTC pill */}
                <rect x="20" y="45" width="40" height="18" rx="9" className="sq-b1-pill-pink" />
                <text x="40" y="57.5" textAnchor="middle" className="sq-b1-pill-text">UTC</text>

                {/* Right blue 0 expired pill */}
                <rect x="248" y="88" width="66" height="18" rx="9" className="sq-b1-pill-blue" />
                <text x="281" y="100.5" textAnchor="middle" className="sq-b1-pill-text">0 expired</text>

                <rect x="0" y="0" width="340" height="164" fill="url(#sq-b1-fade)" />
              </svg>
            </div>

            <div className="sq-bento-copy">
              <h3 className="sq-bento-title">Strict UTC deadline gate</h3>
              <p className="sq-bento-desc">
                Every call is verified against its official portal in UTC so closed or undated links
                never reach your workspace.
              </p>
            </div>
          </article>

          {/* Card 2 (Col 1 Bottom, Tall): 5 non-dilutive categories, zero equity */}
          <article className="sq-bento-card sq-bento-card--tall" data-testid="bento-card-categories">
            <div className="sq-bento-art" aria-hidden="true">
              <svg viewBox="0 0 340 356" className="sq-bento-svg">
                <defs>
                  <clipPath id="sq-chevron-clip">
                    <path d="M74 62 H166 L248 164 L166 266 H74 L156 164 Z" />
                  </clipPath>
                  <clipPath id="sq-chevron-clip-2">
                    <path d="M138 92 H222 L294 182 L222 272 H138 L210 182 Z" />
                  </clipPath>
                </defs>

                {/* Soft tilted outer halo double-chevron silhouette */}
                <g transform="rotate(-14 172 174)">
                  <path
                    d="M64 52 H172 L262 164 L172 276 H64 L154 164 Z"
                    className="sq-b2-halo"
                  />
                  <path
                    d="M130 82 H228 L306 182 L228 282 H130 L208 182 Z"
                    className="sq-b2-halo"
                  />

                  {/* Primary clipped mosaic inside left chevron */}
                  <g clipPath="url(#sq-chevron-clip)">
                    <rect x="50" y="40" width="240" height="250" className="sq-b2-inner-bg" />
                    {[0, 1, 2, 3, 4, 5, 6].map((row) =>
                      [0, 1, 2, 3, 4, 5].map((col) => {
                        const x = 68 + col * 30;
                        const y = 58 + row * 30;
                        const kind = (row + col) % 4;
                        const cls =
                          kind === 0
                            ? 'sq-b2-glyph sq-b2-glyph--a'
                            : kind === 1
                              ? 'sq-b2-glyph sq-b2-glyph--b'
                              : kind === 2
                                ? 'sq-b2-glyph sq-b2-glyph--c'
                                : 'sq-b2-glyph sq-b2-glyph--d';
                        return (
                          <g key={`c1-${row}-${col}`} transform={`translate(${x} ${y})`}>
                            {kind === 0 && <rect x="4" y="4" width="12" height="12" rx="3" className={cls} />}
                            {kind === 1 && <circle cx="10" cy="10" r="6" className={cls} />}
                            {kind === 2 && <path d="M4 13 L10 4 L16 13 Z" className={cls} />}
                            {kind === 3 && <path d="M4 10 H16 M10 4 V16" className={cls} />}
                          </g>
                        );
                      })
                    )}
                  </g>

                  {/* Secondary clipped mosaic inside right chevron */}
                  <g clipPath="url(#sq-chevron-clip-2)">
                    <rect x="120" y="70" width="200" height="220" className="sq-b2-inner-bg" />
                    {[0, 1, 2, 3, 4, 5].map((row) =>
                      [0, 1, 2, 3, 4].map((col) => {
                        const x = 136 + col * 30;
                        const y = 88 + row * 30;
                        const kind = (row * 2 + col) % 4;
                        const cls =
                          kind === 0
                            ? 'sq-b2-glyph sq-b2-glyph--b'
                            : kind === 1
                              ? 'sq-b2-glyph sq-b2-glyph--c'
                              : kind === 2
                                ? 'sq-b2-glyph sq-b2-glyph--d'
                                : 'sq-b2-glyph sq-b2-glyph--a';
                        return (
                          <g key={`c2-${row}-${col}`} transform={`translate(${x} ${y})`}>
                            {kind === 0 && <path d="M5 10 L9 14 L15 6" className={cls} />}
                            {kind === 1 && <rect x="4" y="4" width="12" height="12" rx="6" className={cls} />}
                            {kind === 2 && <path d="M4 6 L10 10 L4 14 M11 14 H16" className={cls} />}
                            {kind === 3 && <path d="M10 3 L16 10 L10 17 L4 10 Z" className={cls} />}
                          </g>
                        );
                      })
                    )}
                  </g>
                </g>
              </svg>
            </div>

            <div className="sq-bento-copy">
              <h3 className="sq-bento-title">5 non-dilutive categories, zero equity</h3>
              <p className="sq-bento-desc">
                Grants, startup cloud credits, hackathons, fellowships, and open bounties matched to
                what you actually ship.
              </p>
            </div>
          </article>
        </div>

        {/* ==================== COLUMN 2: Medium Top + Tall Bottom ==================== */}
        <div className="sq-bento-col">
          {/* Card 3 (Col 2 Top, Medium): Live daily web monitors */}
          <article className="sq-bento-card sq-bento-card--medium" data-testid="bento-card-monitors">
            <div className="sq-bento-art" aria-hidden="true">
              <svg viewBox="0 0 340 248" className="sq-bento-svg">
                <defs>
                  <linearGradient id="sq-b3-fade" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="72%" className="sq-stop-white-0" />
                    <stop offset="100%" className="sq-stop-white-1" />
                  </linearGradient>
                </defs>

                {/* Vertical timeline spine */}
                <line x1="94" y1="22" x2="94" y2="244" className="sq-b3-rail" />

                {/* Milestone 1 */}
                <g className="sq-b3-row">
                  <text x="74" y="44" textAnchor="end" className="sq-b3-time">08:00</text>
                  <circle cx="94" cy="40" r="9.5" className="sq-b3-node-ring" />
                  <circle cx="94" cy="40" r="3" className="sq-b3-node-dot" />
                  <rect x="112" y="28" width="96" height="22" rx="11" className="sq-b3-pill" />
                  <text x="124" y="42.5" className="sq-b3-pill-text">Live scan</text>
                  <rect x="112" y="56" width="194" height="44" rx="10" className="sq-b3-card" />
                  <text x="124" y="74" className="sq-b3-card-text">14 official portals checked</text>
                  <text x="124" y="90" className="sq-b3-card-text">9 verified open matches</text>
                </g>

                {/* Milestone 2 */}
                <g className="sq-b3-row sq-b3-row--2">
                  <text x="74" y="132" textAnchor="end" className="sq-b3-time">Yest.</text>
                  <circle cx="94" cy="128" r="9.5" className="sq-b3-node-ring sq-b3-node-ring--2" />
                  <circle cx="94" cy="128" r="3" className="sq-b3-node-dot" />
                  <rect x="112" y="116" width="114" height="22" rx="11" className="sq-b3-pill" />
                  <text x="124" y="130.5" className="sq-b3-pill-text">2 new grants</text>
                  <rect x="112" y="144" width="194" height="44" rx="10" className="sq-b3-card" />
                  <text x="124" y="162" className="sq-b3-card-text">Mozilla Builders ($50k)</text>
                  <text x="124" y="178" className="sq-b3-card-text">NLnet OSS Zero ($35k)</text>
                </g>

                {/* Milestone 3 */}
                <g className="sq-b3-row sq-b3-row--3">
                  <text x="74" y="216" textAnchor="end" className="sq-b3-time">Mon</text>
                  <circle cx="94" cy="212" r="9.5" className="sq-b3-node-ring sq-b3-node-ring--3" />
                  <circle cx="94" cy="212" r="3" className="sq-b3-node-dot" />
                  <rect x="112" y="200" width="128" height="22" rx="11" className="sq-b3-pill" />
                  <text x="124" y="214.5" className="sq-b3-pill-text">3 expired dropped</text>
                </g>

                <rect x="0" y="0" width="340" height="248" fill="url(#sq-b3-fade)" />
              </svg>
            </div>

            <div className="sq-bento-copy">
              <h3 className="sq-bento-title">Live daily web monitors</h3>
              <p className="sq-bento-desc">
                Scheduled Context.dev monitors re-scan official portals each morning and alert you
                the moment a fresh call opens.
              </p>
            </div>
          </article>

          {/* Card 4 (Col 2 Bottom, Tall): Find any grant by stack or deadline */}
          <article
            className="sq-bento-card sq-bento-card--tall sq-bento-card--col2-bottom"
            data-testid="bento-card-search"
          >
            <div className="sq-bento-art" aria-hidden="true">
              <svg viewBox="0 0 340 276" className="sq-bento-svg">
                <defs>
                  <linearGradient id="sq-b4-fade" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="78%" className="sq-stop-white-0" />
                    <stop offset="100%" className="sq-stop-white-1" />
                  </linearGradient>
                </defs>

                {/* Mini-browser widget */}
                <rect x="24" y="20" width="292" height="252" rx="14" className="sq-b4-frame" />

                {/* Top tabs */}
                <text x="42" y="44" className="sq-b4-tab-active">Grants</text>
                <text x="96" y="44" className="sq-b4-tab">Credits</text>
                <text x="150" y="44" className="sq-b4-tab">Bounties</text>
                <line x1="24" y1="56" x2="316" y2="56" className="sq-b1-grid" />

                {/* Search bar */}
                <rect x="40" y="68" width="260" height="30" rx="8" className="sq-b4-search-bg" />
                <circle cx="56" cy="83" r="4.5" className="sq-b4-glyph" />
                <line x1="59.5" y1="86.5" x2="63" y2="90" className="sq-b4-glyph" />
                <text x="72" y="86.5" className="sq-b4-search-text">AI tooling</text>
                <rect x="122" y="75" width="1.6" height="15" rx="0.8" className="sq-b4-caret" />

                <text x="40" y="116" className="sq-b4-subhead">Sidequest matches ▾</text>

                {/* 4x3 vector match tiles */}
                {[0, 1, 2].map((row) =>
                  [0, 1, 2, 3].map((col) => {
                    const x = 40 + col * 66;
                    const y = 128 + row * 46;
                    const idx = row * 4 + col;
                    const isMatch = idx === 1 || idx === 5 || idx === 6;
                    const tileCls =
                      idx === 1
                        ? 'sq-b4-tile sq-b4-tile--match'
                        : idx === 5
                          ? 'sq-b4-tile sq-b4-tile--match sq-b4-tile--match2'
                          : idx === 6
                            ? 'sq-b4-tile sq-b4-tile--match sq-b4-tile--match3'
                            : 'sq-b4-tile';
                    const glyphCls = isMatch ? 'sq-b4-glyph sq-b4-glyph--blue' : 'sq-b4-glyph';
                    return (
                      <g key={`tile-${idx}`} transform={`translate(${x} ${y})`}>
                        <rect x="0" y="0" width="56" height="38" rx="9" className={tileCls} />
                        {idx % 4 === 0 && <path d="M21 19 L26 24 L36 14" className={glyphCls} />}
                        {idx % 4 === 1 && <path d="M20 15 L25 19 L20 23 M28 23 H36" className={glyphCls} />}
                        {idx % 4 === 2 && <circle cx="28" cy="19" r="6" className={glyphCls} />}
                        {idx % 4 === 3 && <rect x="22" y="13" width="12" height="12" rx="3" className={glyphCls} />}
                      </g>
                    );
                  })
                )}

                {/* Smooth gliding Stageshow pointer (outer group sets base coords; inner group animates relative travel) */}
                <g transform="translate(142 152)">
                  <g className="sq-b4-cursor">
                    <path
                      d="M0 0 L0 16 L4.5 12.2 L7.8 18 L10.2 16.8 L6.9 11 L12.5 11 Z"
                      className="sq-b4-cursor-shape"
                    />
                  </g>
                </g>

                <rect x="0" y="0" width="340" height="276" fill="url(#sq-b4-fade)" />
              </svg>
            </div>

            <div className="sq-bento-copy">
              <h3 className="sq-bento-title">Find any grant by stack or deadline</h3>
              <p className="sq-bento-desc">
                Filter live matches by TypeScript, AI agents, funding floor, or rolling cutoff right
                inside your conversational thread.
              </p>
            </div>
          </article>
        </div>

        {/* ==================== COLUMN 3: Tall Top + Short Bottom ==================== */}
        <div className="sq-bento-col">
          {/* Card 5 (Col 3 Top, Tall): Multi-source Context.dev OAuth graph */}
          <article className="sq-bento-card sq-bento-card--tall" data-testid="bento-card-oauth">
            <div className="sq-bento-art" aria-hidden="true">
              <svg viewBox="0 0 340 356" className="sq-bento-svg">
                {/* Architectural diamond background lattice */}
                <g transform="translate(170 154) rotate(45)">
                  <rect x="-106" y="-106" width="100" height="100" rx="14" className="sq-b5-diamond" />
                  <rect x="6" y="-106" width="100" height="100" rx="14" className="sq-b5-diamond" />
                  <rect x="-106" y="6" width="100" height="100" rx="14" className="sq-b5-diamond" />
                  <rect x="6" y="6" width="100" height="100" rx="14" className="sq-b5-diamond" />
                </g>

                {/* Base guide curves & animated Context.dev OAuth signal pulses from all 4 source badges */}
                <path d="M76 286 C76 232, 148 232, 152 188" className="sq-b5-track" />
                <path d="M136 286 C136 244, 162 230, 164 188" className="sq-b5-track" />
                <path d="M200 286 C200 244, 178 230, 176 188" className="sq-b5-track" />
                <path d="M270 286 C270 232, 192 232, 188 188" className="sq-b5-track" />

                <path d="M76 286 C76 232, 148 232, 152 188" className="sq-b5-flow" />
                <path d="M136 286 C136 244, 162 230, 164 188" className="sq-b5-flow sq-b5-flow--2" />
                <path d="M200 286 C200 244, 178 230, 176 188" className="sq-b5-flow sq-b5-flow--3" />
                <path d="M270 286 C270 232, 192 232, 188 188" className="sq-b5-flow sq-b5-flow--4" />

                {/* Top OAuth label pill */}
                <rect x="131" y="34" width="78" height="20" rx="10" className="sq-b5-oauth-pill" />
                <text x="170" y="47" textAnchor="middle" className="sq-b5-oauth-text">OAuth 2.0</text>

                {/* Centerpiece Context.dev OAuth Hub with vector selection frame & anchor handles */}
                <g className="sq-b5-emblem">
                  <rect x="104" y="66" width="132" height="132" rx="28" className="sq-b5-selection" />

                  {/* Precision vector corner anchor handles */}
                  <rect x="100.5" y="62.5" width="7" height="7" rx="1.5" className="sq-b5-handle" />
                  <rect x="232.5" y="62.5" width="7" height="7" rx="1.5" className="sq-b5-handle" />
                  <rect x="100.5" y="194.5" width="7" height="7" rx="1.5" className="sq-b5-handle" />
                  <rect x="232.5" y="194.5" width="7" height="7" rx="1.5" className="sq-b5-handle" />

                  {/* Elevated Context.dev brand blue (#2563EB) hub tile */}
                  <rect x="116" y="78" width="108" height="108" rx="24" className="sq-b5-hub" />
                  <rect x="116.75" y="78.75" width="106.5" height="106.5" rx="23.25" className="sq-b5-hub-rim" />

                  {/* Official Context.dev geometric white mark */}
                  <svg x="136" y="108.5" width="68" height="47" viewBox="0 0 772.32 531.2">
                    <path
                      className="sq-b5-hub-mark"
                      fillRule="evenodd"
                      d="M287.56,0H745.26A27.06,27.06,0,0,1,772.32,27.06V484.77A27.06,27.06,0,0,1,745.26,511.83H284.51A24.01,24.01,0,0,1,260.5,487.82V27.06A27.06,27.06,0,0,1,287.56,0ZM260.5,358.28a153.55,153.55,0,1,0,307.1,0a153.55,153.55,0,1,0,-307.1,0Z"
                    />
                    <circle cx="153.55" cy="377.64" r="153.55" className="sq-b5-hub-mark" />
                  </svg>
                </g>

                {/* Source nodes connected upward into the Context.dev OAuth Hub */}
                <g transform="translate(46 286)">
                  <rect x="0" y="0" width="60" height="24" rx="12" className="sq-b5-tag-bg" />
                  <circle cx="12" cy="12" r="2.5" className="sq-b5-tag-dot" />
                  <text x="35" y="15" textAnchor="middle" className="sq-b5-tag-text">GitHub</text>

                  <rect x="68" y="0" width="44" height="24" rx="12" className="sq-b5-tag-bg" />
                  <circle cx="79" cy="12" r="2.5" className="sq-b5-tag-dot" />
                  <text x="95" y="15" textAnchor="middle" className="sq-b5-tag-text">X</text>

                  <rect x="120" y="0" width="68" height="24" rx="12" className="sq-b5-tag-bg" />
                  <circle cx="132" cy="12" r="2.5" className="sq-b5-tag-dot" />
                  <text x="159" y="15" textAnchor="middle" className="sq-b5-tag-text">LinkedIn</text>

                  <rect x="196" y="0" width="56" height="24" rx="12" className="sq-b5-tag-bg" />
                  <circle cx="208" cy="12" r="2.5" className="sq-b5-tag-dot" />
                  <text x="229" y="15" textAnchor="middle" className="sq-b5-tag-text">Site</text>
                </g>
              </svg>
            </div>

            <div className="sq-bento-copy">
              <h3 className="sq-bento-title">Multi-source Context.dev OAuth graph</h3>
              <p className="sq-bento-desc">
                Unite up to five public links with one Context.dev OAuth sign-in. Zero manual forms
                and zero API keys to manage.
              </p>
            </div>
          </article>

          {/* Card 6 (Col 3 Bottom, Short): 100-credit Deep Prep Briefs */}
          <article className="sq-bento-card sq-bento-card--short" data-testid="bento-card-prep">
            <div className="sq-bento-art" aria-hidden="true">
              <svg viewBox="0 0 340 164" className="sq-bento-svg">
                <defs>
                  <linearGradient id="sq-b6-fill" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" className="sq-stop-pink-soft" />
                    <stop offset="65%" className="sq-stop-blue-soft" />
                    <stop offset="100%" className="sq-stop-white-0" />
                  </linearGradient>
                  <linearGradient id="sq-b6-fade" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="76%" className="sq-stop-white-0" />
                    <stop offset="100%" className="sq-stop-white-1" />
                  </linearGradient>
                </defs>

                {/* Top-left crisp dual-dot legend */}
                <rect x="24" y="24" width="8" height="8" rx="2.5" className="sq-b6-dot-pink" />
                <text x="39" y="31.5" className="sq-b6-legend-text">Fit analysis</text>

                <rect x="24" y="42" width="8" height="8" rx="2.5" className="sq-b6-dot-blue" />
                <text x="39" y="49.5" className="sq-b6-legend-text">Draft ready</text>

                {/* Precision soft ribbon fill between curves */}
                <path
                  d="M108 164 C108 82 146 28 242 28 H340 V88 H244 C182 88 164 114 164 164 Z"
                  fill="url(#sq-b6-fill)"
                />

                {/* Base hairline tracks */}
                <path
                  d="M108 164 C108 82 146 28 242 28 H340"
                  className="sq-b6-track"
                />
                <path
                  d="M164 164 C164 114 182 88 244 88 H340"
                  className="sq-b6-track"
                />

                {/* Animated precision stroke-dashoffset highlights */}
                <path
                  d="M108 164 C108 82 146 28 242 28 H340"
                  className="sq-b6-curve-pink"
                />
                <path
                  d="M164 164 C164 114 182 88 244 88 H340"
                  className="sq-b6-curve-blue"
                />

                <rect x="0" y="0" width="340" height="164" fill="url(#sq-b6-fade)" />
              </svg>
            </div>

            <div className="sq-bento-copy">
              <h3 className="sq-bento-title">100-credit Deep Prep Briefs</h3>
              <p className="sq-bento-desc">
                Generate tailored fit analysis, positioning strategy, and copyable draft starters in
                chat, saved permanently once created.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
