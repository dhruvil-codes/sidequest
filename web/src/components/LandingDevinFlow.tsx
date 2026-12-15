import { ChevronRight, Globe, Icon, Link as LinkIcon, Terminal } from '@/components/quartz/icon';
import { BrandMark } from './BrandMark';

interface LandingDevinFlowProps {
  primaryHref: string;
}

export function LandingDevinFlow({ primaryHref }: LandingDevinFlowProps) {
  return (
    <section
      id="how-it-works"
      data-testid="landing-devin-flow"
      className="border-b border-hair px-(--gutter-sm) py-16 sm:px-10 sm:py-20 lg:px-12 lg:py-24"
    >
      {/* Editorial Header */}
      <div className="max-w-3xl">
        <p className="sq-flow-lead">From your public links to submitted applications,</p>
        <h2 className="sq-flow-headline mt-0.5">
          Sidequest gets the entire funding hunt done.
        </h2>
      </div>

      {/* Alternating 01 / 02 / 03 Rows */}
      <div className="mt-14 space-y-16 sm:mt-16 sm:space-y-24">
        {/* ROW 01: Text Left, Framed Extraction Stage Right */}
        <div className="sq-flow-row">
          <div className="sq-flow-copy">
            <span className="sq-flow-num">01</span>
            <h3 className="sq-flow-title">Multi-source builder extraction</h3>
            <p className="sq-flow-desc">
              Sidequest reads your GitHub repos, X posts, LinkedIn roles, and portfolio via
              Context.dev to extract your active startups, stack, and shipping proof.
            </p>
            <a href={primaryHref} className="sq-flow-link">
              <span>Connect with Context.dev</span>
              <Icon icon={ChevronRight} size={12} />
            </a>
          </div>

          <div className="sq-stage-plate sq-stage-plate--sage" aria-hidden="true">
            <div className="sq-stage01-inner">
              {/* Floating source chips */}
              <div className="sq-source-chip-row">
                <div className="sq-source-chip">
                  <span className="sq-source-chip-icon">
                    <Icon icon={Terminal} size={12} />
                  </span>
                  <div className="sq-source-chip-meta">
                    <span className="sq-source-chip-label">github.com/maya</span>
                    <span className="sq-source-chip-sub">14 repos, TypeScript</span>
                  </div>
                </div>
                <div className="sq-source-chip">
                  <span className="sq-source-chip-icon">
                    <Icon icon={LinkIcon} size={12} />
                  </span>
                  <div className="sq-source-chip-meta">
                    <span className="sq-source-chip-label">x.com/mayabuilds</span>
                    <span className="sq-source-chip-sub">Launch thread</span>
                  </div>
                </div>
                <div className="sq-source-chip hidden sm:flex">
                  <span className="sq-source-chip-icon">
                    <Icon icon={Globe} size={12} />
                  </span>
                  <div className="sq-source-chip-meta">
                    <span className="sq-source-chip-label">linkedin/in/maya</span>
                    <span className="sq-source-chip-sub">Founder, 2026</span>
                  </div>
                </div>
              </div>

              {/* Delicate animated connectors */}
              <svg viewBox="0 0 480 22" className="sq-stage01-connectors" preserveAspectRatio="none">
                <path d="M84 0 V11 H240 V22" className="sq-stage01-connector-path" />
                <path d="M240 0 V22" className="sq-stage01-connector-path" />
                <path d="M396 0 V11 H240 V22" className="sq-stage01-connector-path" />
              </svg>

              {/* Floating Builder Architecture Window cropped at bottom-right */}
              <div className="sq-stage-window">
                <div className="sq-stage01-grid">
                  <div className="sq-stage01-rail">
                    <div className="sq-stage01-rail-head">Builder Signals</div>
                    <div className="sq-stage01-rail-item sq-stage01-rail-item--active">
                      Active startups
                    </div>
                    <div className="sq-stage01-rail-item">Shipped repos</div>
                    <div className="sq-stage01-rail-item">Core stack</div>
                    <div className="sq-stage01-rail-item">Proof metrics</div>
                    <div className="sq-stage01-rail-item">Eligibility</div>
                  </div>

                  <div className="sq-stage01-main">
                    <div>
                      <div className="sq-stage01-title">Builder Architecture</div>
                      <div className="sq-stage01-sub">
                        Verified projects and startup proof mapped to grant rubrics.
                      </div>
                    </div>

                    <div className="sq-arch-diagram-box">
                      <svg viewBox="0 0 324 118" className="sq-arch-svg">
                        <path d="M122 33 H164 V58 H196" className="sq-arch-edge--live" />
                        <path d="M122 83 H150 V58 H196" className="sq-arch-edge" />

                        <rect x="6" y="14" width="116" height="38" rx="6" className="sq-arch-node--accent" />
                        <text x="16" y="30" className="sq-arch-text">KiteSQL</text>
                        <text x="16" y="43" className="sq-arch-meta">Creator, 1.2k stars</text>

                        <rect x="6" y="64" width="116" height="38" rx="6" className="sq-arch-node" />
                        <text x="16" y="80" className="sq-arch-text">TraceAgent</text>
                        <text x="16" y="93" className="sq-arch-meta">Founder, OSS</text>

                        <rect x="196" y="24" width="120" height="68" rx="7" className="sq-arch-node" />
                        <text x="208" y="43" className="sq-arch-text">Matched Grants</text>
                        <text x="208" y="58" className="sq-arch-meta">Mozilla $50k</text>
                        <text x="208" y="72" className="sq-arch-meta">Cloudflare $100k</text>
                        <text x="208" y="84" className="sq-arch-meta">NLnet $35k</text>
                      </svg>
                    </div>

                    <div className="sq-stack-pills">
                      <span className="sq-stack-pill">TypeScript</span>
                      <span className="sq-stack-pill">AI Agents</span>
                      <span className="sq-stack-pill">SQLite</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ROW 02: Framed Conversational Workspace Stage Left, Text Right */}
        <div className="sq-flow-row sq-flow-row--reverse">
          <div className="sq-stage-plate sq-stage-plate--mist order-2 lg:order-1" aria-hidden="true">
            <div className="sq-stage02-inner">
              {/* Background graph window peek */}
              <div className="sq-stage02-back">
                <div className="sq-stage01-rail-head">Signal Graph</div>
                <svg viewBox="0 0 180 180" className="sq-arch-svg">
                  <path d="M26 36 C68 36, 72 68, 114 68" className="sq-arch-edge--live" />
                  <path d="M26 92 C68 92, 72 68, 114 68" className="sq-arch-edge" />
                  <path d="M26 144 C68 144, 72 126, 114 126" className="sq-arch-edge" />
                  <circle cx="26" cy="36" r="7" className="sq-arch-node--accent" />
                  <circle cx="26" cy="92" r="7" className="sq-arch-node" />
                  <circle cx="26" cy="144" r="7" className="sq-arch-node" />
                  <rect x="114" y="54" width="56" height="28" rx="6" className="sq-arch-node--accent" />
                  <text x="122" y="71" className="sq-arch-meta">9 open</text>
                  <rect x="114" y="112" width="56" height="28" rx="6" className="sq-arch-node" />
                  <text x="122" y="129" className="sq-arch-meta">$185k</text>
                </svg>
              </div>

              {/* Front overlapping conversational workspace window */}
              <div className="sq-stage02-front">
                <div className="sq-chat-user-row">
                  <div className="sq-chat-author">
                    <span>Maya Chen</span>
                    <span className="sq-chat-time">09:14 UTC</span>
                  </div>
                  <div className="sq-chat-user-bubble">
                    Show only non-dilutive grants above $25k that fit KiteSQL.
                  </div>
                </div>

                <div className="sq-chat-agent-row">
                  <span className="sq-chat-agent-badge">
                    <BrandMark variant="mark" size="sm" className="h-2.5 w-auto text-text-inverse" />
                  </span>
                  <div className="sq-chat-agent-body">
                    <div className="sq-chat-author">
                      <span>Sidequest</span>
                      <span className="sq-chat-time">Context.dev</span>
                    </div>
                    <div className="sq-chat-agent-text">
                      Matched 9 verified open calls totaling $185k with 3 expired dropped before
                      ranking. Top fit for KiteSQL:
                    </div>
                    <div className="sq-chat-metrics">
                      <span className="sq-chat-metrics-good">9 verified open</span>
                      <span>3 expired dropped</span>
                      <span>25 credits</span>
                    </div>

                    <div className="sq-chat-match-card">
                      <div className="sq-chat-match-top">
                        <span className="sq-chat-match-title">
                          Mozilla Builders Open AI Grant
                        </span>
                        <span className="sq-chat-match-score">98% match</span>
                      </div>
                      <div className="sq-chat-match-foot">
                        <div className="flex items-center gap-2 sq-chat-match-val">
                          <span>$50,000</span>
                          <span>Closes in 6d</span>
                        </div>
                        <span className="sq-chat-match-pill">Prep in chat</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="sq-flow-copy order-1 lg:order-2">
            <span className="sq-flow-num">02</span>
            <h3 className="sq-flow-title">Live Builder-to-Opportunity graph &amp; chat</h3>
            <p className="sq-flow-desc">
              Explore how every repo and startup maps to open grants, credits, and fellowships.
              Paste more links or filter matches naturally inside one conversational workspace.
            </p>
            <a href={primaryHref} className="sq-flow-link">
              <span>Open agent workspace</span>
              <Icon icon={ChevronRight} size={12} />
            </a>
          </div>
        </div>

        {/* ROW 03: Text Left, Framed Deep Prep + Deadline Gate Stage Right */}
        <div className="sq-flow-row">
          <div className="sq-flow-copy">
            <span className="sq-flow-num">03</span>
            <h3 className="sq-flow-title">Verified deadlines &amp; in-thread Deep Prep</h3>
            <p className="sq-flow-desc">
              Our strict UTC Deadline Gate drops closed calls before you ever see them. Generate
              100-credit Deep Prep Briefs with fit analysis, positioning, and draft starters right
              in chat.
            </p>
            <a href={primaryHref} className="sq-flow-link">
              <span>See Deep Prep Briefs</span>
              <Icon icon={ChevronRight} size={12} />
            </a>
          </div>

          <div className="sq-stage-plate sq-stage-plate--slate" aria-hidden="true">
            <div className="sq-stage03-inner">
              {/* Deep Prep Brief Document */}
              <div className="sq-stage03-doc">
                <div className="sq-verified-pill">
                  <span>Verified Open</span>
                  <span>Closes in 6d</span>
                </div>
                <div className="sq-doc-title">Mozilla Builders Open AI Grant</div>
                <div className="sq-doc-meta">
                  <span>98% match</span>
                  <span>$50,000 non-dilutive</span>
                  <span>Zero equity</span>
                </div>

                <div className="sq-doc-draft">
                  <div className="sq-doc-draft-head">
                    <span>Application opener draft</span>
                    <span className="sq-doc-copy-pill">Copy draft</span>
                  </div>
                  <div>
                    KiteSQL brings sub-millisecond local SQLite indexing to open-source AI agent
                    workflows with 1,240 GitHub stars and zero cloud lock-in...
                  </div>
                </div>
              </div>

              {/* Overlapping Deadline Gate & Fit Verification Satellite */}
              <div className="sq-stage03-satellite">
                <div className="sq-sat-head">
                  <span>UTC Deadline Gate</span>
                  <span className="sq-sat-score">4 / 4 checks</span>
                </div>
                <div className="sq-sat-row">
                  <span className="sq-sat-dot" />
                  <span>Official portal verified HTTP 200</span>
                </div>
                <div className="sq-sat-row">
                  <span className="sq-sat-dot" />
                  <span>Cutoff confirmed, 6 days left</span>
                </div>
                <div className="sq-sat-row">
                  <span className="sq-sat-dot sq-sat-dot--blue" />
                  <span>KiteSQL proof points mapped</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
