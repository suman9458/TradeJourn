import React from 'react';
import { LANDING_FAQS } from '../../data/demoLandingData';
import { getArticleBySlug } from '../../data/blogArticles';
import { normalizePathname } from '../../seo/seoHelpers';
import { SeoHead } from '../../seo/SeoHead';
import { PublicLayout } from './PublicLayout';
import { LandingPage } from './LandingPage';
import {
  AboutPage,
  AiTradingCoachPage,
  ContactPage,
  FeaturesPage,
  HowItWorksPage,
  LegalPage,
  NotFoundPage,
  TradingAnalyticsPage,
  TradingJournalPage
} from './FeaturePages';
import { BlogArticlePage, BlogListPage } from './BlogPages';

export const PublicRouter = ({
  currentPath = '/',
  onNavigate,
  theme = 'dark',
  onToggleTheme,
  isAuthenticated = false,
  onExploreDemo,
  demoLoading = false,
  omitSeoHead = false
}) => {
  const path = normalizePathname(currentPath);
  const article = path.startsWith('/blog/')
    ? getArticleBySlug(path.replace(/^\/blog\//, ''))
    : null;

  let pageNode = null;
  let seoFaqs = [];

  if (path === '/') {
    seoFaqs = LANDING_FAQS;
    pageNode = (
      <LandingPage
        onNavigate={onNavigate}
        onExploreDemo={onExploreDemo}
        demoLoading={demoLoading}
        theme={theme}
      />
    );
  } else if (path === '/features') {
    pageNode = (
      <FeaturesPage
        onNavigate={onNavigate}
        onExploreDemo={onExploreDemo}
        demoLoading={demoLoading}
      />
    );
  } else if (path === '/trading-journal') {
    pageNode = (
      <TradingJournalPage
        onNavigate={onNavigate}
        onExploreDemo={onExploreDemo}
        demoLoading={demoLoading}
      />
    );
  } else if (path === '/trading-analytics') {
    pageNode = <TradingAnalyticsPage onNavigate={onNavigate} />;
  } else if (path === '/ai-trading-coach') {
    pageNode = (
      <AiTradingCoachPage
        onNavigate={onNavigate}
        onExploreDemo={onExploreDemo}
        demoLoading={demoLoading}
      />
    );
  } else if (path === '/how-it-works') {
    pageNode = (
      <HowItWorksPage
        onNavigate={onNavigate}
        onExploreDemo={onExploreDemo}
        demoLoading={demoLoading}
      />
    );
  } else if (path === '/blog') {
    pageNode = <BlogListPage onNavigate={onNavigate} />;
  } else if (article) {
    seoFaqs = article.faqs || [];
    pageNode = <BlogArticlePage article={article} onNavigate={onNavigate} />;
  } else if (path === '/about') {
    pageNode = <AboutPage onNavigate={onNavigate} />;
  } else if (path === '/contact') {
    pageNode = <ContactPage onNavigate={onNavigate} />;
  } else if (path === '/privacy-policy') {
    pageNode = <LegalPage type="privacy" onNavigate={onNavigate} />;
  } else if (path === '/terms-and-conditions') {
    pageNode = <LegalPage type="terms" onNavigate={onNavigate} />;
  } else if (path === '/risk-disclaimer') {
    pageNode = <LegalPage type="risk" onNavigate={onNavigate} />;
  } else {
    pageNode = <NotFoundPage onNavigate={onNavigate} />;
  }

  return (
    <>
      {!omitSeoHead && (
        <SeoHead pathname={path} faqs={seoFaqs} article={article} />
      )}
      <PublicLayout
        currentPath={path}
        onNavigate={onNavigate}
        theme={theme}
        onToggleTheme={onToggleTheme}
        isAuthenticated={isAuthenticated}
        onExploreDemo={onExploreDemo}
        demoLoading={demoLoading}
      >
        {pageNode}
      </PublicLayout>
    </>
  );
};
