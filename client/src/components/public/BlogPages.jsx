import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Search,
  Share2
} from 'lucide-react';
import { BLOG_ARTICLES } from '../../data/blogArticles';
import { getPublicSiteUrl } from '../../seo/seoHelpers';

const CATEGORIES = ['All', 'Foundations', 'Analytics', 'Risk Management', 'Psychology & Review'];

export const BlogListPage = ({ onNavigate }) => {
  const [searchQuery, setSearchQuery] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('q') || '';
    }
    return '';
  });
  const [selectedCategory, setSelectedCategory] = useState('All');

  const handleNav = (e, path) => {
    if (!onNavigate) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BLOG_ARTICLES.filter((article) => {
      const catMatch = selectedCategory === 'All' || article.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        article.headline.toLowerCase().includes(q) ||
        article.description.toLowerCase().includes(q) ||
        article.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedCategory]);

  return (
    <div className="pub-page-wrap">
      <section className="pub-page-hero">
        <div className="pub-container">
          <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
            <a href="/" onClick={(e) => handleNav(e, '/')}>Home</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Blog &amp; Trading Guides</span>
          </nav>

          <span className="pub-kicker">Educational Resources</span>
          <h1>Trading Journal Guides &amp; Performance Analytics Library</h1>
          <p className="pub-page-lead">
            Practical, formula-accurate educational guides covering risk-to-reward math, win rate discipline, psychology tracking, and structured trade reviews.
          </p>

          <div className="pub-blog-controls">
            <div className="pub-blog-search">
              <Search size={16} aria-hidden="true" />
              <label htmlFor="blog-search-input" className="pub-sr-only">Search articles</label>
              <input
                id="blog-search-input"
                type="search"
                placeholder="Search trading journal topics, formulas, or guides..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="pub-blog-cats" role="group" aria-label="Filter articles by category">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`pub-demo-pill ${selectedCategory === cat ? 'active' : ''}`}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="pub-section">
        <div className="pub-container">
          {filteredArticles.length === 0 ? (
            <div className="pub-empty-box">
              <BookOpen size={24} />
              <h2>No articles match your search</h2>
              <p>Try clearing your filter or searching another trading analytics topic.</p>
              <button
                type="button"
                className="pub-btn pub-btn-secondary"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
              >
                Show All Articles
              </button>
            </div>
          ) : (
            <div className="pub-blog-grid">
              {filteredArticles.map((article) => (
                <article key={article.slug} className="pub-blog-card">
                  <div className="pub-blog-card-meta">
                    <span className="pub-feature-tag">{article.category}</span>
                    <span className="pub-blog-meta-item">
                      <Clock size={13} />
                      <span>{article.readingTimeMinutes} min read</span>
                    </span>
                  </div>
                  <h2>
                    <a href={article.path} onClick={(e) => handleNav(e, article.path)}>
                      {article.headline}
                    </a>
                  </h2>
                  <p>{article.description}</p>
                  <div className="pub-blog-card-footer">
                    <span className="pub-blog-meta-item">
                      <Calendar size={13} />
                      <span>Updated {article.updatedAt}</span>
                    </span>
                    <a href={article.path} onClick={(e) => handleNav(e, article.path)} className="pub-inline-cta">
                      <span>Read Guide</span>
                      <ArrowRight size={14} />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

export const BlogArticlePage = ({ article, onNavigate }) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);

  if (!article) return null;

  const siteUrl = getPublicSiteUrl();
  const fullUrl = `${siteUrl}${article.path}`;
  const encodedUrl = encodeURIComponent(fullUrl);
  const encodedTitle = encodeURIComponent(article.headline);

  const relatedArticles = BLOG_ARTICLES.filter((a) => a.slug !== article.slug).slice(0, 3);

  const handleNav = (e, path) => {
    if (!onNavigate) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleCopy = async () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(fullUrl);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } catch {
        // Clipboard unavailable
      }
    }
  };

  return (
    <div className="pub-page-wrap">
      <article className="pub-article-shell">
        <header className="pub-page-hero pub-article-hero">
          <div className="pub-container pub-article-container">
            <nav className="pub-breadcrumbs" aria-label="Breadcrumb">
              <a href="/" onClick={(e) => handleNav(e, '/')}>Home</a>
              <span aria-hidden="true">/</span>
              <a href="/blog" onClick={(e) => handleNav(e, '/blog')}>Blog</a>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{article.headline}</span>
            </nav>

            <div className="pub-article-meta-row">
              <span className="pub-feature-tag">{article.category}</span>
              <span>Published {article.publishedAt}</span>
              <span aria-hidden="true">•</span>
              <span>Updated {article.updatedAt}</span>
              <span aria-hidden="true">•</span>
              <span>{article.readingTimeMinutes} min read</span>
            </div>

            <h1>{article.headline}</h1>
            <p className="pub-page-lead">{article.description}</p>

            <div className="pub-share-row" aria-label="Share this article">
              <span className="pub-share-label">
                <Share2 size={14} /> Share:
              </span>
              <a
                href={`https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`}
                target="_blank"
                rel="noopener noreferrer"
                className="pub-share-btn"
              >
                X (Twitter)
              </a>
              <a
                href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="pub-share-btn"
              >
                LinkedIn
              </a>
              <a
                href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="pub-share-btn"
              >
                WhatsApp
              </a>
              <button type="button" className="pub-share-btn" onClick={handleCopy}>
                {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </header>

        <div className="pub-container pub-article-layout">
          {/* Table of Contents */}
          <aside className="pub-article-toc" aria-label="Table of Contents">
            <div className="pub-toc-card">
              <h2>Contents</h2>
              <ul>
                {(article.sections || []).map((sec) => (
                  <li key={sec.id}>
                    <a href={`#${sec.id}`}>{sec.heading}</a>
                  </li>
                ))}
                <li><a href="#common-mistakes">Common Mistakes</a></li>
                <li><a href="#article-faq">Frequently Asked Questions</a></li>
              </ul>

              <div className="pub-toc-cta">
                <strong>Practice on Real Software</strong>
                <p>Track these metrics automatically across Forex, crypto, stock, and prop trades.</p>
                <a href="/signup" onClick={(e) => handleNav(e, '/signup')} className="pub-btn pub-btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
                  Start Free Journal
                </a>
              </div>
            </div>
          </aside>

          {/* Article Body */}
          <div className="pub-article-body">
            <p className="pub-article-intro">{article.intro}</p>

            {(article.sections || []).map((sec) => (
              <section key={sec.id} id={sec.id} className="pub-article-sec">
                <h2>{sec.heading}</h2>
                {(sec.paragraphs || []).map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
                {sec.formula && (
                  <div className="pub-formula-box">
                    <span className="pub-formula-label">{sec.formula.label}</span>
                    <pre className="pub-formula-code">{sec.formula.expression}</pre>
                  </div>
                )}
                {sec.example && (
                  <div className="pub-example-box">
                    <h3>{sec.example.title}</h3>
                    <ul>
                      {sec.example.lines.map((line, i) => (
                        <li key={i} className="mono">{line}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {sec.bullets && (
                  <ul className="pub-bullet-list">
                    {sec.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}

            <section id="common-mistakes" className="pub-article-sec">
              <h2>Common Mistakes to Avoid</h2>
              <ul className="pub-bullet-list">
                {(article.commonMistakes || []).map((m, idx) => (
                  <li key={idx}>{m}</li>
                ))}
              </ul>
            </section>

            <section id="article-faq" className="pub-article-sec">
              <h2>Frequently Asked Questions</h2>
              <div className="pub-faq-list">
                {(article.faqs || []).map((faq, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={faq.question} className={`pub-faq-item ${isOpen ? 'open' : ''}`}>
                      <h3>
                        <button
                          type="button"
                          className="pub-faq-trigger"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                        >
                          <span>{faq.question}</span>
                          <ChevronDown size={17} className="pub-faq-chevron" />
                        </button>
                      </h3>
                      <div className="pub-faq-panel" hidden={!isOpen}>
                        <p>{faq.answer}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="pub-article-sec pub-article-conclusion">
              <h2>Key Takeaway</h2>
              <p>{article.conclusion}</p>
              <div className="pub-article-feature-links">
                {(article.featureLinks || []).map((link) => (
                  <a
                    key={link.path}
                    href={link.path}
                    onClick={(e) => handleNav(e, link.path)}
                    className="pub-inline-cta"
                  >
                    <span>{link.label}</span>
                    <ArrowRight size={14} />
                  </a>
                ))}
              </div>
            </section>

            <section className="pub-related-articles">
              <div className="pub-related-head">
                <h2>Related Reading</h2>
                <a href="/blog" onClick={(e) => handleNav(e, '/blog')} className="pub-inline-cta">
                  <ArrowLeft size={14} />
                  <span>All Articles</span>
                </a>
              </div>
              <div className="pub-related-grid">
                {relatedArticles.map((rel) => (
                  <a
                    key={rel.slug}
                    href={rel.path}
                    onClick={(e) => handleNav(e, rel.path)}
                    className="pub-related-card"
                  >
                    <span className="pub-feature-tag">{rel.category}</span>
                    <h3>{rel.headline}</h3>
                    <span className="pub-blog-meta-item">{rel.readingTimeMinutes} min read</span>
                  </a>
                ))}
              </div>
            </section>
          </div>
        </div>
      </article>
    </div>
  );
};
