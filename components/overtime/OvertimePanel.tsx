"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useOvertime } from "@/lib/useOvertime";
import {
  entriesOfSettlement,
  hoursLabel,
  sortedSettlements,
  splitPending,
  totalHours,
} from "@/lib/overtime";
import {
  format,
  fortnightFor,
  fortnightLabel,
  locale,
  parseDateKey,
  shiftFortnight,
  toDateKey,
  type Fortnight,
} from "@/lib/time";
import type { OvertimeEntry, OvertimeSettlement, Person } from "@/lib/types";
import { cn } from "@/lib/utils";

interface OvertimePanelProps {
  open: boolean;
  onClose: () => void;
  /** Perfil activo: solo los admin pueden liquidar. */
  currentPerson: Person | null;
}

const inputClass =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--ring)]";
const labelClass = "block text-xs font-medium text-[var(--muted)] mb-1";
const sectionClass = "text-xs font-semibold uppercase tracking-wide text-[var(--muted)]";

const MAX_HOURS = 24;

/** "5 ago" a partir de una clave yyyy-MM-dd. */
function dayLabel(key: string): string {
  return format(parseDateKey(key), "d MMM", { locale });
}

type PendingConfirm = { kind: "entry"; id: string } | { kind: "settlement"; id: string } | null;

export function OvertimePanel({ open, onClose, currentPerson }: OvertimePanelProps) {
  const { entries, settlements, loading, addEntry, updateEntry, removeEntry, settle, undoSettlement } =
    useOvertime();

  const canSettle = currentPerson?.is_admin ?? false;

  const [fortnight, setFortnight] = useState<Fortnight>(() => fortnightFor(new Date()));

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [workedOn, setWorkedOn] = useState(() => toDateKey(new Date()));
  const [hours, setHours] = useState(1);
  const [notes, setNotes] = useState("");

  const [settleOpen, setSettleOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [historyOpen, setHistoryOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm>(null);

  const split = useMemo(() => splitPending(entries, fortnight), [entries, fortnight]);
  const pending = useMemo(() => [...split.carried, ...split.inPeriod], [split]);
  const history = useMemo(() => sortedSettlements(settlements), [settlements]);

  const selectedHours = totalHours(pending.filter((e) => selectedIds.has(e.id)));

  function closePanel() {
    setFormOpen(false);
    setSettleOpen(false);
    onClose();
  }

  function openForm(entry?: OvertimeEntry) {
    if (entry) {
      setEditingId(entry.id);
      setWorkedOn(entry.worked_on);
      setHours(entry.hours);
      setNotes(entry.notes ?? "");
    } else {
      setEditingId(null);
      setWorkedOn(toDateKey(new Date()));
      setHours(1);
      setNotes("");
    }
    setSettleOpen(false);
    setFormOpen(true);
  }

  function saveEntry() {
    if (!workedOn || hours <= 0) return;
    const trimmed = notes.trim() || null;
    if (editingId) {
      updateEntry(editingId, { worked_on: workedOn, hours, notes: trimmed });
    } else {
      addEntry({ worked_on: workedOn, hours, notes: trimmed, settlement_id: null });
    }
    setFormOpen(false);
  }

  function openSettle() {
    setSelectedIds(new Set(pending.map((e) => e.id)));
    setFormOpen(false);
    setSettleOpen(true);
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function confirmSettle() {
    if (selectedIds.size === 0) return;
    settle(fortnight, [...selectedIds], currentPerson?.id ?? null);
    setSettleOpen(false);
  }

  function applyConfirm() {
    if (confirm?.kind === "entry") removeEntry(confirm.id);
    if (confirm?.kind === "settlement") undoSettlement(confirm.id);
    setConfirm(null);
  }

  return (
    <>
      <Modal open={open} onClose={closePanel} title="Horas extras">
        <div className="flex flex-col gap-4">
          <FortnightNav
            fortnight={fortnight}
            onPrev={() => setFortnight((f) => shiftFortnight(f, -1))}
            onNext={() => setFortnight((f) => shiftFortnight(f, 1))}
            onToday={() => setFortnight(fortnightFor(new Date()))}
          />

          <SummaryCard split={split} />

          {loading && <p className="text-xs text-[var(--muted)] italic">Cargando…</p>}

          {!loading && pending.length === 0 && (
            <p className="text-sm text-[var(--muted)] italic">
              Sin horas registradas en esta quincena.
            </p>
          )}

          {split.carried.length > 0 && (
            <section className="space-y-1.5">
              <h3 className={sectionClass}>Arrastre de quincenas anteriores</h3>
              {split.carried.map((e) => (
                <EntryRow
                  key={e.id}
                  entry={e}
                  selectable={settleOpen}
                  selected={selectedIds.has(e.id)}
                  onToggle={() => toggleSelected(e.id)}
                  onEdit={() => openForm(e)}
                  onDelete={() => setConfirm({ kind: "entry", id: e.id })}
                />
              ))}
            </section>
          )}

          {split.inPeriod.length > 0 && (
            <section className="space-y-1.5">
              <h3 className={sectionClass}>Esta quincena</h3>
              {split.inPeriod.map((e) => (
                <EntryRow
                  key={e.id}
                  entry={e}
                  selectable={settleOpen}
                  selected={selectedIds.has(e.id)}
                  onToggle={() => toggleSelected(e.id)}
                  onEdit={() => openForm(e)}
                  onDelete={() => setConfirm({ kind: "entry", id: e.id })}
                />
              ))}
            </section>
          )}

          {formOpen && (
            <EntryForm
              editing={editingId !== null}
              workedOn={workedOn}
              hours={hours}
              notes={notes}
              onWorkedOn={setWorkedOn}
              onHours={setHours}
              onNotes={setNotes}
              onCancel={() => setFormOpen(false)}
              onSave={saveEntry}
            />
          )}

          {settleOpen && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--border)]/20 px-4 py-3 space-y-2">
              <p className="text-xs text-[var(--muted)]">
                Marca las horas que SÍ entran en este pago. Las que desmarques quedan pendientes
                para la próxima quincena.
              </p>
              <div className="flex justify-between text-sm">
                <span>Se liquidan</span>
                <span className="font-semibold">{hoursLabel(selectedHours)}</span>
              </div>
              <div className="flex justify-between text-sm text-[var(--muted)]">
                <span>Quedan pendientes</span>
                <span>{hoursLabel(split.totalHours - selectedHours)}</span>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => setSettleOpen(false)}>
                  Cancelar
                </Button>
                <Button size="sm" onClick={confirmSettle} disabled={selectedIds.size === 0}>
                  Liquidar
                </Button>
              </div>
            </div>
          )}

          {!formOpen && !settleOpen && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => openForm()}>
                <Plus className="h-4 w-4" />
                Agregar horas
              </Button>
              {canSettle && pending.length > 0 && (
                <Button size="sm" onClick={openSettle}>
                  <Wallet className="h-4 w-4" />
                  Liquidar quincena
                </Button>
              )}
            </div>
          )}

          <HistorySection
            open={historyOpen}
            onToggle={() => setHistoryOpen((v) => !v)}
            settlements={history}
            entries={entries}
            expandedId={expandedId}
            onExpand={(id) => setExpandedId((cur) => (cur === id ? null : id))}
            canUndo={canSettle}
            onUndo={(id) => setConfirm({ kind: "settlement", id })}
          />
        </div>

        <div className="flex justify-end pt-5">
          <Button onClick={closePanel}>Listo</Button>
        </div>
      </Modal>

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm?.kind === "settlement" ? "Deshacer liquidación" : "Eliminar registro"}
      >
        <p className="text-sm text-[var(--muted)] mb-6">
          {confirm?.kind === "settlement"
            ? "Las horas de este pago volverán a quedar pendientes. ¿Continuar?"
            : "¿Estás seguro que deseas eliminar este registro de horas? Esta acción no se puede deshacer."}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirm(null)}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={applyConfirm}>
            {confirm?.kind === "settlement" ? "Deshacer" : "Eliminar"}
          </Button>
        </div>
      </Modal>
    </>
  );
}

