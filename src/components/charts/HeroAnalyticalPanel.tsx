import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  LineSeries,
  LineStyle,
  type IChartApi,
  type Time,
} from 'lightweight-charts';

type AnalyticalMode = 'structure' | 'regime';

interface SampleCandle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

// Deterministic synthetic OHLC dataset strictly for visualising market structure
// concepts (higher lows, resistance retest, structural invalidation). Not live data.
function buildIllustrativeCandles(): SampleCandle[] {
  const candles: SampleCandle[] = [];
  let prevClose = 100.0;
  const start = new Date('2026-01-05T00:00:00Z');

  const deltas = [
    1.1, 0.8, -0.6, 1.4, 0.5, -0.9, -0.4, 1.3, 1.6, 0.7,
    -0.8, 0.4, 1.2, 1.8, -0.5, -1.1, 0.6, 1.5, 1.2, -0.4,
    -0.7, 0.9, 1.4, 0.8, -1.3, -0.6, 1.1, 1.7, 0.9, 0.6,
    -0.5, 1.3, 1.1, -0.7, 0.8, 1.6, 0.4, -0.9, 1.2, 1.4,
    0.7, -0.5, 1.1, 0.9, 0.6,
  ];

  for (let i = 0; i < deltas.length; i++) {
    const d = new Date(start.getTime() + i * 24 * 60 * 60 * 1000 * 3);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');

    const open = Number(prevClose.toFixed(2));
    const close = Number((open + deltas[i]).toFixed(2));
    const wickUp = 0.55 + ((i * 17) % 9) * 0.12;
    const wickDown = 0.45 + ((i * 13) % 7) * 0.14;
    const high = Number((Math.max(open, close) + wickUp).toFixed(2));
    const low = Number((Math.min(open, close) - wickDown).toFixed(2));

    candles.push({
      time: `${yyyy}-${mm}-${dd}`,
      open,
      high,
      low,
      close,
    });
    prevClose = close;
  }

  return candles;
}

