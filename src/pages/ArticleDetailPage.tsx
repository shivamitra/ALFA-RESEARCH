import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { MARKET_INSIGHTS_ARTICLES } from '../data/articles';
import { EditorialImage } from '../components/ui/EditorialImage';

export function ArticleDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const article = MARKET_INSIGHTS_ARTICLES.find((item) => item.slug === slug);

  if (!article) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-24 text-center space-y-4">
        <h1 className="font-serif text-3xl font-semibold text-[#172B4D]">Publication Not Found</h1>
        <p className="text-sm text-[#526174]">
          The requested educational monograph could not be located in our archive.
        </p>
        <Link
          to="/insights"
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#172B4D] rounded-sm hover:bg-[#0F1E38]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Return to Market Insights
        </Link>
      </div>
    );
  }

  const related = MARKET_INSIGHTS_ARTICLES.filter((a) => a.slug !== article.slug).slice(0, 3);

  return (
    <article className="bg-[#FFFFFF]">
      {/* Editorial Header */}
      <header className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1200px] mx-auto px-6 py-12 lg:py-16 space-y-6">
          <Link
            to="/insights"
            className="inline-flex items-center gap-2 text-xs font-medium text-[#526174] hover:text-[#172B4D] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Market Insights
          </Link>

          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#526174]">
              <span className="font-medium text-[#8E733E]">{article.category}</span>
              <span aria-hidden="true">·</span>
              <span>{article.publishedDate}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{article.readTimeMinutes} min read</span>
              <span aria-hidden="true">·</span>
              <span>Educational Monograph</span>
            </div>

            <h1 className="font-serif text-3xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
              {article.title}
            </h1>

            <p className="text-base sm:text-lg leading-relaxed text-[#526174]">
              {article.subtitle}
            </p>
          </div>
        </div>
      </header>

      {/* Main Content with Asymmetric Margin Notes */}
      <div className="max-w-[1200px] mx-auto px-6 py-12 lg:py-16">
        {article.imageUrl && (
          <div className="mb-12 max-w-4xl">
            <EditorialImage
              src={article.imageUrl}
              alt={article.title}
              caption={article.imageCaption}
              aspectClassName="aspect-[16/9]"
            />
          </div>
        )}

        {/* Executive Summary / Key Takeaways */}
        <div className="max-w-3xl mb-12 p-6 sm:p-8 bg-[#FAFAF7] border border-[#E5E9EF] space-y-3">
          <h2 className="font-sans text-xs font-semibold tracking-[0.06em] text-[#8E733E]">
            Key Analytical Takeaways
          </h2>
          <ul className="space-y-2.5 text-sm leading-relaxed text-[#172B4D]">
            {article.keyTakeaways.map((point, index) => (
              <li key={point} className="flex items-start gap-3">
                <span className="font-mono text-xs text-[#B39457] tabular-nums pt-0.5">
                  0{index + 1}.
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Reading Columns with Margin Notes */}
        <div className="space-y-12">
          {article.sections.map((section) => (
            <div
              key={section.heading}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start"
            >
              <div className="lg:col-span-8 max-w-prose space-y-4">
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#172B4D]">
                  {section.heading}
                </h2>
                {section.paragraphs.map((para) => (
                  <p key={para} className="text-base leading-[1.8] text-[#526174]">
                    {para}
                  </p>
                ))}
              </div>

              <div className="lg:col-span-4">
                {section.marginNote && (
                  <aside className="p-5 bg-[#FAFAF7] border border-[#E5E9EF] space-y-1.5">
                    <p className="font-mono text-xs font-medium text-[#8E733E]">
                      {section.marginNote.label}
                    </p>
                    <p className="text-xs leading-relaxed text-[#526174]">
                      {section.marginNote.text}
                    </p>
                  </aside>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Educational Disclaimer */}
        <div className="mt-16 pt-8 border-t border-[#E5E9EF] max-w-3xl space-y-2 text-xs leading-relaxed text-[#526174]">
          <p className="font-semibold text-[#172B4D]">Publication Disclosure</p>
          <p>{article.disclaimerNote}</p>
        </div>
      </div>

      {/* Further Reading */}
      <section className="bg-[#FAFAF7] border-t border-[#E5E9EF]">
        <div className="max-w-[1200px] mx-auto px-6 py-16">
          <h2 className="font-serif text-2xl font-semibold text-[#172B4D] mb-8">
            Further Educational Reading
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {related.map((item) => (
              <Link
                key={item.id}
                to={`/insights/${item.slug}`}
                className="block bg-[#FFFFFF] border border-[#E5E9EF] p-6 space-y-2 hover:border-[#172B4D] transition-colors"
              >
                <p className="text-xs text-[#8E733E]">{item.category}</p>
                <h3 className="font-serif text-lg font-semibold text-[#172B4D] leading-snug">
                  {item.title}
                </h3>
                <p className="text-xs text-[#526174] tabular-nums">
                  {item.publishedDate} · {item.readTimeMinutes} min read
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </article>
  );
}
