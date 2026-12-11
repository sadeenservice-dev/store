export type ExplainKind = 'ui' | 'backend';

export interface ExplainEntry {
  id: string;
  title: string;
  kind: ExplainKind;
  why: string;
  how: string[];
  codeFile: string;
  codeLines: [number, number];
  tradeoffs: string;
  prev: string;
  next: string;
  apiEndpoint?: string;
}

export const EXPLANATIONS: Record<string, ExplainEntry> = {
  'nav-cart-counter': {
    id: 'nav-cart-counter',
    title: 'Sticky Navigation & Live Cart Counter',
    kind: 'ui',
    why: 'I wanted the header to stay weightless at the top of the page and only frost over once scrolling starts, keeping the store calm and keeping the live cart count visible without shouting.',
    how: [
      'Component: Header.tsx tracks window.scrollY > 18 with a passive scroll listener.',
      'State: cartCount is derived via getCartCount(cartItems) using tabular numerals.',
      'Layout: 3-zone flex row prevents wrapping down to 768px and collapses cleanly to a mobile drawer.',
    ],
    codeFile: 'src/components/Header.tsx',
    codeLines: [38, 56],
    tradeoffs:
      'I chose a passive scroll listener that hides the bar on scroll down and restores it on scroll up, leaving a 44px touch menu sheet for phones instead of cramped desktop links.',
    prev: 'site-footer',
    next: 'theme-switch',
  },
  'theme-switch': {
    id: 'theme-switch',
    title: 'Light & Dark Theme CSS Variables',
    kind: 'ui',
    why: 'Shoppers inspect hardware finishes in different lighting, and engineers read code at night. Supporting both themes through semantic CSS variables avoids flash-of-unstyled-theme on reload.',
    how: [
      'Boot: An inline script in index.html reads localStorage ("orbia_theme") before first paint.',
      'Tokens: html.dark overrides --nv-paper, --nv-surface, --nv-ink, and --nv-accent in index.css.',
      'Safety: All localStorage reads/writes sit inside try/catch for restricted browsing modes.',
    ],
    codeFile: 'src/App.tsx',
    codeLines: [269, 284],
    tradeoffs:
      'Using CSS custom properties instead of duplicating Tailwind dark: classes on every node kept styling compact. I would add a 3-way System / Light / Dark selector later.',
    prev: 'nav-cart-counter',
    next: 'hero-animation',
  },
  'hero-animation': {
    id: 'hero-animation',
    title: 'Scroll & Tap-Separated Inline SVG Hero',
    kind: 'ui',
    why: 'Rather than scattering animations everywhere, I focused on one tactile hero moment that reveals the 40mm beryllium driver layers. It runs on scroll on desktop and uses a tap-to-explode toggle with a gentle idle float on phones.',
    how: [
      'Desktop: Hero.tsx maps window.scrollY / 360 into explodeProgress via requestAnimationFrame.',
      'Mobile: Replaces heavy scroll-jacking with a lightweight tap-to-explode toggle and off-screen IntersectionObserver pause.',
      'Accessibility: Checks prefers-reduced-motion and locks explodeProgress to 0 when enabled.',
    ],
    codeFile: 'src/components/Hero.tsx',
    codeLines: [60, 79],
    tradeoffs:
      'Inline SVG avoids loading a multi-megabyte 3D engine or 16 static PNG renders, keeping mobile LCP fast while giving touch users deterministic tap feedback.',
    prev: 'theme-switch',
    next: 'floating-product-card',
  },
  'floating-product-card': {
    id: 'floating-product-card',
    title: 'Floating Glass Featured Product Pill',
    kind: 'ui',
    why: 'Product landing pages often bury the primary item under long paragraphs. Anchoring a frosted summary card at the bottom of the hero stage gives immediate price context and a 44px+ tap target.',
    how: [
      'Responsive: Pinned full-width at the bottom of the mobile hero stage and floated cleanly on tablet/desktop.',
      'Action: Clicking Shop calls onShopFeatured(heroColor), scrolling to ORBIA One with the previewed finish selected.',
    ],
    codeFile: 'src/components/Hero.tsx',
    codeLines: [216, 235],
    tradeoffs:
      'Pinning full-width on narrow phones avoids occluding the scaled headphone SVG while keeping a clean floating card on wider viewports.',
    prev: 'hero-animation',
    next: 'benefits-strip',
  },
  'benefits-strip': {
    id: 'benefits-strip',
    title: 'Concrete Metrics Benefits Strip',
    kind: 'ui',
    why: 'Vague marketing claims erode trust. Placing four concrete numbers (40mm drivers, 250 g weight, 40-hour battery, and $250 free shipping) right below the hero answers core buyer questions in seconds.',
    how: [
      'Component: BenefitsStrip.tsx renders a 4-column CSS grid collapsing to 2 and 1 columns on narrow viewports.',
      'Icons: Custom 1.5px stroke inline SVG icons inherit currentColor cleanly across themes.',
    ],
    codeFile: 'src/components/BenefitsStrip.tsx',
    codeLines: [31, 49],
    tradeoffs:
      'Keeping the strip static avoids distracting tickers or carousels. In production, the $250 threshold would pull from the same shared constant rendered in the cart.',
    prev: 'floating-product-card',
    next: 'product-cards',
  },
  'product-cards': {
    id: 'product-cards',
    title: 'Bento Grid Product Cards',
    kind: 'ui',
    why: 'A rigid 4-column grid makes flagship and travel models feel identical. Using asymmetric 7/5 and 6/6 bento spans signals hierarchy naturally while keeping every purchase module aligned.',
    how: [
      'Mobile: Horizontal scroll-snap track (w-[84vw]) lets the next model peek ~12% with 44px dot pagination.',
      'Desktop: Asymmetric lg:col-span-7 / 5 and 6 / 6 Bento grid hydrated from GET /api/products.',
      'Honesty: Displays a clearly labeled sample rating with zero fake review counts or urgency timers.',
    ],
    codeFile: 'src/components/BestsellersBento.tsx',
    codeLines: [100, 119],
    tradeoffs:
      'A snap carousel keeps vertical scroll short on phones while preserving the editorial Bento hierarchy at tablet and desktop widths.',
    prev: 'benefits-strip',
    next: 'quick-view-specs',
    apiEndpoint: 'GET /api/products',
  },
  'quick-view-specs': {
    id: 'quick-view-specs',
    title: 'Tap & Hover Quick-View Specs',
    kind: 'ui',
    why: 'Hardware buyers want acoustic specs without navigating away to a separate page. Touch devices get an explicit 44px Specs toggle button while pointer users also get hover/focus-within reveal.',
    how: [
      'Touch: Tapping "Specs" toggles openSpecsMap[product.id] with aria-expanded.',
      'Desktop: Uses @media (hover: hover) group-hover and group-focus-within transitions.',
    ],
    codeFile: 'src/components/BestsellersBento.tsx',
    codeLines: [156, 174],
    tradeoffs:
      'Pairing an explicit touch button with desktop hover avoids any hover-only trap on phones while keeping desktop cards uncluttered.',
    prev: 'product-cards',
    next: 'colorway-swatches',
  },
  'colorway-swatches': {
    id: 'colorway-swatches',
    title: 'Live CSS-Variable Colorway Swatches',
    kind: 'ui',
    why: 'Waiting for network images on every color click breaks the tactile feel. Large 40px swatches inside 44px tap areas swap shell, yoke, and cushion tokens instantaneously alongside visible color text.',
    how: [
      'State: selectedColors maps each productId to midnight, stone, sage, or sky.',
      'Styling: index.css defines --hp-shell, --hp-metal, and --hp-cushion tokens per colorway class.',
      'Touch & A11y: 44x44px hit buttons with aria-pressed and live color name text label.',
    ],
    codeFile: 'src/components/BestsellersBento.tsx',
    codeLines: [220, 239],
    tradeoffs:
      'CSS-driven vector colorways keep switches at 0ms latency, whereas studio photography would require preloading 16 high-DPI assets.',
    prev: 'quick-view-specs',
    next: 'add-to-cart-btn',
  },
  'add-to-cart-btn': {
    id: 'add-to-cart-btn',
    title: 'Dual-Mode Add to Cart Action',
    kind: 'ui',
    why: 'Guests should never hit a login wall just to add headphones to a bag, while signed-in shoppers expect their bag to follow them across devices. One action handles both cleanly.',
    how: [
      'Guest path: Updates React state and persists to localStorage ("orbia_cart_v1") via addItemToCart.',
      'Signed-in path: Dispatches POST /api/cart/items with CSRF header and validates variant stock in SQLite.',
      'Feedback: Opens the CartDrawer bottom sheet immediately so quantity and shipping progress are visible.',
    ],
    codeFile: 'src/App.tsx',
    codeLines: [334, 350],
    tradeoffs:
      'Optimistic updates feel faster, so if a signed-in server call fails due to offline status it falls back gracefully to local state.',
    prev: 'colorway-swatches',
    next: 'api-cart-route',
    apiEndpoint: 'POST /api/cart/items',
  },
  'cart-drawer': {
    id: 'cart-drawer',
    title: 'Mobile Bottom Sheet & Slide-Over Cart',
    kind: 'ui',
    why: 'Redirecting to a /cart page interrupts browsing momentum. On phones it slides up as a 90dvh swipe-down bottom sheet with sticky checkout CTA; on desktop it docks to the right.',
    how: [
      'Touch gesture: Tracks touch deltaY > 72 on the drag handle to dismiss smoothly.',
      'Ergonomics: Free-shipping meter sits pinned at the top and Checkout CTA stays sticky at the bottom.',
    ],
    codeFile: 'src/features/cart/CartDrawer.tsx',
    codeLines: [188, 207],
    tradeoffs:
      'Keeping bag and checkout in one responsive sheet minimizes route jumps and keeps primary actions within thumb reach.',
    prev: 'api-cart-route',
    next: 'free-shipping-bar',
  },
  'free-shipping-bar': {
    id: 'free-shipping-bar',
    title: 'Threshold-Safe Free-Shipping Progress Bar',
    kind: 'ui',
    why: 'Seeing "$1 away from free shipping" motivates bundle additions, unless rounding makes a $249 cart look 100% full. I explicitly capped unfinished bars at 99% and unit-tested the boundary.',
    how: [
      'Pure logic: calculateFreeShippingProgress in storeLogic.ts compares subtotal against $250.',
      'Boundary rule: percent = unlocked ? 100 : Math.min(99, rawPercent).',
    ],
    codeFile: 'src/utils/storeLogic.ts',
    codeLines: [104, 120],
    tradeoffs:
      'Pure unit-tested calculation guarantees UI copy and server shipping fees ($12 below $250) always match.',
    prev: 'cart-drawer',
    next: 'checkout-flow',
  },
  'checkout-flow': {
    id: 'checkout-flow',
    title: 'Stripe Test Mode Checkout & Webhooks',
    kind: 'ui',
    why: 'Portfolio visitors need to test real order creation and webhook settlement without risking real card data. Labeling "Test mode, no real payments" keeps the boundary transparent.',
    how: [
      'Step 1: Submits shipping form to POST /api/checkout, locking stock inside SQLite BEGIN IMMEDIATE.',
      'Step 2: Starts a Stripe Test session (or deterministic test session when keys are omitted).',
      'Step 3: Webhook button triggers POST /api/webhooks/stripe to verify and flip order status to paid idempotently via webhook_events.',
    ],
    codeFile: 'src/features/cart/CartDrawer.tsx',
    codeLines: [136, 155],
    tradeoffs:
      'Providing a deterministic webhook simulator lets evaluators complete the full lifecycle with zero Stripe CLI setup, while supporting live Stripe test keys when configured.',
    prev: 'free-shipping-bar',
    next: 'db-inventory-lock',
    apiEndpoint: 'POST /api/checkout',
  },
  'collection-cards': {
    id: 'collection-cards',
    title: 'Intent-Based Collection Cards',
    kind: 'ui',
    why: 'Not every buyer shops by model number. Many start from a listening context like commuting or studio mixing. Tall collection cards route directly to the matching product and colorway.',
    how: [
      'Component: CollectionsSection.tsx renders four tall portrait cards with a bottom label bar.',
      'Interaction: Clicking a card triggers jumpToProduct(targetProductId, colorway) and briefly rings the card.',
    ],
    codeFile: 'src/components/CollectionsSection.tsx',
    codeLines: [28, 46],
    tradeoffs:
      'Using jumpToProduct keeps the entire discovery flow single-page instead of fragmenting inventory into thin category pages.',
    prev: 'add-to-cart-btn',
    next: 'comparison-table',
  },
  'comparison-table': {
    id: 'comparison-table',
    title: 'Responsive Stacked & Sticky Comparison',
    kind: 'ui',
    why: 'Wide spec tables force tiny text or sideways page scrolling on a phone. Stacked model cards keep phones crisp while a sticky first column locks spec labels on tablets and desktops.',
    how: [
      'Mobile: Renders stacked specification cards per model with 48px Add-to-Cart buttons.',
      'Desktop: Uses overflow-x-auto on the card wrapper and sticky left-0 column headers inside.',
    ],
    codeFile: 'src/components/ComparisonTable.tsx',
    codeLines: [104, 123],
    tradeoffs:
      'Using overflow-x: clip on the document instead of overflow-x: hidden ensures sticky table headers keep working cleanly.',
    prev: 'collection-cards',
    next: 'anc-toggle',
  },
  'anc-toggle': {
    id: 'anc-toggle',
    title: 'Interactive ANC On/Off Acoustic Demo',
    kind: 'ui',
    why: 'Audio hardware is hard to convey visually. Toggling ANC On vs. Transparency switches subtle acoustic wave paths in the SVG and updates the dB attenuation readout live.',
    how: [
      'State: FeatureSpotlight.tsx holds ancEnabled boolean state synced to HeadphoneSvg ancState prop.',
      'Accessibility: Uses aria-pressed on both buttons and updates the -42 dB / 0 dB readout.',
    ],
    codeFile: 'src/components/FeatureSpotlight.tsx',
    codeLines: [5, 24],
    tradeoffs:
      'Visualizing isolation waves avoids auto-playing intrusive Web Audio tracks while still making the acoustic feature interactive.',
    prev: 'comparison-table',
    next: 'faq-accordion',
  },
  'faq-accordion': {
    id: 'faq-accordion',
    title: 'Accessible Specification FAQ Accordion',
    kind: 'ui',
    why: 'Return policies, warranty scope, and wired USB-C questions are final conversion blockers. Grouping them in an expandable accordion keeps page height disciplined.',
    how: [
      'State: Tracks a single openId string so expanding one question smoothly collapses the previous.',
      'ARIA: Wires aria-expanded, aria-controls, and region aria-labelledby to each button.',
    ],
    codeFile: 'src/components/FaqSection.tsx',
    codeLines: [25, 44],
    tradeoffs:
      'Allowing one open item at a time minimizes vertical sprawl; multi-expand would be a one-line change to a Set.',
    prev: 'anc-toggle',
    next: 'newsletter-form',
  },
  'newsletter-form': {
    id: 'newsletter-form',
    title: 'Concept Newsletter Validation Form',
    kind: 'ui',
    why: 'Portfolio visitors expect a working form interaction, but a concept project should never silently collect or leak real visitor emails.',
    how: [
      'Validation: Uses validateNewsletterEmail in storeLogic.ts with role="status" inline feedback.',
      'Privacy: Explicitly discloses that no email is stored or transmitted.',
    ],
    codeFile: 'src/utils/storeLogic.ts',
    codeLines: [182, 194],
    tradeoffs:
      'Client-side validation demonstrates error/success states cleanly without requiring an external ESP integration.',
    prev: 'faq-accordion',
    next: 'site-footer',
  },
  'site-footer': {
    id: 'site-footer',
    title: 'Editorial Footer & Honest Scope Note',
    kind: 'ui',
    why: 'A portfolio storefront must state clearly that it is a concept project, while offering direct navigation to Account order history and the Admin console.',
    how: [
      'Structure: 4-column link grid with keyboard-accessible buttons wired to onNavigateView.',
      'Disclosure: Closes with "Concept project. Not a real store." and stack attribution.',
    ],
    codeFile: 'src/components/NewsletterFooter.tsx',
    codeLines: [88, 107],
    tradeoffs:
      'Using buttons with 44px row hit targets instead of dead # links ensures every footer item is thumb-friendly and routes cleanly.',
    prev: 'newsletter-form',
    next: 'nav-cart-counter',
  },
  'admin-console-auth': {
    id: 'admin-console-auth',
    title: 'Role-Gated Admin Console & First-Run Bootstrap',
    kind: 'ui',
    why: 'Hardcoding default admin passwords in source control is a major security anti-pattern. Instead, the Admin console uses first-run claim setup when unconfigured and enforces admin role checks server-side.',
    how: [
      'Auth: POST /api/admin/bootstrap creates the first admin user with salted scrypt only if no admin exists.',
      'Capabilities: Lets admins update variant stock, edit prices, create new models, and transition order statuses.',
    ],
    codeFile: 'src/features/admin/AdminPage.tsx',
    codeLines: [91, 109],
    tradeoffs:
      'First-run bootstrap keeps fresh clones zero-config and secure; in production teams, I would pair it with SSO / OIDC claims.',
    prev: 'db-inventory-lock',
    next: 'zod-validation',
    apiEndpoint: 'GET /api/admin/overview',
  },
  'api-cart-route': {
    id: 'api-cart-route',
    title: 'Backend: Dual Guest & Auth Cart API',
    kind: 'backend',
    why: 'Guests should never lose their bag when they create an account at checkout. Both authenticated users and signed HttpOnly guest_token cookies persist bags in SQLite and merge atomically on sign-in.',
    how: [
      'Routes: POST /api/cart/items persists line items by user_id or signed orbia_guest_cart cookie; POST /api/cart/merge combines guest items on login.',
      'Guard: Clamps quantities (1..10) and caps against real SQLite variant stock before saving.',
    ],
    codeFile: 'src/server/app.ts',
    codeLines: [546, 565],
    tradeoffs:
      'Using signed guest cart cookies plus localStorage offline fallback keeps checkout smooth without requiring an account.',
    prev: 'add-to-cart-btn',
    next: 'cart-drawer',
    apiEndpoint: 'POST /api/cart/items',
  },
  'db-catalog-query': {
    id: 'db-catalog-query',
    title: 'Backend: Parameterized SQLite Catalog Query',
    kind: 'backend',
    why: 'Prices and stock counts shown on cards must come from one single database source so admin edits reflect immediately across the storefront.',
    how: [
      'Database: Uses Node 22 built-in node:sqlite with prepared statements and relational foreign keys.',
      'Parity: prisma/schema.prisma and migrations/0001_init mirror the exact multi-tenant tables for PostgreSQL deployment.',
    ],
    codeFile: 'src/server/app.ts',
    codeLines: [393, 411],
    tradeoffs:
      'Node built-in SQLite removes C++ native-addon friction locally, trading multi-writer horizontal scaling until swapped to Postgres.',
    prev: 'product-cards',
    next: 'zod-validation',
    apiEndpoint: 'GET /api/products',
  },
  'db-inventory-lock': {
    id: 'db-inventory-lock',
    title: 'Backend: Atomic BEGIN IMMEDIATE Inventory Lock',
    kind: 'backend',
    why: 'If two shoppers click Checkout at the exact same millisecond for the last unit, a naive read-then-write oversells. Locking inside BEGIN IMMEDIATE guarantees strict serialization.',
    how: [
      'Transaction: createOrderAtomic executes BEGIN IMMEDIATE, checks stock >= qty, and runs UPDATE ... WHERE stock >= ?.',
      'Rollback: InsufficientStockError rolls back cleanly and returns HTTP 409 Conflict.',
    ],
    codeFile: 'src/server/inventoryService.ts',
    codeLines: [769, 787],
    tradeoffs:
      'Write locks serialize checkout bursts cleanly for SQLite; under Postgres at scale I would switch to SELECT ... FOR UPDATE.',
    prev: 'checkout-flow',
    next: 'admin-console-auth',
    apiEndpoint: 'POST /api/checkout',
  },
  'zod-validation': {
    id: 'zod-validation',
    title: 'Backend: Zod Input Validation & Security Guards',
    kind: 'backend',
    why: 'Client validation is purely for user feedback. Every API boundary must reject malformed payloads, forged session cookies, and CSRF requests before touching SQLite.',
    how: [
      'Schemas: Zod validates emails, shipping addresses, SKU quantities, and webhook payloads.',
      'Security: security.ts enforces scrypt hashes, timing-safe HMAC verification, rate limits, and Origin/X-Requested-With CSRF checks.',
    ],
    codeFile: 'src/server/security.ts',
    codeLines: [31, 48],
    tradeoffs:
      'Centralizing validation in schemas.ts keeps route handlers concise and easy to unit-test.',
    prev: 'admin-console-auth',
    next: 'demo-admin-banner',
  },
  'demo-admin-banner': {
    id: 'demo-admin-banner',
    title: 'Demo Sandbox: Zero-Friction Tenant Isolation & RBAC',
    kind: 'backend',
    why: 'Visitors should test every admin flow in one click without logging in, yet never alter the shared catalog or leak another visitor’s edits. A separate demo_admin session mints a private SQLite tenant on arrival.',
    how: [
      'Role separation: demo_admin is resolved from a dedicated HMAC HttpOnly cookie (orbia_demo_session) and signed X-Orbia-Demo-Token header, completely separate from real customer or admin auth.',
      'Data layer guard: Every repository function requires a branded TenantContext and filters every query by tenant_id = ctx.tenantId.',
      'Storefront sync: GET /api/products serves that visitor’s own tenant-scoped products when their sandbox session is present.',
    ],
    codeFile: 'src/server/app.ts',
    codeLines: [342, 355],
    tradeoffs:
      'Row-level tenant scoping in SQLite with ON DELETE CASCADE gives instant isolation without spawning per-visitor database files.',
    prev: 'zod-validation',
    next: 'demo-dashboard-metrics',
    apiEndpoint: 'POST /api/demo-admin/session',
  },
  'demo-dashboard-metrics': {
    id: 'demo-dashboard-metrics',
    title: 'Demo Analytics & Simulated Order Flow',
    kind: 'backend',
    why: 'Static screenshots of charts don’t prove end-to-end state updates. Every simulated customer order decrements real tenant stock, updates KPIs and the 7d/30d SVG chart, and previews the email without sending real mail.',
    how: [
      'Transaction: simulateDemoCustomerOrder locks stock with BEGIN IMMEDIATE and updates stock WHERE tenant_id = ? AND stock >= ?.',
      'Safety: Outbound SMTP is disabled; order status transitions return an in-app DemoEmailPreview object instead.',
    ],
    codeFile: 'src/server/demoRepository.ts',
    codeLines: [1421, 1440],
    tradeoffs:
      'Rendering a custom inline SVG bar chart avoids heavy charting bundles and adapts directly to the warm limestone/cobalt CSS variables.',
    prev: 'demo-admin-banner',
    next: 'demo-products-crud',
    apiEndpoint: 'POST /api/demo-admin/simulate-order',
  },
  'demo-products-crud': {
    id: 'demo-products-crud',
    title: 'Type-Safe Tenant Scoping & Quota Guardrails',
    kind: 'backend',
    why: 'Opening write access to the internet requires tight abuse guardrails. Demo tenants cap products at 50, cap orders at 200, sanitize HTML tags, and swap file uploads for deterministic studio SVG presets.',
    how: [
      'Type guard: Branded TenantId prevents passing raw user strings directly into repository SQL.',
      'Undo safety: Deleting a product sets deleted_at (soft delete) and displays an 8-second Undo toast backed by POST /api/demo-admin/products/:id/restore.',
    ],
    codeFile: 'src/server/demoRepository.ts',
    codeLines: [9, 24],
    tradeoffs:
      'Soft-delete + 8s Undo recovers accidental clicks instantly without storing duplicate undo snapshots in client memory.',
    prev: 'demo-dashboard-metrics',
    next: 'demo-stock-transaction',
    apiEndpoint: 'POST /api/demo-admin/products',
  },
  'demo-stock-transaction': {
    id: 'demo-stock-transaction',
    title: 'Optimistic Variant Stock Updates',
    kind: 'ui',
    why: 'Inventory editors feel sluggish when every stepper tap waits for a round-trip. Inline stock updates patch React state immediately while persisting via PATCH /api/demo-admin/variants/:id and rolling back on error.',
    how: [
      'UI: DemoAdminConsole.tsx updates overview and stockDrafts optimistically before awaiting the API response.',
      'Sync: After saving, onCatalogMutated refreshes the visitor’s storefront product state.',
    ],
    codeFile: 'src/features/admin/DemoAdminConsole.tsx',
    codeLines: [846, 865],
    tradeoffs:
      'Optimistic state is reconciled immediately against server state on success or failure so stale numbers never linger.',
    prev: 'demo-products-crud',
    next: 'demo-orders-workflow',
    apiEndpoint: 'PATCH /api/demo-admin/variants/:id',
  },
  'demo-orders-workflow': {
    id: 'demo-orders-workflow',
    title: 'Order Timeline & 24h Automatic Cleanup',
    kind: 'backend',
    why: 'Every demo sandbox should feel complete, from fulfillment status timelines to printable packing slips, while automatically sweeping expired visitor data so SQLite never grows unbounded.',
    how: [
      'Cleanup: startDemoCleanupJob runs hourly with timer.unref() (plus POST /api/cron/cleanup-demos) and removes expired rows via DELETE FROM tenants WHERE kind = \'demo\' AND expires_at <= now.',
      'Cascade: Foreign keys with ON DELETE CASCADE purge child products, variants, customers, and orders in one statement.',
    ],
    codeFile: 'src/server/demoRepository.ts',
    codeLines: [560, 579],
    tradeoffs:
      'An in-process unref() cleanup timer keeps the single-process Node server self-cleaning without requiring an external cron daemon.',
    prev: 'demo-stock-transaction',
    next: 'demo-inventory-bulk',
    apiEndpoint: 'PATCH /api/demo-admin/orders/:id',
  },
  'demo-inventory-bulk': {
    id: 'demo-inventory-bulk',
    title: 'Atomic Bulk Stock Transaction',
    kind: 'backend',
    why: 'Batch-editing 16 variants must never leave half the finishes updated if one variant ID is invalid or belongs to another tenant. Everything runs inside a single BEGIN IMMEDIATE transaction.',
    how: [
      'Validation: Zod verifies the updates array and routes register /variants/bulk-stock and /api/admin/inventory ahead of :id.',
      'Atomicity: bulkUpdateDemoStock verifies every variant belongs to ctx.tenantId before committing, rolling back all changes on any error.',
    ],
    codeFile: 'src/server/demoRepository.ts',
    codeLines: [1338, 1357],
    tradeoffs:
      'Express route ordering puts the static /variants/bulk-stock route ahead of :id so batch saves never collide with single-variant updates.',
    prev: 'demo-orders-workflow',
    next: 'demo-customers-directory',
    apiEndpoint: 'PATCH /api/demo-admin/variants/bulk-stock',
  },
  'demo-customers-directory': {
    id: 'demo-customers-directory',
    title: 'Synthetic Customer Directory & PII Isolation',
    kind: 'ui',
    why: 'Visitors inspecting orders expect a realistic customer list with spend totals and order history, yet a public demo must never expose real shopper emails or addresses.',
    how: [
      'Seed data: Each tenant clones 25 fictional @demo.orbia.example profiles and 30 orders distributed over 30 days.',
      'Query scope: Real authenticated users remain isolated from synthetic tenant customer rows.',
    ],
    codeFile: 'src/features/admin/DemoAdminConsole.tsx',
    codeLines: [2267, 2281],
    tradeoffs:
      'Shipping deterministic synthetic profiles avoids leaking real PII while still powering authentic order-history drilldowns.',
    prev: 'demo-inventory-bulk',
    next: 'demo-sandbox-limits',
    apiEndpoint: 'GET /api/demo-admin/overview',
  },
  'demo-sandbox-limits': {
    id: 'demo-sandbox-limits',
    title: 'Sandbox Quotas, Disabled Controls & Tenant Logs',
    kind: 'ui',
    why: 'Public write sandboxes need strict resource caps and transparent boundaries so visitors can see which production actions are intentionally disabled and trace every API call.',
    how: [
      'Quotas: Enforces 50 products and 200 orders per tenant with preset studio SVG silhouettes replacing uploads.',
      'Observability: Renders per-tenant api_logs records alongside clear Disabled in demo production cards.',
    ],
    codeFile: 'src/features/admin/DemoAdminConsole.tsx',
    codeLines: [3184, 3202],
    tradeoffs:
      'Showing disabled production rows with clear explanations teaches security posture rather than silently hiding admin controls.',
    prev: 'demo-customers-directory',
    next: 'db-catalog-query',
    apiEndpoint: 'GET /api/demo-admin/overview',
  },
};

export const GUIDED_TOUR_IDS: string[] = [
  'hero-animation',
  'product-cards',
  'colorway-swatches',
  'add-to-cart-btn',
  'cart-drawer',
  'checkout-flow',
  'db-inventory-lock',
  'admin-console-auth',
];
