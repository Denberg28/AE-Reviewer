import pkg from '../../../package.json' with { type: 'json' };
import { SUBJECTS } from '../../data/subjects.js';
import { store } from '../state.js';
import { icon } from '../components/icons.js';

const AE_CREST_SVG = `
  <svg class="about-logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="56" height="56" role="img" aria-label="AE Reviewer">
    <defs>
      <linearGradient id="aboutAeBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#122B5E"/>
        <stop offset="100%" stop-color="#07142B"/>
      </linearGradient>
    </defs>
    <rect x="8" y="8" width="496" height="496" rx="112" fill="url(#aboutAeBg)"/>
    <rect x="30" y="30" width="452" height="452" rx="90" fill="none" stroke="#FFFFFF" stroke-opacity="0.24" stroke-width="6"/>
    <text x="256" y="286" text-anchor="middle" fill="#FFFFFF" font-family="Segoe UI, Inter, DejaVu Sans, Arial, sans-serif" font-weight="800" font-size="196" letter-spacing="6">AE</text>
    <path d="M108 358 C158 326, 256 322, 406 346 C318 352, 212 362, 108 358 Z" fill="#FFFFFF"/>
    <path d="M148 390 C226 382, 314 380, 384 386" fill="none" stroke="#93B4E8" stroke-width="10" stroke-linecap="round"/>
  </svg>
`;

export function renderAboutView(container) {
  const totalQuestions = store.getAllQuestions().length;
  const version = pkg.version || '1.1.0';

  container.innerHTML = `
    <div class="view-page about-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">About</h1>
          <p class="page-subtitle">Application details, authorship, and institutional licensing.</p>
        </div>
      </div>

      <!-- Formal Product Identity Card -->
      <section class="panel-card about-hero-card">
        <div class="about-brand-row">
          ${AE_CREST_SVG}
          <div class="about-brand-info">
            <div class="about-title-line">
              <h2>AE Reviewer</h2>
              <span class="pill-navy mono">v${version}</span>
            </div>
            <p class="about-tagline">
              Philippine Aeronautical Engineers Licensure Examination (PRC AELE) Desktop Reviewer
            </p>
          </div>
        </div>

        <div class="about-meta-grid">
          <div class="about-meta-item">
            <span class="about-meta-label">Developed By</span>
            <strong class="about-meta-value">Engr. Marlou T. Dy, MSc</strong>
          </div>
          <div class="about-meta-item">
            <span class="about-meta-label">Licensed For</span>
            <strong class="about-meta-value">Aeronautical Academy of the Philippines (AAP), Inc.</strong>
          </div>
          <div class="about-meta-item">
            <span class="about-meta-label">Built Via</span>
            <strong class="about-meta-value">Antigravity Neon</strong>
          </div>
          <div class="about-meta-item">
            <span class="about-meta-label">Year</span>
            <strong class="about-meta-value mono">2026</strong>
          </div>
        </div>
      </section>

      <!-- Institutional License Notice -->
      <section class="panel-card about-license-card">
        <div class="panel-head">
          <div class="about-sec-title">
            <span class="sub-icon-inline">${icon('shield')}</span>
            <h2>Institutional License &amp; Authorized Use</h2>
          </div>
          <span class="pill-quiet">Exclusive Institutional Use</span>
        </div>

        <div class="about-license-body">
          <p>
            This software is licensed exclusively for the authorized academic, faculty, and student licensure review use of
            <strong>Aeronautical Academy of the Philippines (AAP), Inc.</strong>
          </p>
          <p class="muted">
            Unauthorized copying, public redistribution, resale, or external commercial deployment outside the Aeronautical Academy of the Philippines (AAP), Inc. is strictly prohibited without prior written authorization.
          </p>
        </div>
      </section>

      <!-- System Overview -->
      <section class="panel-card">
        <div class="panel-head">
          <h2>System Overview</h2>
        </div>

        <div class="about-specs-grid">
          <div class="about-spec-row">
            <span class="about-spec-k">Exam Blueprint</span>
            <span class="about-spec-v">${SUBJECTS.length} PRC AELE Subjects &middot; 3-Day Curriculum (100% Weight)</span>
          </div>
          <div class="about-spec-row">
            <span class="about-spec-k">Loaded Question Bank</span>
            <span class="about-spec-v mono">${totalQuestions} active items</span>
          </div>
          <div class="about-spec-row">
            <span class="about-spec-k">Data &amp; Privacy</span>
            <span class="about-spec-v">100% offline desktop storage &mdash; progress and banks remain local on this device</span>
          </div>
          <div class="about-spec-row">
            <span class="about-spec-k">Review Scope</span>
            <span class="about-spec-v">Self-paced practice benchmark only; does not constitute an official PRC board rating</span>
          </div>
        </div>
      </section>

      <footer class="about-legal-footer">
        &copy; 2026 Engr. Marlou T. Dy, MSc &middot; Licensed exclusively for Aeronautical Academy of the Philippines (AAP), Inc. &middot; Built via Antigravity Neon
      </footer>
    </div>
  `;
}
