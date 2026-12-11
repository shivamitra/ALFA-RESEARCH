import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import {
  ILLUSTRATIVE_MARKET_SERIES,
  type DemoMarketSeries,
} from '../../data/demoMarketData';

type HorizonWindow = '1Y' | '2Y' | '3Y';

export function MarketIntelligenceChart() {
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
    ILLUSTRATIVE_MARKET_SERIES[0].id
  );
  const [horizon, setHorizon] = useState<HorizonWindow>('3Y');
  const [hoveredPoint, setHoveredPoint] = useState<{
    time: string;
    value: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);

  const activeSeries: DemoMarketSeries = useMemo(() => {
    return (
      ILLUSTRATIVE_MARKET_SERIES.find((item) => item.id === selectedSeriesId) ??
      ILLUSTRATIVE_MARKET_SERIES[0]
    );
  }, [selectedSeriesId]);

  const filteredData = useMemo(() => {
    const count = horizon === '1Y' ? 12 : horizon === '2Y' ? 24 : activeSeries.data.length;
    return activeSeries.data.slice(-count);
  }, [activeSeries, horizon]);

  const latestPoint = filteredData[filteredData.length - 1];
  const displayPoint = hoveredPoint ?? latestPoint;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 320,
      layout: {
        background: { type: ColorType.Solid, color: '#FFFFFF' },
        textColor: '#526174',
        fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#F3F5F8' },
        horzLines: { color: '#E5E9EF' },
      },
      rightPriceScale: {
        borderColor: '#E5E9EF',
      },
      timeScale: {
        borderColor: '#E5E9EF',
        timeVisible: false,
      },
      crosshair: {
        vertLine: {
          color: '#B39457',
          width: 1,
          labelBackgroundColor: '#172B4D',
        },
        horzLine: {
          color: '#B39457',
          width: 1,
          labelBackgroundColor: '#172B4D',
        },
      },
      handleScroll: false,
      handleScale: false,
    });

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: '#172B4D',
      lineWidth: 2,
      topColor: 'rgba(23, 43, 77, 0.14)',
      bottomColor: 'rgba(23, 43, 77, 0.01)',
      priceLineColor: '#B39457',
      priceLineVisible: true,
    });

    chartRef.current = chart;
    seriesRef.current = areaSeries;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHoveredPoint(null);
        return;
      }
      const point = param.seriesData.get(areaSeries) as { value?: number } | undefined;
      if (point && typeof point.value === 'number') {
        const timeStr =
          typeof param.time === 'string'
            ? param.time
            : typeof param.time === 'object' && 'year' in param.time
              ? `${param.time.year}-${String(param.time.month).padStart(2, '0')}-${String(
                  param.time.day
                ).padStart(2, '0')}`
              : String(param.time);
        setHoveredPoint({ time: timeStr, value: point.value });
      } else {
        setHoveredPoint(null);
      }
    });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width } = entry.contentRect;
        if (width > 0) {
          chart.applyOptions({ width: Math.floor(width) });
          chart.timeScale().fitContent();
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!seriesRef.current || !chartRef.current) return;
    seriesRef.current.setData(
      filteredData.map((d) => ({
        time: d.time as Time,
        value: d.value,
      }))
    );
    chartRef.current.timeScale().fitContent();
    setHoveredPoint(null);
  }, [filteredData]);

  return (
    <div className="bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm">
      {/* Top Toolbar */}
      <div className="p-6 border-b border-[#E5E9EF] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#8E733E]">
            Illustrative Demonstration Data · Educational Mode Only
          </p>
          <h3 className="font-serif text-xl font-semibold text-[#172B4D]">
            {activeSeries.label}
          </h3>
        </div>

        {/* Interactive Horizon Controls */}
        <div
          role="group"
          aria-label="Chart timeframe window"
          className="inline-flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-sm self-start lg:self-auto"
        >
          {(['1Y', '2Y', '3Y'] as HorizonWindow[]).map((windowKey) => (
            <button
              key={windowKey}
              type="button"
              onClick={() => setHorizon(windowKey)}
              className={`px-3 py-1.5 text-xs font-mono font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                horizon === windowKey
                  ? 'bg-[#FFFFFF] text-[#172B4D] shadow-xs'
                  : 'text-[#526174] hover:text-[#172B4D]'
              }`}
            >
              {windowKey}
            </button>
          ))}
        </div>
      </div>

      {/* Series Selector Tabs */}
      <div className="px-6 py-3 bg-[#FAFAF7] border-b border-[#E5E9EF] flex flex-wrap items-center justify-between gap-4">
        <div role="tablist" aria-label="Illustrative market baskets" className="flex flex-wrap gap-2">
          {ILLUSTRATIVE_MARKET_SERIES.map((series) => {
            const isSelected = series.id === activeSeries.id;
            return (
              <button
                key={series.id}
                role="tab"
                aria-selected={isSelected}
                type="button"
                onClick={() => setSelectedSeriesId(series.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 border ${
                  isSelected
                    ? 'bg-[#172B4D] text-white border-[#172B4D]'
                    : 'bg-[#FFFFFF] text-[#526174] border-[#E5E9EF] hover:text-[#172B4D] hover:border-[#172B4D]/40'
                }`}
              >
                {series.shortLabel}
              </button>
            );
          })}
        </div>

        {displayPoint && (
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-[#526174]">
            <span>Date: {displayPoint.time}</span>
            <span className="text-[#172B4D] font-semibold">
              Index: {displayPoint.value.toFixed(2)}
            </span>
          </div>
        )}
      </div>

      {/* TradingView Lightweight Charts Canvas */}
      <div className="p-6">
        <div
          ref={containerRef}
          className="w-full h-[320px]"
          aria-label={`Interactive financial chart showing ${activeSeries.label}`}
        />
      </div>

      {/* Structured Tabular Metrics Footer */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-[#E5E9EF] divide-y lg:divide-y-0 divide-x divide-[#E5E9EF] bg-[#FAFAF7]">
        <div className="p-5">
          <p className="text-xs text-[#526174]">Sample Indexed Level</p>
          <p className="mt-1.5 font-mono text-lg font-semibold text-[#172B4D] tabular-nums">
            {activeSeries.metrics.indexedLevel}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#526174]">36-Month Sample Change</p>
          <p className="mt-1.5 font-mono text-lg font-semibold text-[#172B4D] tabular-nums">
            {activeSeries.metrics.periodChange}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#526174]">Illustrative Annualised Vol.</p>
          <p className="mt-1.5 font-mono text-lg font-semibold text-[#172B4D] tabular-nums">
            {activeSeries.metrics.annualisedVol}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#526174]">Illustrative Peak Drawdown</p>
          <p className="mt-1.5 font-mono text-lg font-semibold text-[#172B4D] tabular-nums">
            {activeSeries.metrics.maxDrawdown}
          </p>
        </div>
      </div>

      {/* Attribution Footnote */}
      <div className="px-6 py-3.5 border-t border-[#E5E9EF] bg-[#FFFFFF] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#526174]">
        <p>{activeSeries.description}</p>
        <p className="shrink-0 font-medium text-[#8E733E]">Synthetic Sample · Not Actual Returns</p>
      </div>
    </div>
  );
}