/** Navegación entre quincenas, con el mismo lenguaje visual que ViewSwitcher. */
function FortnightNav({
  fortnight,
  onPrev,
  onNext,
  onToday,
}: {
  fortnight: Fortnight;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" onClick={onPrev} aria-label="Quincena anterior">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="icon" onClick={onNext} aria-label="Quincena siguiente">
        <ChevronRight className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="sm" onClick={onToday}>
        Hoy
      </Button>
      <span className="ml-2 text-sm font-semibold capitalize">{fortnightLabel(fortnight)}</span>
    </div>
  );
}

function SummaryCard({
  split,
}: {
  split: { carriedHours: number; inPeriodHours: number; totalHours: number };
}) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--border)]/20 px-4 py-3">
      <p className="text-xs font-medium text-[var(--muted)]">Pendiente por pagar</p>
      <p className="text-2xl font-bold leading-tight">{hoursLabel(split.totalHours)}</p>
      {split.carriedHours > 0 && (
        <p className="text-xs text-[var(--muted)] mt-0.5">
          {split.inPeriodHours} de esta quincena · {split.carriedHours} arrastradas
        </p>
      )}
    </div>
  );
}

function EntryRow({
  entry,
  selectable,
  selected,
  onToggle,
  onEdit,
  onDelete,
}: {
  entry: OvertimeEntry;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-black/3 dark:hover:bg-white/5">
      {selectable && (
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          aria-label={`Incluir ${dayLabel(entry.worked_on)} en el pago`}
          className="h-4 w-4 rounded accent-[var(--primary)]"
        />
      )}
      <span className="w-14 shrink-0 text-xs text-[var(--muted)] capitalize">
        {dayLabel(entry.worked_on)}
      </span>
      <span className="shrink-0 text-sm font-medium">{hoursLabel(entry.hours)}</span>
      <span className="flex-1 truncate text-xs text-[var(--muted)]">{entry.notes}</span>
      {!selectable && (
        <>
          <button
            type="button"
            onClick={onEdit}
            title="Editar"
            aria-label={`Editar ${dayLabel(entry.worked_on)}`}
            className="h-8 w-8 shrink-0 rounded-lg flex items-center justify-center text-[var(--muted)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar"
            aria-label={`Eliminar ${dayLabel(entry.worked_on)}`}
            className="h-8 w-8 shrink-0 rounded-lg flex items-center justify-center text-red-500 hover:bg-red-500/10 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </div>
  );
}

function EntryForm({
  editing,
  workedOn,
  hours,
  notes,
  onWorkedOn,
  onHours,
  onNotes,
  onCancel,
  onSave,
}: {
  editing: boolean;
  workedOn: string;
  hours: number;
  notes: string;
  onWorkedOn: (v: string) => void;
  onHours: (v: number) => void;
  onNotes: (v: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  /** Tope superior. El inferior se aplica al salir del campo, para poder borrarlo y reescribirlo. */
  function clampMax(value: number): number {
    if (!Number.isFinite(value) || value < 0) return 0;
    return Math.min(MAX_HOURS, Math.round(value));
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 space-y-3"
    >
      <div>
        <label className={labelClass} htmlFor="overtime-date">
          Día
        </label>
        <input
          id="overtime-date"
          type="date"
          value={workedOn}
          onChange={(e) => onWorkedOn(e.target.value)}
          className={inputClass}
        />
      </div>

      <div>
        <label className={labelClass} htmlFor="overtime-hours">
          Horas extras
        </label>
        <div className="flex items-center justify-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => onHours(hours - 1)}
            disabled={hours <= 1}
            aria-label="Una hora menos"
          >
            <Minus className="h-4 w-4" />
          </Button>
          <div className="flex items-baseline gap-1.5">
            <input
              id="overtime-hours"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_HOURS}
              value={hours === 0 ? "" : hours}
              onChange={(e) => onHours(clampMax(Number(e.target.value)))}
              onBlur={() => hours < 1 && onHours(1)}
              className="w-16 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-center text-2xl font-bold outline-none focus:ring-2 focus:ring-[var(--ring)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            />
            <span className="text-sm text-[var(--muted)]">h</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => onHours(clampMax(hours + 1))}
            disabled={hours >= MAX_HOURS}
            aria-label="Una hora más"
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div>
        <label className={labelClass} htmlFor="overtime-notes">
          Nota (opcional)
        </label>
        <input
          id="overtime-notes"
          value={notes}
          onChange={(e) => onNotes(e.target.value)}
          placeholder="Ej. Se quedó por la cena"
          className={inputClass}
        />
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" size="sm">
          {editing ? "Guardar" : "Agregar"}
        </Button>
      </div>
    </form>
  );
}

function HistorySection({
  open,
  onToggle,
  settlements,
  entries,
  expandedId,
  onExpand,
  canUndo,
  onUndo,
}: {
  open: boolean;
  onToggle: () => void;
  settlements: OvertimeSettlement[];
  entries: OvertimeEntry[];
  expandedId: string | null;
  onExpand: (id: string) => void;
  canUndo: boolean;
  onUndo: (id: string) => void;
}) {
  return (
    <section className="border-t border-[var(--border)] pt-3">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between text-sm font-medium"
      >
        <span>Historial de pagos</span>
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="mt-2 space-y-1.5">
          {settlements.length === 0 && (
            <p className="text-xs text-[var(--muted)] italic">Todavía no hay pagos liquidados.</p>
          )}
          {settlements.map((s) => (
            <div key={s.id} className="rounded-lg border border-[var(--border)] px-2.5 py-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onExpand(s.id)}
                  className="flex flex-1 items-center gap-2 text-left"
                >
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform",
                      expandedId === s.id && "rotate-180"
                    )}
                  />
                  <span className="flex-1 text-xs text-[var(--muted)] capitalize">
                    {dayLabel(s.period_start)} – {dayLabel(s.period_end)}
                  </span>
                  <span className="text-sm font-medium">{hoursLabel(s.total_hours)}</span>
                </button>
                {canUndo && (
                  <button
                    type="button"
                    onClick={() => onUndo(s.id)}
                    title="Deshacer liquidación"
                    aria-label={`Deshacer liquidación del ${dayLabel(s.period_start)}`}
                    className="h-7 w-7 shrink-0 rounded-lg flex items-center justify-center text-[var(--muted)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {expandedId === s.id && (
                <ul className="mt-1.5 space-y-1 border-t border-[var(--border)] pt-1.5">
                  {entriesOfSettlement(entries, s.id).map((e) => (
                    <li key={e.id} className="flex items-center gap-2 text-xs">
                      <span className="w-14 shrink-0 text-[var(--muted)] capitalize">
                        {dayLabel(e.worked_on)}
                      </span>
                      <span className="font-medium">{hoursLabel(e.hours)}</span>
                      <span className="flex-1 truncate text-[var(--muted)]">{e.notes}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
