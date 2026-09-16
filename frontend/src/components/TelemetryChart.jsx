import React, { useState } from 'react';

export function TelemetryChart({ logs = [] }) {
  const [hoveredPoint, setHoveredPoint] = useState(null);

  if (!logs || logs.length === 0) {
    return (
      <div className="theme-card p-6 flex flex-col items-center justify-center text-center gap-2">
        <span className="text-xs font-mono text-[var(--text-dim)] uppercase tracking-wider">
          Telemetry & Response Time
        </span>
        <p className="text-xs font-mono text-[var(--text-muted)]">
          Awaiting telemetry data from background worker...
        </p>
      </div>
    );
  }

  // Logs arrive newest-first; reverse to get chronological (left-to-right) time progression
  const chronological = [...logs].reverse();

  // Metric Calculations
  const validLatencies = chronological
    .map((l) => l.latency_in_ms ?? l.response_time_ms)
    .filter((v) => typeof v === 'number' && v >= 0);

  const avgLatency = validLatencies.length > 0
    ? Math.round(validLatencies.reduce((acc, v) => acc + v, 0) / validLatencies.length)
    : 0;

  // P95 Calculation (95th percentile)
  const sortedLatencies = [...validLatencies].sort((a, b) => a - b);
  const p95Latency = sortedLatencies.length > 0
    ? sortedLatencies[Math.floor(sortedLatencies.length * 0.95)] || sortedLatencies[sortedLatencies.length - 1]
    : 0;

  const healthyCount = chronological.filter((l) => (l.is_healthy ?? l.is_success) === true).length;
  const uptimePercent = Math.round((healthyCount / chronological.length) * 1000) / 10;

  // SVG Chart Geometry
  const svgWidth = 800;
  const svgHeight = 180;
  const padLeft = 45;
  const padRight = 20;
  const padTop = 25;
  const padBottom = 25;

  const chartWidth = svgWidth - padLeft - padRight;
  const chartHeight = svgHeight - padTop - padBottom;

  const maxRawLatency = Math.max(...validLatencies, 80);
  // Add 20% visual headroom so the line doesn't hit the ceiling
  const yCeiling = Math.ceil(maxRawLatency * 1.2);

  // Map each data point to (x, y) coordinates
  const points = chronological.map((log, idx) => {
    const latency = log.latency_in_ms ?? log.response_time_ms ?? 0;
    const isHealthy = (log.is_healthy ?? log.is_success) === true;
    const x = chronological.length > 1
      ? padLeft + (idx / (chronological.length - 1)) * chartWidth
      : padLeft + chartWidth / 2;
    const y = padTop + chartHeight - (latency / yCeiling) * chartHeight;
    return {
      x,
      y,
      latency,
      isHealthy,
      statusCode: log.http_status,
      timestamp: log.checked_at,
      rawLog: log,
    };
  });

  // Construct SVG Path / Polygon strings
  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPoints = points.length > 1
    ? `${points[0].x},${padTop + chartHeight} ${polylinePoints} ${points[points.length - 1].x},${padTop + chartHeight}`
    : '';

  // Grid levels (25%, 50%, 75%, 100%)
  const gridLevels = [0.25, 0.5, 0.75, 1.0].map((ratio) => ({
    y: padTop + chartHeight - ratio * chartHeight,
    val: Math.round(ratio * yCeiling),
  }));

  // Status bar strip: latest 30 checks
  const recentStrip = chronological.slice(-30);

  return (
    <div className="theme-card p-5 sm:p-6 flex flex-col gap-5 overflow-hidden">
      
      {/* Header Bar & Metrics Pills */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xs sm:text-sm font-mono font-bold tracking-wider text-[var(--text-main)] uppercase">
            LATENCY & TELEMETRY (24H)
          </h2>
          <p className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">
            Real-time latency trend curve with 5xx incident markers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-2.5 py-1 rounded bg-[var(--bg-card-subtle)] border border-[var(--border-subtle)] flex items-center gap-1.5 font-mono text-xs">
            <span className="text-[10px] uppercase text-[var(--text-dim)]">Avg Latency</span>
            <span className="font-bold text-[var(--accent)]">{avgLatency}ms</span>
          </div>

          <div className="px-2.5 py-1 rounded bg-[var(--bg-card-subtle)] border border-[var(--border-subtle)] flex items-center gap-1.5 font-mono text-xs">
            <span className="text-[10px] uppercase text-[var(--text-dim)]">P95</span>
            <span className="font-bold text-amber-500">{p95Latency}ms</span>
          </div>

          <div className="px-2.5 py-1 rounded bg-[var(--bg-card-subtle)] border border-[var(--border-subtle)] flex items-center gap-1.5 font-mono text-xs">
            <span className="text-[10px] uppercase text-[var(--text-dim)]">24h Uptime</span>
            <span className={`font-bold ${uptimePercent >= 99 ? 'text-emerald-500' : uptimePercent >= 95 ? 'text-amber-500' : 'text-rose-500'}`}>
              {uptimePercent}%
            </span>
          </div>

          <div className="px-2.5 py-1 rounded bg-[var(--bg-card-subtle)] border border-[var(--border-subtle)] flex items-center gap-1.5 font-mono text-xs">
            <span className="text-[10px] uppercase text-[var(--text-dim)]">Checks</span>
            <span className="font-bold text-[var(--text-main)]">{chronological.length}</span>
          </div>
        </div>
      </div>

      {/* Interactive SVG Line & Area Chart */}
      <div className="relative w-full bg-[var(--bg-card-subtle)]/30 border border-[var(--border-subtle)] rounded-lg p-2 sm:p-3">
        
        {/* Floating Tooltip pinned over hovered point */}
        {hoveredPoint && (
          <div
            className="absolute z-10 pointer-events-none transform -translate-x-1/2 -translate-y-full px-3 py-1.5 rounded bg-zinc-900 text-zinc-100 border border-zinc-700 shadow-xl font-mono text-[11px] flex items-center gap-2 whitespace-nowrap"
            style={{
              left: `${(hoveredPoint.x / svgWidth) * 100}%`,
              top: `${(hoveredPoint.y / svgHeight) * 100 - 4}%`,
            }}
          >
            <span className="text-zinc-400">
              {new Date(hoveredPoint.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
            <span>—</span>
            <span className={`font-bold ${hoveredPoint.isHealthy ? 'text-emerald-400' : 'text-rose-400'}`}>
              {hoveredPoint.statusCode ? `HTTP ${hoveredPoint.statusCode}` : 'TIMEOUT / ERR'}
            </span>
            <span className="text-amber-400 font-bold">({hoveredPoint.latency}ms)</span>
          </div>
        )}

        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-44 sm:h-52 overflow-visible"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="latencyAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
              <stop offset="90%" stopColor="var(--accent)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Grid lines and Y-axis labels */}
          {gridLevels.map((lvl, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={lvl.y}
                x2={svgWidth - padRight}
                y2={lvl.y}
                stroke="var(--border-subtle)"
                strokeDasharray="3 3"
                strokeWidth="1"
                opacity="0.6"
              />
              <text
                x={padLeft - 6}
                y={lvl.y + 3}
                textAnchor="end"
                className="fill-[var(--text-dim)] font-mono text-[9px]"
              >
                {lvl.val}ms
              </text>
            </g>
          ))}

          {/* Area fill */}
          {areaPoints && (
            <polygon points={areaPoints} fill="url(#latencyAreaGrad)" />
          )}

          {/* Latency Polyline */}
          {polylinePoints && (
            <polyline
              points={polylinePoints}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Data Points & Incident Markers */}
          {points.map((p, idx) => (
            <g
              key={idx}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredPoint(p)}
              onMouseLeave={() => setHoveredPoint(null)}
            >
              {/* Invisible larger hover hit area */}
              <circle cx={p.x} cy={p.y} r="8" fill="transparent" />

              {/* Red incident dot for failures, subtle point for healthy */}
              {!p.isHealthy ? (
                <>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r="5"
                    fill="#ef4444"
                    stroke="#18181b"
                    strokeWidth="2"
                    className="animate-pulse"
                  />
                  <line
                    x1={p.x}
                    y1={p.y}
                    x2={p.x}
                    y2={padTop + chartHeight}
                    stroke="#ef4444"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                    opacity="0.5"
                  />
                </>
              ) : (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="2.5"
                  fill="var(--accent)"
                  stroke="#18181b"
                  strokeWidth="1"
                  opacity={hoveredPoint === p ? 1 : 0.7}
                />
              )}
            </g>
          ))}
        </svg>
      </div>

      {/* Uptime Status Strip (30 Recent Checks) */}
      <div className="flex flex-col gap-2 pt-1 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-dim)]">
          <span>Uptime Status (Last {recentStrip.length} Checks)</span>
          <span>Older &larr; &rarr; Recent</span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 w-full overflow-x-auto py-1">
          {recentStrip.map((item, idx) => {
            const isOk = (item.is_healthy ?? item.is_success) === true;
            const latency = item.latency_in_ms ?? item.response_time_ms ?? 0;
            const dateStr = new Date(item.checked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return (
              <div
                key={item.check_id || idx}
                title={`${dateStr} — ${isOk ? `200 OK (${latency}ms)` : `ERROR ${item.http_status || ''} (${latency}ms)`}`}
                className={`flex-1 min-w-[6px] sm:min-w-[8px] h-5 rounded-sm transition-transform hover:scale-125 cursor-pointer ${
                  isOk ? 'bg-emerald-500/80 hover:bg-emerald-400' : 'bg-rose-500 hover:bg-rose-400 animate-pulse'
                }`}
              />
            );
          })}
        </div>
      </div>

    </div>
  );
}
