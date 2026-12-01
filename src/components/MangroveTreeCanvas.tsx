import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Link2, Maximize2, Minus, Plus, X } from 'lucide-react';
import {
  getHighlightedGraphSets,
  type GraphNode,
  type MangroveGraph,
} from '../lib/treeGraph';

interface MangroveTreeCanvasProps {
  graph: MangroveGraph;
  selectedNodeId: string | null;
  recentNodeId: string | null;
  connectSourceNodeId?: string | null;
  onCancelConnectMode?: () => void;
  onSelectNode: (node: GraphNode | null) => void;
  onToggleCategoryCollapse: (category: string) => void;
}

export const MangroveTreeCanvas: React.FC<MangroveTreeCanvasProps> = ({
  graph,
  selectedNodeId,
  recentNodeId,
  connectSourceNodeId = null,
  onCancelConnectMode,
  onSelectNode,
  onToggleCategoryCollapse,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(0.95);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const movedDuringDrag = useRef(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [isVisible, setIsVisible] = useState(true);

  // Pause subtle animations when tab is hidden or canvas is off-screen
  useEffect(() => {
    let observerVisible = true;
    let tabVisible = typeof document === 'undefined' ? true : document.visibilityState === 'visible';

    const syncVisibility = () => {
      setIsVisible(observerVisible && tabVisible);
    };

    const handleVisibilityChange = () => {
      tabVisible = document.visibilityState === 'visible';
      syncVisibility();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    let io: IntersectionObserver | null = null;
    if (containerRef.current && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          observerVisible = entries[0]?.isIntersecting ?? true;
          syncVisibility();
        },
        { threshold: 0.05 }
      );
      io.observe(containerRef.current);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (io) io.disconnect();
    };
  }, []);

  const focusId = hoveredNodeId || selectedNodeId || connectSourceNodeId;
  const highlighted = useMemo(
    () => getHighlightedGraphSets(graph, focusId),
    [graph, focusId]
  );

  const hoveredNode = useMemo(
    () => (hoveredNodeId ? graph.nodeMap.get(hoveredNodeId) || null : null),
    [graph, hoveredNodeId]
  );

  const connectSourceNode = useMemo(
    () => (connectSourceNodeId ? graph.nodeMap.get(connectSourceNodeId) || null : null),
    [graph, connectSourceNodeId]
  );

  // Smoothly focus camera when a node is selected
  useEffect(() => {
    if (!selectedNodeId || connectSourceNodeId) return;
    const node = graph.nodeMap.get(selectedNodeId);
    const box = containerRef.current;
    if (!node || !box) return;

    const targetZoom = node.kind === 'core' ? 0.95 : Math.max(zoom, 1.12);
    const dxFromCenter = graph.centerX - node.x;
    const dyFromCenter = graph.centerY - node.y;
    setZoom(targetZoom);
    setPan({
      x: dxFromCenter * targetZoom * 0.55,
      y: dyFromCenter * targetZoom * 0.55,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId]);

  const resetCamera = () => {
    setZoom(0.95);
    setPan({ x: 0, y: 0 });
    if (connectSourceNodeId && onCancelConnectMode) {
      onCancelConnectMode();
    }
    onSelectNode(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((z) => Math.min(2.2, Math.max(0.5, Number((z + delta).toFixed(2)))));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-node-interactive="true"]')) return;
    setDragging(true);
    movedDuringDrag.current = false;
    dragOrigin.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || !dragOrigin.current) return;
    const dx = e.clientX - dragOrigin.current.x;
    const dy = e.clientY - dragOrigin.current.y;
    if (Math.hypot(dx, dy) > 4) {
      movedDuringDrag.current = true;
    }
    setPan({
      x: dragOrigin.current.panX + dx,
      y: dragOrigin.current.panY + dy,
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragOrigin.current = null;
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onClick={() => {
        if (!movedDuringDrag.current) {
          if (connectSourceNodeId && onCancelConnectMode) {
            onCancelConnectMode();
            return;
          }
          onSelectNode(null);
        }
      }}
      className={`relative h-full w-full overflow-hidden select-none ${
        !isVisible ? 'mg-tree-paused' : ''
      } ${dragging ? 'cursor-grabbing' : connectSourceNodeId ? 'cursor-crosshair' : 'cursor-grab'}`}
      style={{
        background:
          'radial-gradient(circle at 50% 48%, rgba(124,58,237,0.14) 0%, rgba(16,11,28,0.88) 52%, #090611 100%)',
      }}
    >
      {/* Connect Mode banner */}
      {connectSourceNode && (
        <div
          className="mg-glass-cyan absolute top-18 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-2xl px-4 py-2 text-xs text-[#F7F2FF]"
          onClick={(e) => e.stopPropagation()}
        >
          <Link2 className="h-4 w-4 shrink-0 text-[#45DDF5]" />
          <span>
            Click another node on the tree to connect with{' '}
            <strong className="text-[#45DDF5]">{connectSourceNode.label}</strong>
          </span>
          {onCancelConnectMode && (
            <button
              type="button"
              onClick={onCancelConnectMode}
              className="rounded-lg border border-[#755B91]/40 bg-[#100B1C] p-1 text-[#C4B8D8] hover:text-[#F7F2FF]"
              aria-label="Cancel connect mode"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Subtle organic radial grid rings + living tree */}
      <svg
        viewBox={`0 0 ${graph.width} ${graph.height}`}
        className="h-full w-full transition-transform duration-300 ease-out"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center',
        }}
      >
        <defs>
          <radialGradient id="coreGlowGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#45DDF5" stopOpacity="0.95" />
            <stop offset="45%" stopColor="#A855F7" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#090611" stopOpacity="0" />
          </radialGradient>
          <filter id="branchGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Faint concentric mangrove depth rings */}
        <g fill="none" stroke="rgba(117, 91, 145, 0.12)" strokeDasharray="4 8">
          <circle cx={graph.centerX} cy={graph.centerY} r="190" />
          <circle cx={graph.centerX} cy={graph.centerY} r="360" />
          <circle cx={graph.centerX} cy={graph.centerY} r="500" />
        </g>

        {/* Organic Living Canopy & Interconnected Roots */}
        <g className="mg-canopy-sway">
          {/* Organic Mangrove Branches & Cross-Root Filaments */}
          <g fill="none" strokeLinecap="round">
            {graph.edges.map((edge, edgeIndex) => {
              const isHighlighted = highlighted.edgeIds.has(edge.id);
              const dimmed = Boolean(focusId) && !isHighlighted;

              if (edge.kind === 'root-link') {
                return (
                  <g key={edge.id}>
                    <path
                      d={edge.pathD}
                      stroke={isHighlighted ? '#45DDF5' : 'rgba(69, 221, 245, 0.28)'}
                      strokeWidth={isHighlighted ? 2.4 : 1.25}
                      strokeDasharray={isHighlighted ? 'none' : '5 6'}
                      opacity={dimmed ? 0.18 : isHighlighted ? 0.95 : 0.72}
                      filter={isHighlighted ? 'url(#branchGlow)' : undefined}
                      className="transition-all duration-200"
                    />
                    {!dimmed && (
                      <path
                        d={edge.pathD}
                        stroke="#45DDF5"
                        strokeWidth={isHighlighted ? 2.1 : 1.3}
                        opacity={isHighlighted ? 0.9 : 0.45}
                        className={
                          edgeIndex % 2 === 0 ? 'mg-branch-pulse' : 'mg-branch-pulse-alt'
                        }
                      />
                    )}
                  </g>
                );
              }

              return (
                <g key={edge.id}>
                  <path
                    d={edge.pathD}
                    stroke={edge.color}
                    strokeWidth={
                      edge.kind === 'trunk'
                        ? isHighlighted
                          ? 4.2
                          : 2.8
                        : isHighlighted
                          ? 3.0
                          : 1.8
                    }
                    opacity={dimmed ? 0.2 : isHighlighted ? 0.96 : 0.56}
                    filter={isHighlighted ? 'url(#branchGlow)' : undefined}
                    className="transition-all duration-200"
                  />
                  {!dimmed && (
                    <path
                      d={edge.pathD}
                      stroke={edge.kind === 'trunk' ? '#45DDF5' : edge.color}
                      strokeWidth={edge.kind === 'trunk' ? 2.1 : 1.4}
                      opacity={isHighlighted ? 0.85 : 0.4}
                      className={
                        edgeIndex % 2 === 0 ? 'mg-branch-pulse' : 'mg-branch-pulse-alt'
                      }
                    />
                  )}
                </g>
              );
            })}
          </g>

          {/* Nodes */}
          {graph.nodes.map((node) => {
            const isSelected = selectedNodeId === node.id;
            const isConnectSource = connectSourceNodeId === node.id;
            const isHighlighted = highlighted.nodeIds.has(node.id);
            const isRecent = recentNodeId === node.id;
            const isLeaf = node.kind === 'memory' || node.kind === 'knowledge-node';
            const canPickForConnect =
              Boolean(connectSourceNodeId) && isLeaf && node.id !== connectSourceNodeId;
            const dimmed =
              Boolean(focusId) && !isHighlighted && !canPickForConnect;

            return (
              <g
                key={node.id}
                data-node-interactive="true"
                transform={`translate(${node.x}, ${node.y})`}
                className={`cursor-pointer transition-opacity duration-200 ${
                  isRecent ? 'animate-node-arrive' : ''
                }`}
                opacity={dimmed ? 0.34 : 1}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNode(node);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (node.kind === 'category') {
                    onToggleCategoryCollapse(node.category);
                  }
                }}
              >
                {/* Aura for selected, recent, connected highlight, or core nodes */}
                {(isSelected || isRecent || isConnectSource || isHighlighted || node.kind === 'core') && (
                  <circle
                    r={node.radius + (node.kind === 'core' ? 28 : 14)}
                    fill={node.kind === 'core' ? 'url(#coreGlowGrad)' : node.accentColor}
                    opacity={isSelected || isRecent || isConnectSource ? 0.28 : 0.36}
                    className={
                      node.kind === 'core' || isSelected || isConnectSource
                        ? 'mg-aura-breathe'
                        : undefined
                    }
                  />
                )}

                {/* Selection or Connect Target ring */}
                {(isSelected || isConnectSource) && (
                  <circle
                    r={node.radius + 7}
                    fill="none"
                    stroke={isConnectSource ? '#E879F9' : '#45DDF5'}
                    strokeWidth="2"
                    strokeDasharray="4 4"
                  />
                )}

                {/* Node sphere */}
                <circle
                  r={node.radius}
                  fill={
                    node.kind === 'core'
                      ? '#171126'
                      : node.kind === 'category'
                        ? '#211831'
                        : '#171126'
                  }
                  stroke={
                    isConnectSource
                      ? '#E879F9'
                      : isSelected
                        ? '#45DDF5'
                        : node.accentColor
                  }
                  strokeWidth={
                    node.kind === 'core'
                      ? 2.6
                      : isSelected || isConnectSource
                        ? 2.4
                        : 1.75
                  }
                  filter={isHighlighted || node.kind === 'core' ? 'url(#branchGlow)' : undefined}
                />

                {/* Central AI Chip icon inside Core node */}
                {node.kind === 'core' ? (
                  <g>
                    <rect
                      x="-13"
                      y="-13"
                      width="26"
                      height="26"
                      rx="6"
                      fill="#211831"
                      stroke="#45DDF5"
                      strokeWidth="1.5"
                    />
                    <circle cx="0" cy="0" r="5" fill="#45DDF5" className="animate-mindgrove-chip" />
                  </g>
                ) : node.kind === 'knowledge-node' ? (
                  <rect
                    x="-4"
                    y="-4"
                    width="8"
                    height="8"
                    rx="2"
                    transform="rotate(45)"
                    fill={node.accentColor}
                    opacity="0.95"
                  />
                ) : (
                  <circle
                    r={node.kind === 'category' ? 6 : 4.5}
                    fill={node.accentColor}
                    opacity={node.kind === 'category' && node.memoryCount === 0 ? 0.4 : 0.92}
                  />
                )}

                {/* Pending task badge on memory nodes */}
                {node.kind === 'memory' && (node.linkedTaskCount || 0) > 0 && (
                  <g transform={`translate(${node.radius - 2}, ${-node.radius + 2})`}>
                    <circle r="7.5" fill="#FFC66D" stroke="#090611" strokeWidth="1.5" />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="8.5"
                      fontWeight="700"
                      fill="#090611"
                    >
                      {node.linkedTaskCount}
                    </text>
                  </g>
                )}

                {/* Labels */}
                <text
                  y={node.radius + 17}
                  textAnchor="middle"
                  fill={isHighlighted || node.kind === 'core' ? '#F7F2FF' : '#C4B8D8'}
                  fontSize={node.kind === 'core' ? '13.5' : node.kind === 'category' ? '12' : '11'}
                  fontWeight={isLeaf ? '500' : '700'}
                  fontFamily="Space Grotesk, Inter, sans-serif"
                >
                  {node.label.length > 26 ? `${node.label.slice(0, 24)}…` : node.label}
                </text>

                {node.kind === 'category' && (
                  <text
                    y={node.radius + 31}
                    textAnchor="middle"
                    fill="#9185A5"
                    fontSize="9.5"
                    fontFamily="Inter, sans-serif"
                  >
                    {node.subtitle}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Hover Preview Tooltip */}
      {hoveredNode && (
        <div className="mg-glass-cyan pointer-events-none absolute bottom-5 left-5 z-20 max-w-xs rounded-2xl p-3.5">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#45DDF5]">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: hoveredNode.accentColor }}
            />
            <span>{hoveredNode.category}</span>
          </div>
          <div className="mt-1 text-sm font-semibold text-[#F7F2FF]">{hoveredNode.label}</div>
          <p className="mt-1 line-clamp-2 text-xs text-[#C4B8D8]">
            {hoveredNode.memory
              ? hoveredNode.memory.summary
              : hoveredNode.knowledgeNode
                ? hoveredNode.knowledgeNode.summary || hoveredNode.subtitle
                : hoveredNode.subtitle}
          </p>
        </div>
      )}

      {/* Zoom & Camera Controls */}
      <div
        className="mg-glass absolute right-5 bottom-5 z-20 flex items-center gap-1 rounded-2xl p-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
          className="rounded-xl p-2 text-[#C4B8D8] transition hover:bg-white/5 hover:text-[#F7F2FF]"
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="min-w-[46px] text-center text-xs font-medium tabular-nums text-[#C4B8D8]">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
          className="rounded-xl p-2 text-[#C4B8D8] transition hover:bg-white/5 hover:text-[#F7F2FF]"
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Plus className="h-4 w-4" />
        </button>
        <div className="mx-1 h-4 w-px bg-[#755B91]/40" />
        <button
          type="button"
          onClick={resetCamera}
          className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#45DDF5] transition hover:bg-[#45DDF5]/12"
          title="Return to central knowledge view"
        >
          <Compass className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Center Tree</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(0.95);
            setPan({ x: 0, y: 0 });
          }}
          className="rounded-xl p-2 text-[#C4B8D8] transition hover:bg-white/5 hover:text-[#F7F2FF]"
          aria-label="Fit entire tree"
          title="Fit entire tree"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
