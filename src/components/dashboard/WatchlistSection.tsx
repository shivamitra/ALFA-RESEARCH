import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isVerifiedActiveProfile } from '../../services/userService';
import {
  addWatchlistItem,
  buildAvailableWatchlistCategories,
  deleteWatchlistItem,
  normalizeWatchlistSymbol,
  updateWatchlistItem,
  validateCreateWatchlistInput,
  validateUpdateWatchlistInput,
  WATCHLIST_CATEGORIES,
  WATCHLIST_EXCHANGES,
  WATCHLIST_LIMITS,
  type WatchlistExchange,
} from '../../services/watchlistService';
import type { WatchlistItem } from '../../types/domain';

interface WatchlistSectionProps {
  items: WatchlistItem[];
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
}

export function WatchlistSection({
  items,
  loading,
  error,
  onRefresh,
}: WatchlistSectionProps) {
  const { user, profile } = useAuth();
  const isAccountActive = isVerifiedActiveProfile(profile);
  const symbolInputRef = useRef<HTMLInputElement | null>(null);

  // Add form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [symbol, setSymbol] = useState('');
  const [exchange, setExchange] = useState<WatchlistExchange>('NSE');
  const [instrumentName, setInstrumentName] = useState('');
  const [category, setCategory] = useState<string>(WATCHLIST_CATEGORIES[0]);
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [exchangeFilter, setExchangeFilter] = useState<'ALL' | WatchlistExchange>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Inline Edit state (strictly category + notes per firestore.rules)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<string>(WATCHLIST_CATEGORIES[0]);
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Two-step inline Delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const availableCategories = useMemo(
    () => buildAvailableWatchlistCategories(items),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const matchesExchange = exchangeFilter === 'ALL' || item.exchange === exchangeFilter;
      const matchesCategory = categoryFilter === 'ALL' || item.category === categoryFilter;
      const matchesSearch =
        q === '' ||
        item.symbol.toLowerCase().includes(q) ||
        item.instrumentName.toLowerCase().includes(q) ||
        (item.notes ?? '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchesExchange && matchesCategory && matchesSearch;
    });
  }, [items, exchangeFilter, categoryFilter, searchQuery]);

  const handleOpenAddForm = () => {
    setShowAddForm(true);
    setActionError(null);
    setActionSuccess(null);
    setTimeout(() => symbolInputRef.current?.focus(), 0);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setActionError(null);
    setActionSuccess(null);

    const normalizedSymbol = normalizeWatchlistSymbol(symbol);
    const errors = validateCreateWatchlistInput(
      {
        symbol: normalizedSymbol,
        exchange,
        instrumentName,
        category,
        notes,
      },
      items
    );

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await addWatchlistItem(user.uid, {
        symbol: normalizedSymbol,
        exchange,
        instrumentName,
        category,
        notes,
      });
      setSymbol('');
      setInstrumentName('');
      setNotes('');
      setFieldErrors({});
      setShowAddForm(false);
      setActionSuccess(
        `Added ${exchange}: ${normalizedSymbol} to your personal study watchlist.`
      );
      await onRefresh();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to save watchlist instrument.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (item: WatchlistItem) => {
    setEditingId(item.id);
    setEditCategory(item.category);
    setEditNotes(item.notes ?? '');
    setConfirmDeleteId(null);
    setActionError(null);
    setActionSuccess(null);
  };

  const handleSaveEdit = async (item: WatchlistItem) => {
    setActionError(null);
    setActionSuccess(null);
    const errors = validateUpdateWatchlistInput({
      category: editCategory,
      notes: editNotes,
    });
    if (Object.keys(errors).length > 0) {
      setActionError(Object.values(errors)[0]);
      return;
    }

    setSavingEdit(true);
    try {
      await updateWatchlistItem(item.id, {
        category: editCategory,
        notes: editNotes,
      });
      setEditingId(null);
      setActionSuccess(`Updated study notes for ${item.exchange}: ${item.symbol}.`);
      await onRefresh();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update watchlist entry.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (item: WatchlistItem) => {
    setActionError(null);
    setActionSuccess(null);
    setDeletingId(item.id);
    try {
      await deleteWatchlistItem(item.id);
      setConfirmDeleteId(null);
      setActionSuccess(`Removed ${item.exchange}: ${item.symbol} from your watchlist.`);
      await onRefresh();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to delete watchlist entry.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Action */}
      <div className="border-b border-[#E5E9EF] pb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#8E733E]">
            Owner-Scoped Study Notebook · Not Investment Recommendations
          </p>
          <h1 className="font-serif text-3xl font-semibold text-[#172B4D]">Personal Watchlist</h1>
          <p className="text-sm text-[#526174] max-w-2xl leading-relaxed">
            Save user-selected NSE or BSE symbols and private study notes for your own reference.
            Entries are strictly scoped to your account UID in Cloud Firestore.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
          <button
            type="button"
            disabled={!isAccountActive || items.length >= WATCHLIST_LIMITS.maxItemsPerMember}
            onClick={() => (showAddForm ? setShowAddForm(false) : handleOpenAddForm())}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {showAddForm ? 'Close Form' : 'Add Instrument'}
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {actionError && (
        <div
          role="alert"
          className="p-4 bg-[#FAFAF7] border border-[#C64747]/40 text-xs text-[#C64747] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="p-4 bg-[#FAFAF7] border border-[#16845B]/40 text-xs text-[#16845B] flex items-start justify-between gap-3">
          <span>{actionSuccess}</span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            aria-label="Dismiss notification"
            className="text-[#526174] hover:text-[#172B4D]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Add Instrument Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreate}
          noValidate
          className="border border-[#E5E9EF] bg-[#FAFAF7] p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#172B4D]">
                Add Study Instrument
              </h2>
              <p className="text-xs text-[#526174] mt-0.5">
                Enter any NSE/BSE symbol you wish to track in your private study list.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs font-medium text-[#526174] hover:text-[#172B4D]"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-3">
              <label
                htmlFor="wl-symbol"
                className="block text-xs font-semibold text-[#172B4D] mb-1.5"
              >
                Ticker Symbol <span className="text-[#8E733E]">*</span>
              </label>
              <input
                ref={symbolInputRef}
                id="wl-symbol"
                type="text"
                required
                maxLength={WATCHLIST_LIMITS.symbolMax}
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                placeholder="e.g. NIFTYBEES"
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm text-[#182230] focus:border-[#172B4D]"
              />
              {fieldErrors.symbol && (
                <p className="mt-1 text-xs text-[#C64747]">{fieldErrors.symbol}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="wl-exchange"
                className="block text-xs font-semibold text-[#172B4D] mb-1.5"
              >
                Exchange <span className="text-[#8E733E]">*</span>
              </label>
              <select
                id="wl-exchange"
                value={exchange}
                onChange={(e) => setExchange(e.target.value as WatchlistExchange)}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm text-[#182230] focus:border-[#172B4D]"
              >
                {WATCHLIST_EXCHANGES.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="wl-name"
                className="block text-xs font-semibold text-[#172B4D] mb-1.5"
              >
                Instrument Name <span className="text-[#8E733E]">*</span>
              </label>
              <input
                id="wl-name"
                type="text"
                required
                maxLength={WATCHLIST_LIMITS.instrumentNameMax}
                value={instrumentName}
                onChange={(e) => setInstrumentName(e.target.value)}
                placeholder="Full company or index name"
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm text-[#182230] focus:border-[#172B4D]"
              />
              {fieldErrors.instrumentName && (
                <p className="mt-1 text-xs text-[#C64747]">{fieldErrors.instrumentName}</p>
              )}
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="wl-category"
                className="block text-xs font-semibold text-[#172B4D] mb-1.5"
              >
                Study Category <span className="text-[#8E733E]">*</span>
              </label>
              <select
                id="wl-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm text-[#182230] focus:border-[#172B4D]"
              >
                {WATCHLIST_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="wl-notes" className="text-xs font-semibold text-[#172B4D]">
                Personal Study Notes (Optional)
              </label>
              <span className="font-mono text-xs text-[#526174] tabular-nums">
                {notes.length}/{WATCHLIST_LIMITS.notesMax}
              </span>
            </div>
            <textarea
              id="wl-notes"
              rows={2}
              maxLength={WATCHLIST_LIMITS.notesMax}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Document what balance-sheet, sector, or technical structure aspect you are studying..."
              className="w-full px-3 py-2 text-sm bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm text-[#182230] focus:border-[#172B4D]"
            />
            {fieldErrors.notes && (
              <p className="mt-1 text-xs text-[#C64747]">{fieldErrors.notes}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-[#526174]">
              Symbol, exchange, and instrument name are locked after creation; category and study
              notes can be edited anytime.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm transition-colors"
            >
              {submitting ? 'Saving...' : 'Save to Watchlist'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Toolbar */}
      <div className="border border-[#E5E9EF] bg-[#FFFFFF] p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-[#526174] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by symbol, instrument, or note..."
            aria-label="Filter personal watchlist"
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#172B4D] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter by exchange"
            className="inline-flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-sm"
          >
            {(['ALL', 'NSE', 'BSE'] as const).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setExchangeFilter(ex)}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded-sm transition-colors ${
                  exchangeFilter === ex
                    ? 'bg-[#FFFFFF] text-[#172B4D] shadow-xs'
                    : 'text-[#526174] hover:text-[#172B4D]'
                }`}
              >
                {ex === 'ALL' ? 'All Exchanges' : ex}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by study category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#172B4D]"
          >
            <option value="ALL">All Categories</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Content States: Loading / Error / Empty / Populated */}
      {loading ? (
        <div
          aria-busy="true"
          aria-label="Loading watchlist"
          className="border border-[#E5E9EF] bg-[#FFFFFF] divide-y divide-[#E5E9EF]"
        >
          {[1, 2, 3].map((row) => (
            <div key={row} className="p-4 flex items-center justify-between gap-4">
              <div className="h-4 w-48 bg-[#F3F5F8] animate-pulse" />
              <div className="h-4 w-28 bg-[#F3F5F8] animate-pulse" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="border border-[#C64747]/40 bg-[#FAFAF7] p-8 text-center space-y-3"
        >
          <p className="font-serif text-xl font-semibold text-[#172B4D]">
            Unable to Load Watchlist
          </p>
          <p className="text-xs text-[#C64747] max-w-lg mx-auto">{error}</p>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] rounded-sm hover:bg-[#0F1E38]"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry Watchlist Load
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-10 text-center space-y-3">
          <Bookmark className="w-6 h-6 text-[#8E733E] mx-auto" aria-hidden="true" />
          <h2 className="font-serif text-xl font-semibold text-[#172B4D]">
            Your personal study watchlist is empty
          </h2>
          <p className="text-xs text-[#526174] max-w-md mx-auto leading-relaxed">
            Save NSE or BSE instruments you are studying personally along with category tags and
            research notes. Watchlist items remain private to your account.
          </p>
          <div className="pt-1">
            <button
              type="button"
              disabled={!isAccountActive}
              onClick={handleOpenAddForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add First Instrument
            </button>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-10 text-center space-y-3">
          <p className="font-serif text-lg font-semibold text-[#172B4D]">
            No watchlist instruments match your current filters
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setExchangeFilter('ALL');
              setCategoryFilter('ALL');
            }}
            className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] rounded-sm hover:bg-[#0F1E38]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="border border-[#E5E9EF] bg-[#FFFFFF]">
          {/* Desktop High-Density Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E9EF] bg-[#FAFAF7] text-xs font-semibold text-[#526174]">
                  <th className="py-3 px-4">Symbol</th>
                  <th className="py-3 px-4">Instrument</th>
                  <th className="py-3 px-4">Study Category & Notes</th>
                  <th className="py-3 px-4">Added</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E9EF] text-xs">
                {filteredItems.map((item) => {
                  const isEditing = editingId === item.id;
                  const isConfirmingDelete = confirmDeleteId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-[#FAFAF7]/70 transition-colors align-top">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-mono font-semibold text-[#172B4D]">
                          {item.symbol}
                        </span>
                        <span className="block font-mono text-[11px] text-[#8E733E]">
                          {item.exchange}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[#172B4D] font-medium">
                        {item.instrumentName}
                      </td>
                      <td className="py-3.5 px-4 min-w-[240px]">
                        {isEditing ? (
                          <div className="space-y-2">
                            <select
                              aria-label={`Category for ${item.symbol}`}
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm text-[#172B4D]"
                            >
                              {buildAvailableWatchlistCategories(items, item.category).map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                            <textarea
                              aria-label={`Notes for ${item.symbol}`}
                              rows={2}
                              maxLength={WATCHLIST_LIMITS.notesMax}
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs bg-[#FFFFFF] border border-[#E5E9EF] rounded-sm text-[#172B4D]"
                              placeholder="Study notes (max 500 chars)"
                            />
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <p className="font-medium text-[#8E733E]">{item.category}</p>
                            {item.notes ? (
                              <p className="text-[#526174] leading-relaxed">{item.notes}</p>
                            ) : (
                              <p className="text-[#526174]/70 italic">No personal notes added</p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[#526174] tabular-nums whitespace-nowrap">
                        {new Date(item.createdAt).toISOString().slice(0, 10)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => void handleSaveEdit(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm"
                            >
                              <Check className="w-3 h-3" aria-hidden="true" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#526174] border border-[#E5E9EF] rounded-sm hover:text-[#172B4D]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => void handleDelete(item)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#C64747] hover:opacity-90 rounded-sm"
                            >
                              {deletingId === item.id ? 'Removing...' : 'Confirm Remove'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 text-xs font-medium text-[#526174] border border-[#E5E9EF] rounded-sm"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!isAccountActive}
                              onClick={() => startEdit(item)}
                              aria-label={`Edit notes for ${item.symbol}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#172B4D] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm disabled:opacity-50"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={!isAccountActive}
                              onClick={() => {
                                setConfirmDeleteId(item.id);
                                setEditingId(null);
                              }}
                              aria-label={`Remove ${item.symbol}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#C64747] border border-[#E5E9EF] hover:border-[#C64747] rounded-sm disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                              Remove
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked List */}
          <div className="md:hidden divide-y divide-[#E5E9EF]">
            {filteredItems.map((item) => {
              const isEditing = editingId === item.id;
              const isConfirmingDelete = confirmDeleteId === item.id;
              return (
                <div key={item.id} className="p-4 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-[#172B4D]">
                          {item.symbol}
                        </span>
                        <span className="text-[#526174]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-[#8E733E]">{item.exchange}</span>
                      </div>
                      <p className="text-[#172B4D] font-medium mt-0.5">{item.instrumentName}</p>
                    </div>
                    <span className="font-mono text-[#526174] tabular-nums">
                      {new Date(item.createdAt).toISOString().slice(0, 10)}
                    </span>
                  </div>

                  {isEditing ? (
                    <div className="space-y-2">
                      <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm"
                      >
                        {buildAvailableWatchlistCategories(items, item.category).map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <textarea
                        rows={2}
                        maxLength={WATCHLIST_LIMITS.notesMax}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void handleSaveEdit(item)}
                          className="px-3 py-2 text-xs font-semibold text-white bg-[#172B4D] rounded-sm"
                        >
                          Save Changes
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-2 text-xs font-medium text-[#526174] border border-[#E5E9EF] rounded-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="font-medium text-[#8E733E]">{item.category}</p>
                      {item.notes && (
                        <p className="text-[#526174] leading-relaxed">{item.notes}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => void handleDelete(item)}
                              className="px-3 py-2 text-xs font-semibold text-white bg-[#C64747] rounded-sm"
                            >
                              Confirm Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-3 py-2 text-xs font-medium text-[#526174] border border-[#E5E9EF] rounded-sm"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={!isAccountActive}
                              onClick={() => startEdit(item)}
                              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#172B4D] border border-[#E5E9EF] rounded-sm"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                              Edit Notes
                            </button>
                            <button
                              type="button"
                              disabled={!isAccountActive}
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#C64747] border border-[#E5E9EF] rounded-sm"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Watchlist Educational & Compliance Footnote */}
      <p className="text-xs text-[#526174] leading-relaxed border-t border-[#E5E9EF] pt-4">
        <strong className="text-[#172B4D]">Educational Watchlist Notice:</strong> Personal watchlist
        entries reflect member-entered study tags only. ALFA RESEARCH does not provide automated
        buy/sell signals, live market quotes, or stock recommendations in Development / Educational
        Mode.
      </p>
    </div>
  );
}
