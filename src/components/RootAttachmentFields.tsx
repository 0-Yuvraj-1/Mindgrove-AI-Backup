import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, GitBranch, Tag } from 'lucide-react';
import {
  KNOWLEDGE_CATEGORIES,
  RELATIONSHIP_TYPES,
  type KnowledgeCategory,
  type KnowledgeNodeRecord,
  type MemoryItem,
  type RelationshipType,
} from '../types/mindgrove';

export interface RootTargetOption {
  id: string;
  title: string;
  category: KnowledgeCategory;
  kind: 'node' | 'memory';
}

interface RootAttachmentFieldsProps {
  memories: MemoryItem[];
  nodes: KnowledgeNodeRecord[];
  tagsInput: string;
  onTagsInputChange: (val: string) => void;
  attachedRootIds: string[];
  onToggleRootId: (id: string) => void;
  relationshipType: RelationshipType;
  onRelationshipTypeChange: (rel: RelationshipType) => void;
  showTitleAndCategory?: boolean;
  title?: string;
  onTitleChange?: (val: string) => void;
  category?: KnowledgeCategory | '';
  onCategoryChange?: (val: KnowledgeCategory | '') => void;
  disabled?: boolean;
  compact?: boolean;
}

export function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned.slice(0, 60));
    if (out.length >= 8) break;
  }
  return out;
}

export const RootAttachmentFields: React.FC<RootAttachmentFieldsProps> = ({
  memories,
  nodes,
  tagsInput,
  onTagsInputChange,
  attachedRootIds,
  onToggleRootId,
  relationshipType,
  onRelationshipTypeChange,
  showTitleAndCategory = false,
  title = '',
  onTitleChange,
  category = '',
  onCategoryChange,
  disabled = false,
  compact = false,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [rootFilter, setRootFilter] = useState('');

  const allTargets = useMemo<RootTargetOption[]>(() => {
    const nodeItems: RootTargetOption[] = nodes.map((n) => ({
      id: n.id,
      title: n.title,
      category: n.category,
      kind: 'node',
    }));
    const memItems: RootTargetOption[] = memories.map((m) => ({
      id: m.id,
      title: m.title,
      category: m.category,
      kind: 'memory',
    }));
    return [...nodeItems, ...memItems];
  }, [nodes, memories]);

  const filteredTargets = useMemo(() => {
    const q = rootFilter.trim().toLowerCase();
    if (!q) return allTargets.slice(0, 14);
    return allTargets
      .filter(
        (t) => t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [allTargets, rootFilter]);

  const selectedCount = attachedRootIds.length;
  const tagCount = parseTagsInput(tagsInput).length;

  return (
    <div className="rounded-2xl border border-[#755B91]/30 bg-[#100B1C]/65 p-3.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-[#C4B8D8] transition hover:text-[#F7F2FF]"
      >
        <span className="flex items-center gap-2">
          <GitBranch className="h-3.5 w-3.5 text-[#45DDF5]" />
          <span>Attach Roots &amp; Tags</span>
          {(selectedCount > 0 || tagCount > 0) && (
            <span className="rounded-md border border-[#45DDF5]/35 bg-[#45DDF5]/12 px-1.5 py-0.5 text-[10px] font-medium text-[#45DDF5]">
              {selectedCount > 0 ? `${selectedCount} root${selectedCount === 1 ? '' : 's'}` : ''}
              {selectedCount > 0 && tagCount > 0 ? ' · ' : ''}
              {tagCount > 0 ? `${tagCount} tag${tagCount === 1 ? '' : 's'}` : ''}
            </span>
          )}
        </span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5 text-[#9185A5]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[#9185A5]" />
        )}
      </button>

      {expanded && (
        <div className={`mt-3 space-y-3 ${compact ? 'text-xs' : ''}`}>
          {showTitleAndCategory && onTitleChange && onCategoryChange && (
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#9185A5]">
                  Custom Title (optional)
                </label>
                <input
                  type="text"
                  disabled={disabled}
                  value={title}
                  onChange={(e) => onTitleChange(e.target.value)}
                  placeholder="Auto-detected from source if blank"
                  className="w-full rounded-xl border border-[#755B91]/40 bg-[#090611]/70 px-3 py-1.5 text-xs text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#9185A5]">
                  Branch Category (optional)
                </label>
                <select
                  disabled={disabled}
                  value={category}
                  onChange={(e) => onCategoryChange(e.target.value as KnowledgeCategory | '')}
                  className="w-full rounded-xl border border-[#755B91]/40 bg-[#090611]/70 px-3 py-1.5 text-xs text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
                >
                  <option value="">Auto-classify branch</option>
                  {KNOWLEDGE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#9185A5]">
                <Tag className="h-3 w-3 text-[#C084FC]" />
                Root Tags (comma-separated)
              </label>
              <input
                type="text"
                disabled={disabled}
                value={tagsInput}
                onChange={(e) => onTagsInputChange(e.target.value)}
                placeholder="e.g. IEEE, Security, Research"
                className="w-full rounded-xl border border-[#755B91]/40 bg-[#090611]/70 px-3 py-1.5 text-xs text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#9185A5]">
                Root Relationship
              </label>
              <select
                disabled={disabled}
                value={relationshipType}
                onChange={(e) => onRelationshipTypeChange(e.target.value as RelationshipType)}
                className="w-full rounded-xl border border-[#755B91]/40 bg-[#090611]/70 px-3 py-1.5 text-xs text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
              >
                {RELATIONSHIP_TYPES.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-[11px] font-medium text-[#9185A5]">
                Connect directly to existing tree roots ({allTargets.length} available)
              </label>
              {allTargets.length > 6 && (
                <input
                  type="text"
                  disabled={disabled}
                  value={rootFilter}
                  onChange={(e) => setRootFilter(e.target.value)}
                  placeholder="Filter roots..."
                  className="w-32 rounded-lg border border-[#755B91]/35 bg-[#090611]/70 px-2 py-0.5 text-[11px] text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                />
              )}
            </div>

            {allTargets.length === 0 ? (
              <p className="text-[11px] text-[#9185A5]">
                Your first memory will establish the initial root on the Mangrove Tree.
              </p>
            ) : (
              <div className="scrollbar-thin flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pr-1">
                {filteredTargets.map((target) => {
                  const selected = attachedRootIds.includes(target.id);
                  return (
                    <button
                      key={target.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onToggleRootId(target.id)}
                      title={`${target.category}: ${target.title}`}
                      className={`inline-flex max-w-[210px] items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition ${
                        selected
                          ? 'border-[#45DDF5]/60 bg-[#45DDF5]/15 font-medium text-[#45DDF5]'
                          : 'border-[#755B91]/30 bg-[#171126]/80 text-[#C4B8D8] hover:border-[#C084FC]/45'
                      }`}
                    >
                      <span className="truncate">{target.title}</span>
                    </button>
                  );
                })}
                {filteredTargets.length === 0 && (
                  <span className="text-[11px] text-[#9185A5]">No roots matched "{rootFilter}".</span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
