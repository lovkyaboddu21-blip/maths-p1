import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import {
  Layers,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Plus,
  X,
  Play,
  Bookmark,
  Trash2,
} from 'lucide-react';
import { RECIPE_STEP_CATALOG } from '../data/samples';

const STORAGE_KEY = 'matrixvision_saved_recipes_v1';

const DEFAULT_SAVED_RECIPES = [
  {
    id: 'preset-clean-scan',
    name: 'Clean & Light Scan',
    steps: ['rectify', 'sharpen', 'svd'],
  },
  {
    id: 'preset-warm-blueprint',
    name: 'Editorial Soft Press',
    steps: ['mood', 'sharpen', 'svd'],
  },
];

export default function RecipeStrip({
  onRunRecipe,
  onNotify,
  isRunning,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [chain, setChain] = useState(['rectify', 'sharpen', 'svd']);
  const [savedRecipes, setSavedRecipes] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_SAVED_RECIPES;
  });
  const [isNaming, setIsNaming] = useState(false);
  const [presetName, setPresetName] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedRecipes));
    } catch {
      // Ignore storage errors
    }
  }, [savedRecipes]);

  const getLabel = (id) =>
    RECIPE_STEP_CATALOG.find((b) => b.id === id)?.label || id;

  const handleAddStep = (stepId) => {
    if (chain.length >= 3) {
      onNotify?.('Recipes hold up to 3 steps in sequence.', 'sparkle');
      return;
    }
    setChain((prev) => [...prev, stepId]);
  };

  const handleRemoveStep = (idxToRemove) => {
    setChain((prev) => prev.filter((_, idx) => idx !== idxToRemove));
  };

  const handleSavePreset = (e) => {
    e.preventDefault();
    const clean = presetName.trim();
    if (!clean || chain.length === 0) return;

    const newPreset = {
      id: `recipe-${Date.now()}`,
      name: clean.slice(0, 26),
      steps: [...chain],
    };
    setSavedRecipes((prev) => [newPreset, ...prev.slice(0, 5)]);
    setPresetName('');
    setIsNaming(false);
    onNotify?.(`Saved recipe "${newPreset.name}"`);
  };

  const handleApplySaved = (recipe) => {
    setChain(recipe.steps);
    onRunRecipe?.(recipe.steps, recipe.name);
  };

  const handleDeleteSaved = (id, e) => {
    e.stopPropagation();
    setSavedRecipes((prev) => prev.filter((r) => r.id !== id));
  };

  // Convert string array to unique items for Framer Motion Reorder.Group
  const reorderItems = chain.map((stepId, idx) => ({
    uid: `${stepId}-${idx}`,
    stepId,
    idx,
  }));

  const handleReorder = (newItems) => {
    setChain(newItems.map((item) => item.stepId));
  };

  return (
    <div className="mt-3 flex flex-col items-center">
      {/* Collapsed Header Toggle + Quick Saved Preset Chips */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-2 text-[12px] font-semibold text-slate-800 hover:bg-white cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5 text-violet-600" />
          <span>1-Click Studio Recipes</span>
          <span className="px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 text-[10.5px] font-bold">
            {chain.length}
          </span>
          {isOpen ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
          )}
        </button>

        {savedRecipes.slice(0, 3).map((recipe) => (
          <button
            key={recipe.id}
            type="button"
            onClick={() => handleApplySaved(recipe)}
            disabled={isRunning}
            className="liquid-glass px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 text-[11.5px] font-medium text-slate-700 hover:text-slate-950 hover:bg-white/80 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-2.5 h-2.5 text-violet-600 fill-violet-600" />
            <span>{recipe.name}</span>
          </button>
        ))}
      </div>

      {/* Expanded Collapsible Recipe Builder */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0, marginTop: 0 }}
            animate={{ opacity: 1, height: 'auto', marginTop: 10 }}
            exit={{ opacity: 0, height: 0, marginTop: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="w-full max-w-3xl overflow-hidden"
          >
            <div className="liquid-glass-elevated rounded-[24px] p-3.5 sm:p-4 flex flex-col gap-3">
              {/* Drag-to-Reorder Sequence Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11.5px] font-semibold text-slate-500 mr-1">
                    Sequence (drag to reorder):
                  </span>

                  {chain.length === 0 ? (
                    <span className="text-[12px] text-slate-400 italic">
                      Add up to 3 steps below
                    </span>
                  ) : (
                    <Reorder.Group
                      axis="x"
                      values={reorderItems}
                      onReorder={handleReorder}
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      {reorderItems.map((item, pos) => (
                        <Reorder.Item
                          key={item.uid}
                          value={item}
                          className="liquid-glass-pill px-2.5 py-1 rounded-full inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-900 cursor-grab active:cursor-grabbing shadow-sm"
                        >
                          <GripVertical className="w-3 h-3 text-slate-400" />
                          <span className="text-[10.5px] font-bold text-violet-600">
                            {pos + 1}.
                          </span>
                          <span>{getLabel(item.stepId)}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveStep(pos);
                            }}
                            className="p-0.5 rounded-full hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                            aria-label={`Remove ${getLabel(item.stepId)}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </Reorder.Item>
                      ))}
                    </Reorder.Group>
                  )}
                </div>

                {/* Run + Save as Preset Actions */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={chain.length === 0 || isRunning}
                    onClick={() => onRunRecipe?.(chain)}
                    className="liquid-glass-dark-pill text-white px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3 h-3 fill-white" />
                    <span>{isRunning ? 'Applying...' : 'Run Recipe'}</span>
                  </button>

                  {!isNaming ? (
                    <button
                      type="button"
                      disabled={chain.length === 0}
                      onClick={() => setIsNaming(true)}
                      className="liquid-glass-pill px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-800 hover:bg-white cursor-pointer disabled:opacity-50"
                    >
                      <Bookmark className="w-3.5 h-3.5 text-violet-600" />
                      <span>Save as Preset</span>
                    </button>
                  ) : (
                    <form onSubmit={handleSavePreset} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        placeholder="Preset name..."
                        autoFocus
                        className="px-3 py-1 rounded-full bg-white/90 border border-violet-300 text-[12px] text-slate-900 outline-none w-32"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-full bg-violet-600 text-white text-[11.5px] font-semibold cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsNaming(false)}
                        className="p-1 rounded-full text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {/* Add Step Palette */}
              <div className="pt-2.5 border-t border-slate-900/6 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 mr-1">
                  Add step:
                </span>
                {RECIPE_STEP_CATALOG.map((block) => (
                  <button
                    key={block.id}
                    type="button"
                    disabled={chain.length >= 3}
                    onClick={() => handleAddStep(block.id)}
                    className="px-2.5 py-1 rounded-full bg-white/65 hover:bg-white border border-white/90 text-[11.5px] font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
                  >
                    <Plus className="w-3 h-3 text-violet-600" />
                    <span>{block.label}</span>
                  </button>
                ))}
              </div>

              {/* Saved Recipes Management Row */}
              {savedRecipes.length > 0 && (
                <div className="pt-2 border-t border-slate-900/6 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 mr-1">
                    Saved presets:
                  </span>
                  {savedRecipes.map((recipe) => (
                    <div
                      key={recipe.id}
                      onClick={() => handleApplySaved(recipe)}
                      className="px-2.5 py-1 rounded-full bg-violet-50/80 hover:bg-violet-100/80 border border-violet-200/70 text-[11.5px] font-medium text-violet-900 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{recipe.name}</span>
                      <span className="text-[10px] text-violet-600">
                        ({recipe.steps.map(getLabel).join(' → ')})
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSaved(recipe.id, e)}
                        className="p-0.5 rounded-full hover:bg-violet-200/70 text-violet-500 cursor-pointer"
                        aria-label={`Delete ${recipe.name}`}
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
