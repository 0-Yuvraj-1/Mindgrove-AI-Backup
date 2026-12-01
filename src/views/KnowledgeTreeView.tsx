import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  FileText,
  GitBranch,
  Layers,
  Link2,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  Unlink,
  User,
  X,
} from 'lucide-react';
import { MangroveTreeCanvas } from '../components/MangroveTreeCanvas';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';
import { buildMangroveGraph, type GraphNode } from '../lib/treeGraph';
import {
  KNOWLEDGE_CATEGORIES,
  RELATIONSHIP_TYPES,
  type KnowledgeCategory,
  type RelationshipType,
} from '../types/mindgrove';

export const KnowledgeTreeView: React.FC = () => {
  const {
    workspace,
    selectedNodeId,
    setSelectedNodeId,
    recentNodeId,
    setViewingMemoryId,
    setQuickCaptureOpen,
    setRoute,
    requestConfirm,
    createKnowledgeNode,
    updateKnowledgeNode,
    deleteKnowledgeNode,
    updateMemoryMetadata,
    deleteMemory,
    createNodeConnection,
    deleteNodeConnection,
    showToast,
  } = useMindgrove();

  const [activeFilter, setActiveFilter] = useState<KnowledgeCategory | 'All'>('All');
  const [collapsedCategories, setCollapsedCategories] = useState<Set<KnowledgeCategory>>(
    new Set()
  );

  // Create / Edit Node Modal State
  const [nodeModalOpen, setNodeModalOpen] = useState(false);
  const [editingNodeKind, setEditingNodeKind] = useState<'knowledge-node' | 'memory'>(
    'knowledge-node'
  );
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [nodeTitle, setNodeTitle] = useState('');
  const [nodeSummary, setNodeSummary] = useState('');
  const [nodeCategory, setNodeCategory] = useState<KnowledgeCategory>('Personal knowledge');
  const [nodeTagsInput, setNodeTagsInput] = useState('');
  const [savingNode, setSavingNode] = useState(false);
  const [nodeError, setNodeError] = useState<string | null>(null);

  // Connect Nodes State
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectTargetId, setConnectTargetId] = useState('');
  const [connectRelType, setConnectRelType] = useState<RelationshipType>('Related to');
  const [connectReason, setConnectReason] = useState('');
  const [connectCanvasSourceId, setConnectCanvasSourceId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const memories = workspace?.memories || [];
  const customNodes = workspace?.nodes || [];
  const nodeConnections = workspace?.nodeConnections || [];
  const tasks = workspace?.tasks || [];

  const graph = useMemo(
    () =>
      buildMangroveGraph(
        memories,
        tasks,
        {
          collapsedCategories,
          activeCategoryFilter: activeFilter,
        },
        customNodes,
        nodeConnections
      ),
    [memories, tasks, collapsedCategories, activeFilter, customNodes, nodeConnections]
  );

  const selectedNode: GraphNode | null = useMemo(() => {
    if (!selectedNodeId) return null;
    return graph.nodeMap.get(selectedNodeId) || null;
  }, [graph, selectedNodeId]);

  const toggleCategoryCollapse = (cat: string) => {
    const match = KNOWLEDGE_CATEGORIES.find((c) => c === cat);
    if (!match) return;
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(match)) next.delete(match);
      else next.add(match);
      return next;
    });
  };

  const selectedMemory = selectedNode?.memory;
  const selectedCustomNode = selectedNode?.knowledgeNode;
  const isLeafSelected = Boolean(selectedMemory || selectedCustomNode);

  const selectedCategoryItems = useMemo(() => {
    if (!selectedNode || selectedNode.kind !== 'category') return [];
    const catMems = memories
      .filter((m) => m.category === selectedNode.category)
      .map((m) => ({ id: m.id, title: m.title, summary: m.summary, kind: 'Memory' as const }));
    const catNodes = customNodes
      .filter((n) => n.category === selectedNode.category)
      .map((n) => ({ id: n.id, title: n.title, summary: n.summary, kind: 'Node' as const }));
    return [...catMems, ...catNodes];
  }, [selectedNode, memories, customNodes]);

  const linkedTasks = useMemo(() => {
    if (!selectedMemory) return [];
    return tasks.filter((t) => t.sourceMemoryId === selectedMemory.id);
  }, [selectedMemory, tasks]);

  // All typed connections involving the selected leaf node
  const selectedConnections = useMemo(() => {
    if (!selectedNode || (!selectedMemory && !selectedCustomNode)) return [];
    return nodeConnections
      .filter((c) => c.fromNodeId === selectedNode.id || c.toNodeId === selectedNode.id)
      .map((c) => {
        const otherId = c.fromNodeId === selectedNode.id ? c.toNodeId : c.fromNodeId;
        const otherMem = memories.find((m) => m.id === otherId);
        const otherCustom = customNodes.find((n) => n.id === otherId);
        const otherTitle = otherMem?.title || otherCustom?.title;
        const otherCategory = otherMem?.category || otherCustom?.category;
        return {
          connection: c,
          otherId,
          otherTitle,
          otherCategory,
          otherKind: otherMem ? ('Memory' as const) : ('Node' as const),
        };
      })
      .filter((item) => Boolean(item.otherTitle));
  }, [selectedNode, selectedMemory, selectedCustomNode, nodeConnections, memories, customNodes]);

  // Available target nodes for manual connection selector
  const availableConnectTargets = useMemo(() => {
    if (!selectedNode || !isLeafSelected) return [];
    const connectedIds = new Set(selectedConnections.map((c) => c.otherId));
    return [
      ...memories
        .filter((m) => m.id !== selectedNode.id && !connectedIds.has(m.id))
        .map((m) => ({ id: m.id, title: m.title, category: m.category, kind: 'Memory' as const })),
      ...customNodes
        .filter((n) => n.id !== selectedNode.id && !connectedIds.has(n.id))
        .map((n) => ({ id: n.id, title: n.title, category: n.category, kind: 'Node' as const })),
    ];
  }, [selectedNode, isLeafSelected, selectedConnections, memories, customNodes]);

  const totalEdgesCount = useMemo(
    () => graph.edges.filter((e) => e.kind === 'root-link').length,
    [graph]
  );

  const openCreateNodeModal = (defaultCat?: KnowledgeCategory) => {
    setEditingNodeKind('knowledge-node');
    setEditingNodeId(null);
    setNodeTitle('');
    setNodeSummary('');
    setNodeCategory(
      defaultCat ||
        (activeFilter !== 'All' ? activeFilter : 'Personal knowledge')
    );
    setNodeTagsInput('');
    setNodeError(null);
    setNodeModalOpen(true);
  };

  const openEditSelectedNode = () => {
    if (selectedCustomNode) {
      setEditingNodeKind('knowledge-node');
      setEditingNodeId(selectedCustomNode.id);
      setNodeTitle(selectedCustomNode.title);
      setNodeSummary(selectedCustomNode.summary);
      setNodeCategory(selectedCustomNode.category);
      setNodeTagsInput(selectedCustomNode.tags.join(', '));
      setNodeError(null);
      setNodeModalOpen(true);
    } else if (selectedMemory) {
      setEditingNodeKind('memory');
      setEditingNodeId(selectedMemory.id);
      setNodeTitle(selectedMemory.title);
      setNodeSummary(selectedMemory.summary);
      setNodeCategory(selectedMemory.category);
      setNodeTagsInput(selectedMemory.topics.join(', '));
      setNodeError(null);
      setNodeModalOpen(true);
    }
  };

  const handleSaveNodeModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nodeTitle.trim()) {
      setNodeError('Node title is required.');
      return;
    }
    const parsedTags = nodeTagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setSavingNode(true);
    setNodeError(null);
    try {
      if (editingNodeKind === 'memory' && editingNodeId) {
        await updateMemoryMetadata(editingNodeId, {
          title: nodeTitle.trim(),
          summary: nodeSummary.trim(),
          category: nodeCategory,
          topics: parsedTags,
        });
      } else if (editingNodeId) {
        await updateKnowledgeNode(editingNodeId, {
          title: nodeTitle.trim(),
          summary: nodeSummary.trim(),
          category: nodeCategory,
          tags: parsedTags,
        });
      } else {
        await createKnowledgeNode({
          title: nodeTitle.trim(),
          summary: nodeSummary.trim(),
          category: nodeCategory,
          tags: parsedTags,
        });
      }
      setNodeModalOpen(false);
    } catch (err) {
      setNodeError(err instanceof Error ? err.message : 'Unable to save node.');
    } finally {
      setSavingNode(false);
    }
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNode || !connectTargetId) return;
    setConnecting(true);
    try {
      await createNodeConnection({
        fromNodeId: selectedNode.id,
        toNodeId: connectTargetId,
        relationshipType: connectRelType,
        reason: connectReason.trim() || undefined,
      });
      setConnectOpen(false);
      setConnectTargetId('');
      setConnectReason('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not connect nodes.', 'danger');
    } finally {
      setConnecting(false);
    }
  };

  const handleCanvasNodeClick = async (node: GraphNode | null) => {
    if (connectCanvasSourceId) {
      if (!node) {
        setConnectCanvasSourceId(null);
        return;
      }
      if (
        (node.kind === 'memory' || node.kind === 'knowledge-node') &&
        node.id !== connectCanvasSourceId
      ) {
        try {
          await createNodeConnection({
            fromNodeId: connectCanvasSourceId,
            toNodeId: node.id,
            relationshipType: connectRelType,
            reason: connectReason.trim() || undefined,
          });
          setConnectCanvasSourceId(null);
          setConnectOpen(false);
          setConnectReason('');
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Could not connect selected nodes.',
            'danger'
          );
          setConnectCanvasSourceId(null);
        }
        return;
      }
      return;
    }

    setSelectedNodeId(node ? node.id : null);
    setConnectOpen(false);
  };

  const totalBranchItems = (cat: KnowledgeCategory) =>
    memories.filter((m) => m.category === cat).length +
    customNodes.filter((n) => n.category === cat).length;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden">
      {/* Top Floating Filter & Status Bar */}
      <div className="pointer-events-none absolute top-4 right-4 left-4 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="mg-glass pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-2xl p-1.5">
          <button
            type="button"
            onClick={() => setActiveFilter('All')}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
              activeFilter === 'All'
                ? 'bg-[#7C3AED] text-[#F7F2FF]'
                : 'text-[#C4B8D8] hover:bg-white/5'
            }`}
          >
            All Branches ({memories.length + customNodes.length})
          </button>
          {KNOWLEDGE_CATEGORIES.filter((cat) => totalBranchItems(cat) > 0).map((cat) => {
            const count = totalBranchItems(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveFilter(cat)}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  activeFilter === cat
                    ? 'bg-[#45DDF5]/20 text-[#45DDF5]'
                    : 'text-[#C4B8D8] hover:bg-white/5'
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <div className="mg-glass hidden items-center gap-3 rounded-2xl px-3.5 py-2 text-xs text-[#C4B8D8] md:flex">
            <span className="inline-flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 text-[#45DDF5]" />
              <strong className="text-[#F7F2FF]">{totalEdgesCount}</strong> cross-root links
            </span>
            <span className="text-[#755B91]">·</span>
            <span>Click any branch or node to inspect</span>
          </div>

          <button
            type="button"
            onClick={() => openCreateNodeModal()}
            className="mg-glass inline-flex items-center gap-1.5 rounded-2xl border-[#45DDF5]/35 px-3.5 py-2 text-xs font-semibold text-[#45DDF5] transition hover:bg-[#45DDF5]/12"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Node</span>
          </button>
        </div>
      </div>

      {/* Empty Grove Onboarding Overlay if 0 items */}
      {memories.length === 0 && customNodes.length === 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-20 z-20 flex justify-center px-4">
          <div className="mg-glass-elevated pointer-events-auto max-w-md rounded-2xl p-5 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-[#45DDF5]" />
            <h2 className="mt-2 text-base font-bold text-[#F7F2FF]">
              Your Mangrove Tree is ready to grow
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#C4B8D8]">
              Feed Mindgrove a note, PDF, screenshot, website article, or create a knowledge node
              directly to grow your first branch.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setQuickCaptureOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-2 text-xs font-semibold text-[#F7F2FF]"
              >
                <Plus className="h-4 w-4" />
                Add First Memory
              </button>
              <button
                type="button"
                onClick={() => openCreateNodeModal()}
                className="inline-flex items-center gap-2 rounded-xl border border-[#45DDF5]/40 bg-[#100B1C] px-4 py-2 text-xs font-semibold text-[#45DDF5]"
              >
                <Plus className="h-4 w-4" />
                Create Node
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Living Mangrove Canvas */}
      <div className="flex-1">
        <MangroveTreeCanvas
          graph={graph}
          selectedNodeId={selectedNodeId}
          recentNodeId={recentNodeId}
          connectSourceNodeId={connectCanvasSourceId}
          onCancelConnectMode={() => setConnectCanvasSourceId(null)}
          onSelectNode={handleCanvasNodeClick}
          onToggleCategoryCollapse={toggleCategoryCollapse}
        />
      </div>

      {/* Contextual Tree Information Panel (Dark-Purple Glass) */}
      {selectedNode && (
        <aside
          className="mg-glass-elevated absolute right-4 bottom-16 z-30 flex max-h-[75vh] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-3xl sm:top-20 sm:bottom-20 sm:w-[400px]"
          aria-label="Tree information panel"
        >
          <div className="flex items-start justify-between gap-3 border-b border-[#755B91]/30 px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#45DDF5]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: selectedNode.accentColor }}
                />
                <span>{selectedNode.category}</span>
                {selectedNode.kind === 'knowledge-node' && (
                  <span className="rounded bg-[#A855F7]/20 px-1.5 py-0.5 text-[10px] text-[#C084FC]">
                    Node
                  </span>
                )}
              </div>
              <h2 className="mt-1 truncate text-lg font-bold text-[#F7F2FF]">
                {selectedNode.label}
              </h2>
              <p className="truncate text-xs text-[#9185A5]">{selectedNode.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedNodeId(null);
                setConnectOpen(false);
                setConnectCanvasSourceId(null);
              }}
              className="rounded-lg p-1.5 text-[#9185A5] transition hover:bg-white/5 hover:text-[#F7F2FF]"
              aria-label="Close information panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
            {selectedNode.kind === 'core' && (
              <div className="space-y-4">
                <p className="text-xs leading-relaxed text-[#C4B8D8]">
                  The central AI chip powers your living Mangrove network—extracting themes,
                  computing semantic embeddings, detecting deadlines, and linking related ideas
                  across your memories and custom nodes.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-[#755B91]/30 bg-[#100B1C]/80 p-3">
                    <div className="text-[11px] text-[#9185A5]">Memories & Nodes</div>
                    <div className="mt-0.5 text-xl font-bold text-[#F7F2FF]">
                      {memories.length + customNodes.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#755B91]/30 bg-[#100B1C]/80 p-3">
                    <div className="text-[11px] text-[#9185A5]">Active Tasks</div>
                    <div className="mt-0.5 text-xl font-bold text-[#45DDF5]">
                      {tasks.filter((t) => !t.completed).length}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRoute('explore')}
                  className="w-full rounded-xl bg-[#7C3AED] px-4 py-2.5 text-xs font-semibold text-[#F7F2FF] transition hover:bg-[#A855F7]"
                >
                  Search Across All Memories
                </button>
              </div>
            )}

            {selectedNode.kind === 'category' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#C4B8D8]">
                    Branch Visibility
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        openCreateNodeModal(selectedNode.category as KnowledgeCategory)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[#45DDF5]/35 bg-[#45DDF5]/10 px-2.5 py-1 text-xs font-medium text-[#45DDF5]"
                    >
                      <Plus className="h-3 w-3" />
                      Add Node
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleCategoryCollapse(selectedNode.category)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#755B91]/40 bg-[#100B1C] px-2.5 py-1 text-xs text-[#F7F2FF]"
                    >
                      {collapsedCategories.has(selectedNode.category as KnowledgeCategory) ? (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          Expand
                        </>
                      ) : (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          Collapse
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {selectedCategoryItems.length === 0 ? (
                  <div className="rounded-xl border border-[#755B91]/25 bg-[#100B1C]/70 p-4 text-xs text-[#9185A5]">
                    No nodes rooted in {selectedNode.category} yet. Feed Mindgrove any note,
                    document, or create a node directly to grow this branch.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                      Nodes on this branch ({selectedCategoryItems.length})
                    </div>
                    {selectedCategoryItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedNodeId(item.id)}
                        className="w-full rounded-xl border border-[#755B91]/25 bg-[#100B1C]/75 p-3 text-left transition hover:border-[#45DDF5]/45"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-[#F7F2FF]">
                            {item.title}
                          </span>
                          <span className="shrink-0 text-[10px] uppercase text-[#9185A5]">
                            {item.kind}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-[#C4B8D8]">{item.summary}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {isLeafSelected && (
              <>
                <div className="rounded-xl border border-[#C084FC]/20 bg-[#100B1C]/80 p-3.5">
                  <div className="mb-1 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#45DDF5]">
                      <Layers className="h-3.5 w-3.5" />
                      Summary
                    </div>
                    <button
                      type="button"
                      onClick={openEditSelectedNode}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C084FC] hover:text-[#45DDF5]"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-[#F7F2FF]">
                    {selectedMemory
                      ? selectedMemory.summary
                      : selectedCustomNode?.summary || 'No summary added yet.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl border border-[#755B91]/25 bg-[#100B1C]/65 p-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#9185A5]">
                      Source
                    </div>
                    <div className="mt-0.5 truncate font-medium text-[#C4B8D8]">
                      {selectedMemory
                        ? selectedMemory.sourceLabel
                        : selectedCustomNode?.sourceLabel || 'Knowledge Node'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#755B91]/25 bg-[#100B1C]/65 p-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#9185A5]">
                      Date Added
                    </div>
                    <div className="mt-0.5 font-medium text-[#C4B8D8]">
                      {formatShortDate(
                        selectedMemory
                          ? selectedMemory.createdAt
                          : selectedCustomNode?.createdAt
                      )}
                    </div>
                  </div>
                </div>

                {/* Tags / Topics & People */}
                {((selectedMemory &&
                  (selectedMemory.topics.length > 0 || selectedMemory.people.length > 0)) ||
                  (selectedCustomNode && selectedCustomNode.tags.length > 0)) && (
                  <div className="space-y-2">
                    {(selectedMemory?.topics.length || selectedCustomNode?.tags.length) ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-[#C084FC]" />
                        {(selectedMemory?.topics || selectedCustomNode?.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md bg-[#211831] px-2 py-0.5 text-[11px] text-[#C4B8D8]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {selectedMemory && selectedMemory.people.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-[#E879F9]" />
                        {selectedMemory.people.map((person) => (
                          <span
                            key={person}
                            className="rounded-md bg-[#211831] px-2 py-0.5 text-[11px] text-[#E879F9]"
                          >
                            {person}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Connected Nodes & Relationship Management */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                      Connected Nodes ({selectedConnections.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => setConnectOpen((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#45DDF5]/35 bg-[#45DDF5]/10 px-2 py-1 text-[11px] font-semibold text-[#45DDF5] transition hover:bg-[#45DDF5]/20"
                    >
                      <Link2 className="h-3 w-3" />
                      {connectOpen ? 'Close' : 'Connect Node'}
                    </button>
                  </div>

                  {connectOpen && (
                    <form
                      onSubmit={handleConnectSubmit}
                      className="mb-3 space-y-2.5 rounded-2xl border border-[#45DDF5]/30 bg-[#100B1C]/90 p-3"
                    >
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#C4B8D8]">
                          Relationship Type
                        </label>
                        <select
                          value={connectRelType}
                          onChange={(e) => setConnectRelType(e.target.value as RelationshipType)}
                          className="w-full rounded-xl border border-[#755B91]/40 bg-[#171126] px-2.5 py-1.5 text-xs text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
                        >
                          {RELATIONSHIP_TYPES.map((rel) => (
                            <option key={rel} value={rel}>
                              {rel}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#C4B8D8]">
                          Target Node
                        </label>
                        <select
                          value={connectTargetId}
                          onChange={(e) => setConnectTargetId(e.target.value)}
                          className="w-full rounded-xl border border-[#755B91]/40 bg-[#171126] px-2.5 py-1.5 text-xs text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
                        >
                          <option value="">
                            {availableConnectTargets.length === 0
                              ? 'All nodes already connected'
                              : 'Select a node to connect...'}
                          </option>
                          {availableConnectTargets.map((target) => (
                            <option key={target.id} value={target.id}>
                              {target.title} ({target.category})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <input
                          type="text"
                          value={connectReason}
                          onChange={(e) => setConnectReason(e.target.value)}
                          placeholder="Reason or context note (optional)"
                          className="w-full rounded-xl border border-[#755B91]/40 bg-[#171126] px-2.5 py-1.5 text-xs text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={connecting || !connectTargetId}
                          className="flex-1 rounded-xl bg-[#7C3AED] px-3 py-1.5 text-xs font-semibold text-[#F7F2FF] transition hover:bg-[#A855F7] disabled:opacity-50"
                        >
                          {connecting ? 'Linking...' : 'Save Connection'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedNode) {
                              setConnectCanvasSourceId(selectedNode.id);
                            }
                          }}
                          className="rounded-xl border border-[#C084FC]/40 bg-[#211831] px-2.5 py-1.5 text-[11px] font-medium text-[#C084FC] hover:text-[#45DDF5]"
                          title="Click a second node directly on the tree"
                        >
                          Pick on Tree
                        </button>
                      </div>
                    </form>
                  )}

                  {selectedConnections.length === 0 ? (
                    <p className="text-xs text-[#9185A5]">
                      No cross-links established yet. Click <strong>Connect Node</strong> to build a
                      relationship on the tree.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedConnections.map((item) => (
                        <div
                          key={item.connection.id}
                          className="flex items-start justify-between gap-2 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/75 p-2.5 transition hover:border-[#45DDF5]/45"
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedNodeId(item.otherId)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-[#F7F2FF]">
                                {item.otherTitle}
                              </span>
                              <span className="rounded bg-[#45DDF5]/14 px-1.5 py-0.5 text-[10px] font-medium text-[#45DDF5]">
                                {item.connection.relationshipType}
                              </span>
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#9185A5]">
                              {item.connection.reason}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              requestConfirm({
                                title: 'Remove connection?',
                                description: `Unlink "${selectedNode.label}" and "${item.otherTitle}"?`,
                                confirmLabel: 'Remove',
                                danger: true,
                                onConfirm: () => deleteNodeConnection(item.connection.id),
                              })
                            }
                            className="shrink-0 rounded-lg p-1 text-[#9185A5] transition hover:bg-[#FF5C7A]/12 hover:text-[#FF5C7A]"
                            title="Remove connection"
                            aria-label={`Disconnect ${item.otherTitle}`}
                          >
                            <Unlink className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Associated Memories for custom nodes */}
                {selectedCustomNode &&
                  selectedConnections.some((c) => c.otherKind === 'Memory') && (
                    <div>
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                        Associated Memories
                      </div>
                      <div className="space-y-1.5">
                        {selectedConnections
                          .filter((c) => c.otherKind === 'Memory')
                          .map((c) => (
                            <button
                              key={`mem_${c.otherId}`}
                              type="button"
                              onClick={() => setViewingMemoryId(c.otherId)}
                              className="flex w-full items-center justify-between rounded-xl border border-[#755B91]/25 bg-[#100B1C]/70 px-3 py-2 text-left text-xs text-[#F7F2FF] transition hover:border-[#C084FC]/45"
                            >
                              <span className="truncate">{c.otherTitle}</span>
                              <span className="ml-2 shrink-0 text-[11px] text-[#45DDF5]">
                                Open
                              </span>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                {linkedTasks.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                      <Calendar className="h-3.5 w-3.5 text-[#FFC66D]" />
                      Associated Tasks ({linkedTasks.length})
                    </div>
                    <div className="space-y-1.5">
                      {linkedTasks.map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => setRoute('task-manager')}
                          className="flex w-full items-center justify-between rounded-xl border border-[#755B91]/25 bg-[#100B1C]/70 px-3 py-2 text-left text-xs transition hover:border-[#FFC66D]/45"
                        >
                          <span
                            className={
                              task.completed ? 'text-[#9185A5] line-through' : 'text-[#F7F2FF]'
                            }
                          >
                            {task.title}
                          </span>
                          <span className="ml-2 shrink-0 text-[11px] text-[#FFC66D]">
                            {formatShortDate(task.dueDate)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {selectedMemory && (
            <div className="flex items-center gap-2 border-t border-[#755B91]/30 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setViewingMemoryId(selectedMemory.id)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-2 text-xs font-semibold text-[#F7F2FF] transition hover:brightness-110"
              >
                <FileText className="h-3.5 w-3.5" />
                Open Original Source
              </button>
              {selectedMemory.sourceUrl && (
                <a
                  href={selectedMemory.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] p-2 text-[#45DDF5] transition hover:border-[#45DDF5]"
                  title="Open source URL"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
              <button
                type="button"
                onClick={() =>
                  requestConfirm({
                    title: 'Delete memory from Knowledge Tree?',
                    description: `Permanently delete "${selectedMemory.title}" and remove its root connections?`,
                    confirmLabel: 'Delete',
                    danger: true,
                    onConfirm: () => deleteMemory(selectedMemory.id),
                  })
                }
                className="rounded-xl border border-[#FF5C7A]/35 bg-[#FF5C7A]/10 p-2 text-[#FF5C7A] transition hover:bg-[#FF5C7A]/20"
                title="Delete memory"
                aria-label="Delete memory"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}

          {selectedCustomNode && (
            <div className="flex items-center gap-2 border-t border-[#755B91]/30 px-5 py-3.5">
              <button
                type="button"
                onClick={openEditSelectedNode}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-2 text-xs font-semibold text-[#F7F2FF] transition hover:brightness-110"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Node
              </button>
              <button
                type="button"
                onClick={() =>
                  requestConfirm({
                    title: 'Delete knowledge node?',
                    description: `Delete "${selectedCustomNode.title}" and remove its connected edges?`,
                    confirmLabel: 'Delete Node',
                    danger: true,
                    onConfirm: () => deleteKnowledgeNode(selectedCustomNode.id),
                  })
                }
                className="rounded-xl border border-[#FF5C7A]/35 bg-[#FF5C7A]/10 p-2 text-[#FF5C7A] transition hover:bg-[#FF5C7A]/20"
                title="Delete node"
                aria-label="Delete node"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </aside>
      )}

      {/* Create / Edit Knowledge Node Modal */}
      {nodeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090611]/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="node-editor-title"
        >
          <div className="mg-glass-elevated w-full max-w-lg rounded-3xl p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="node-editor-title" className="text-lg font-bold text-[#F7F2FF]">
                  {editingNodeId
                    ? editingNodeKind === 'memory'
                      ? 'Edit Memory Node'
                      : 'Edit Knowledge Node'
                    : 'Create Knowledge Node'}
                </h2>
                <p className="mt-1 text-xs text-[#C4B8D8]">
                  Add or update a concept, document anchor, or topic inside your Mangrove Tree.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNodeModalOpen(false)}
                className="rounded-lg p-1.5 text-[#9185A5] hover:bg-white/5 hover:text-[#F7F2FF]"
                aria-label="Close node editor"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveNodeModal} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">Title</label>
                <input
                  type="text"
                  required
                  value={nodeTitle}
                  onChange={(e) => setNodeTitle(e.target.value)}
                  placeholder="e.g., Distributed Systems Architecture"
                  className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">Category</label>
                  <select
                    value={nodeCategory}
                    onChange={(e) => setNodeCategory(e.target.value as KnowledgeCategory)}
                    className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
                  >
                    {KNOWLEDGE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={nodeTagsInput}
                    onChange={(e) => setNodeTagsInput(e.target.value)}
                    placeholder="research, architecture, q4"
                    className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">
                  Description / Summary
                </label>
                <textarea
                  rows={4}
                  value={nodeSummary}
                  onChange={(e) => setNodeSummary(e.target.value)}
                  placeholder="Describe what this node represents and how it fits into your knowledge network..."
                  className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] p-3 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                />
              </div>

              {nodeError && (
                <div className="rounded-xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/12 px-3 py-2 text-xs text-[#FF5C7A]">
                  {nodeError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNodeModalOpen(false)}
                  className="rounded-xl border border-[#755B91]/40 bg-[#171126] px-4 py-2 text-xs font-medium text-[#C4B8D8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNode}
                  className="rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-5 py-2 text-xs font-semibold text-[#F7F2FF] transition hover:brightness-110 disabled:opacity-60"
                >
                  {savingNode ? 'Saving...' : editingNodeId ? 'Save Changes' : 'Create Node'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