export function HeroAnalyticalPanel() {
  const [mode, setMode] = useState<AnalyticalMode>('structure');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const candles = useMemo(() => buildIllustrativeCandles(), []);
  const latest = candles[candles.length - 1];
  const baseline = candles[0];

  const [hovered, setHovered] = useState<SampleCandle | null>(null);
  const activeBar = hovered ?? latest;
  const barDelta = activeBar.close - activeBar.open;
  const isPositive = barDelta >= 0;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 290,
      layout: {
        background: { type: ColorType.Solid, color: '#FFFFFF' },
        textColor: '#526174',
        fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
        fontSize: 10,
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
          style: LineStyle.Dashed,
          labelBackgroundColor: '#172B4D',
        },
        horzLine: {
          color: '#B39457',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#172B4D',
        },
      },
      handleScroll: false,
      handleScale: false,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#16845B',
      downColor: '#C64747',
      borderUpColor: '#16845B',
      borderDownColor: '#C64747',
      wickUpColor: '#16845B',
      wickDownColor: '#C64747',
    });

    candleSeries.setData(
      candles.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    // Structural moving baseline (7-bar SMA)
    const smaData = candles.slice(6).map((c, idx) => {
      const slice = candles.slice(idx, idx + 7);
      const avg = slice.reduce((sum, item) => sum + item.close, 0) / slice.length;
      return { time: c.time as Time, value: Number(avg.toFixed(2)) };
    });

    const baselineSeries = chart.addSeries(LineSeries, {
      color: '#172B4D',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    baselineSeries.setData(smaData);

    // Structural reference levels
    if (mode === 'structure') {
      candleSeries.createPriceLine({
        price: 112.5,
        color: '#B39457',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Reference Zone',
      });
      candleSeries.createPriceLine({
        price: 104.2,
        color: '#C64747',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: 'Invalidation Ref',
      });
    } else {
      const upperBand = smaData.map((pt) => ({
        time: pt.time,
        value: Number((pt.value + 3.2).toFixed(2)),
      }));
      const lowerBand = smaData.map((pt) => ({
        time: pt.time,
        value: Number((pt.value - 3.2).toFixed(2)),
      }));

      const upperSeries = chart.addSeries(LineSeries, {
        color: '#B39457',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      const lowerSeries = chart.addSeries(LineSeries, {
        color: '#B39457',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      upperSeries.setData(upperBand);
      lowerSeries.setData(lowerBand);
    }

    chart.timeScale().fitContent();
    chartRef.current = chart;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHovered(null);
        return;
      }
      const match = candles.find((c) => c.time === String(param.time));
      setHovered(match ?? null);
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
    };
  }, [candles, mode]);

  return (
    <div className="bg-[#FFFFFF] border border-[#E5E9EF] shadow-xs flex flex-col justify-between h-full">
      {/* Header Bar */}
      <div className="px-5 py-4 border-b border-[#E5E9EF] bg-[#FAFAF7] flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-[#8E733E]">
            Illustrative Analytical Composition · Sample Data
          </p>
          <p className="font-serif text-base font-semibold text-[#172B4D]">
            Structural Price & Risk Framing Model
          </p>
        </div>

        <div
          role="group"
          aria-label="Chart overlay view"
          className="inline-flex items-center gap-1 p-0.5 bg-[#F3F5F8] border border-[#E5E9EF] rounded-sm"
        >
          <button
            type="button"
            onClick={() => setMode('structure')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
              mode === 'structure'
                ? 'bg-[#FFFFFF] text-[#172B4D] shadow-xs'
                : 'text-[#526174] hover:text-[#172B4D]'
            }`}
          >
            Key Levels
          </button>
          <button
            type="button"
            onClick={() => setMode('regime')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
              mode === 'regime'
                ? 'bg-[#FFFFFF] text-[#172B4D] shadow-xs'
                : 'text-[#526174] hover:text-[#172B4D]'
            }`}
          >
            Volatility Band
          </button>
        </div>
      </div>

      {/* Live OHLC Readout Strip */}
      <div className="px-5 py-2.5 border-b border-[#E5E9EF] bg-[#FFFFFF] flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums text-[#526174]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>O {activeBar.open.toFixed(2)}</span>
          <span>H {activeBar.high.toFixed(2)}</span>
          <span>L {activeBar.low.toFixed(2)}</span>
          <span className="text-[#182230] font-semibold">C {activeBar.close.toFixed(2)}</span>
        </div>
        <span className={`font-semibold ${isPositive ? 'text-[#16845B]' : 'text-[#C64747]'}`}>
          {isPositive ? '+' : ''}
          {barDelta.toFixed(2)} pts (Sample)
        </span>
      </div>

      {/* Canvas */}
      <div className="px-4 py-3">
        <div
          ref={containerRef}
          className="w-full h-[290px]"
          aria-label="Illustrative financial candlestick chart showing structural levels and moving average"
        />
      </div>

      {/* Bottom Analytical Matrix */}
      <div className="grid grid-cols-3 border-t border-[#E5E9EF] divide-x divide-[#E5E9EF] bg-[#FAFAF7]">
        <div className="px-4 py-3.5">
          <p className="text-[11px] text-[#526174]">Sample Index Base</p>
          <p className="mt-0.5 font-mono text-sm font-semibold text-[#182230] tabular-nums">
            {baseline.open.toFixed(2)}
          </p>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-[11px] text-[#526174]">Structure Reference</p>
          <p className="mt-0.5 font-mono text-sm font-semibold text-[#16845B] tabular-nums">
            112.50
          </p>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-[11px] text-[#526174]">Invalidation Ref.</p>
          <p className="mt-0.5 font-mono text-sm font-semibold text-[#C64747] tabular-nums">
            104.20
          </p>
        </div>
      </div>
    </div>
  );
}
