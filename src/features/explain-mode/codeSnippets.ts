import adminPageRaw from '../admin/AdminPage.tsx?raw';
import cartDrawerRaw from '../cart/CartDrawer.tsx?raw';
import benefitsRaw from '../../components/BenefitsStrip.tsx?raw';
import bestsellersRaw from '../../components/BestsellersBento.tsx?raw';
import collectionsRaw from '../../components/CollectionsSection.tsx?raw';
import comparisonRaw from '../../components/ComparisonTable.tsx?raw';
import faqRaw from '../../components/FaqSection.tsx?raw';
import spotlightRaw from '../../components/FeatureSpotlight.tsx?raw';
import headerRaw from '../../components/Header.tsx?raw';
import heroRaw from '../../components/Hero.tsx?raw';
import footerRaw from '../../components/NewsletterFooter.tsx?raw';
import serverAppRaw from '../../server/app.ts?raw';
import inventoryServiceRaw from '../../server/inventoryService.ts?raw';
import securityRaw from '../../server/security.ts?raw';
import storeLogicRaw from '../../utils/storeLogic.ts?raw';
import appTsxRaw from '../../App.tsx?raw';

const SOURCE_MAP: Record<string, string> = {
  'src/App.tsx': appTsxRaw,
  'src/components/Header.tsx': headerRaw,
  'src/components/Hero.tsx': heroRaw,
  'src/components/BenefitsStrip.tsx': benefitsRaw,
  'src/components/BestsellersBento.tsx': bestsellersRaw,
  'src/components/CollectionsSection.tsx': collectionsRaw,
  'src/components/ComparisonTable.tsx': comparisonRaw,
  'src/components/FeatureSpotlight.tsx': spotlightRaw,
  'src/components/FaqSection.tsx': faqRaw,
  'src/components/NewsletterFooter.tsx': footerRaw,
  'src/features/cart/CartDrawer.tsx': cartDrawerRaw,
  'src/features/admin/AdminPage.tsx': adminPageRaw,
  'src/utils/storeLogic.ts': storeLogicRaw,
  'src/server/app.ts': serverAppRaw,
  'src/server/inventoryService.ts': inventoryServiceRaw,
  'src/server/security.ts': securityRaw,
};

const DEFAULT_REPO_URL = 'https://github.com/orbia-audio/orbia-storefront';

export function getCodeSlice(codeFile: string, codeLines: [number, number]): string {
  const raw = SOURCE_MAP[codeFile];
  if (!raw) {
    return `// Source file ${codeFile} could not be resolved at build time.`;
  }
  const lines = raw.split('\n');
  const start = Math.max(1, codeLines[0]);
  const end = Math.min(lines.length, codeLines[1], start + 19); // cap at 20 lines
  return lines.slice(start - 1, end).join('\n');
}

export function buildGithubUrl(codeFile: string, codeLines: [number, number]): string {
  const base =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_REPO_URL) ||
    DEFAULT_REPO_URL;
  return `${base.replace(/\/$/, '')}/blob/main/${codeFile}#L${codeLines[0]}-L${codeLines[1]}`;
}
