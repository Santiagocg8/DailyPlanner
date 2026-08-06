// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// El panel usa useOvertime, que sin Supabase trabaja contra localStorage.
vi.mock("@/lib/supabase", () => ({
  supabase: null,
  isSupabaseEnabled: false,
}));

import { OvertimePanel } from "@/components/overtime/OvertimePanel";
import { fortnightFor, shiftFortnight, toDateKey } from "@/lib/time";
import type { OvertimeEntry, Person } from "@/lib/types";

const empleada: Person = {
  id: "emp",
  name: "Jaque",
  color: "#f59e0b",
  avatar_emoji: "🧹",
  is_admin: false,
};

const admin: Person = {
  id: "papa",
  name: "Santi",
  color: "#3b82f6",
  avatar_emoji: "👨",
  is_admin: true,
};

// Días siempre dentro de la quincena actual, sea cual sea el día de hoy.
const quincena = fortnightFor(new Date());
const diaUno = toDateKey(quincena.start);
const diaDos = toDateKey(
  new Date(quincena.start.getFullYear(), quincena.start.getMonth(), quincena.start.getDate() + 1)
);
const diaAnterior = toDateKey(shiftFortnight(quincena, -1).end);

function seedEntries(entries: Partial<OvertimeEntry>[]) {
  const rows = entries.map((e, i) => ({
    id: `e${i}`,
    worked_on: diaUno,
    hours: 1,
    notes: null,
    settlement_id: null,
    created_at: "",
    ...e,
  }));
  localStorage.setItem("overtime_entries", JSON.stringify(rows));
}

function renderPanel(currentPerson: Person, onClose: () => void = () => {}) {
  return render(<OvertimePanel open onClose={onClose} currentPerson={currentPerson} />);
}

/** Texto de la tarjeta de resumen. */
function summaryText(): string {
  return screen.getByText("Pendiente por pagar").parentElement?.textContent ?? "";
}

beforeEach(() => {
  localStorage.clear();
});

describe("OvertimePanel", () => {
  it("registra las horas de un día y las suma al pendiente de la quincena", async () => {
    const user = userEvent.setup();
    renderPanel(empleada);

    expect(screen.getByText("Sin horas registradas en esta quincena.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Agregar horas/ }));
    await user.clear(screen.getByLabelText("Día"));
    await user.type(screen.getByLabelText("Día"), diaUno);
    await user.click(screen.getByRole("button", { name: "Una hora más" })); // 1 h → 2 h
    await user.type(screen.getByLabelText(/Nota/), "Se quedó por la cena");
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    expect(screen.getByText("Esta quincena")).toBeInTheDocument();
    expect(screen.getByText("Se quedó por la cena")).toBeInTheDocument();
    expect(summaryText()).toContain("2 horas");
  });

  it("el contador de horas se puede escribir y no baja de 1", async () => {
    const user = userEvent.setup();
    renderPanel(empleada);

    await user.click(screen.getByRole("button", { name: /Agregar horas/ }));
    const contador = screen.getByLabelText("Horas extras");

    expect(screen.getByRole("button", { name: "Una hora menos" })).toBeDisabled();

    await user.clear(contador);
    await user.type(contador, "6");
    expect(contador).toHaveValue(6);

    await user.click(screen.getByRole("button", { name: "Una hora menos" }));
    expect(contador).toHaveValue(5);

    await user.click(screen.getByRole("button", { name: "Agregar" }));
    expect(summaryText()).toContain("5 horas");
  });

  it("separa el arrastre de quincenas anteriores y lo suma al total", () => {
    seedEntries([
      { worked_on: diaAnterior, hours: 2 },
      { worked_on: diaUno, hours: 1 },
    ]);

    renderPanel(empleada);

    expect(screen.getByText("Arrastre de quincenas anteriores")).toBeInTheDocument();
    expect(screen.getByText("Esta quincena")).toBeInTheDocument();
    expect(summaryText()).toContain("3 horas");
    expect(summaryText()).toContain("arrastradas");
  });

  it("una persona sin permisos de admin no puede liquidar", () => {
    seedEntries([{ worked_on: diaUno }]);

    renderPanel(empleada);

    expect(screen.queryByRole("button", { name: /Liquidar quincena/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Agregar horas/ })).toBeInTheDocument();
  });

  it("el admin liquida y las horas desmarcadas quedan pendientes", async () => {
    const user = userEvent.setup();
    seedEntries([
      { worked_on: diaUno, hours: 1 },
      { worked_on: diaDos, hours: 1 },
    ]);

    renderPanel(admin);
    expect(summaryText()).toContain("2 horas");

    await user.click(screen.getByRole("button", { name: /Liquidar quincena/ }));

    const checkboxes = screen.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(2);
    await user.click(checkboxes[1]); // se desmarca el segundo día

    expect(screen.getByText("Se liquidan").parentElement?.textContent).toContain("1 hora");

    await user.click(screen.getByRole("button", { name: "Liquidar" }));

    // Solo queda pendiente el día que se desmarcó.
    expect(summaryText()).toContain("1 hora");
  });

  it("el historial muestra el pago y el admin puede deshacerlo", async () => {
    const user = userEvent.setup();
    seedEntries([{ worked_on: diaUno, hours: 2 }]);

    renderPanel(admin);

    await user.click(screen.getByRole("button", { name: /Liquidar quincena/ }));
    await user.click(screen.getByRole("button", { name: "Liquidar" }));
    expect(summaryText()).toContain("0 horas");

    await user.click(screen.getByRole("button", { name: /Historial de pagos/ }));
    await user.click(screen.getByRole("button", { name: /Deshacer liquidación/ }));

    const dialogo = screen.getByText(/volverán a quedar pendientes/).closest("div")!;
    await user.click(within(dialogo).getByRole("button", { name: "Deshacer" }));

    expect(summaryText()).toContain("2 horas");
  });

  it("elimina un registro tras confirmar", async () => {
    const user = userEvent.setup();
    seedEntries([{ worked_on: diaUno, hours: 3 }]);

    renderPanel(empleada);
    expect(summaryText()).toContain("3 horas");

    await user.click(screen.getByRole("button", { name: /^Eliminar / }));
    await user.click(screen.getByRole("button", { name: "Eliminar" }));

    expect(screen.getByText("Sin horas registradas en esta quincena.")).toBeInTheDocument();
  });

  it("edita un registro existente", async () => {
    const user = userEvent.setup();
    seedEntries([{ worked_on: diaUno, hours: 1, notes: "Original" }]);

    renderPanel(empleada);

    await user.click(screen.getByRole("button", { name: /^Editar / }));
    expect(screen.getByLabelText("Horas extras")).toHaveValue(1);

    await user.click(screen.getByRole("button", { name: "Una hora más" }));
    await user.clear(screen.getByLabelText(/Nota/));
    await user.type(screen.getByLabelText(/Nota/), "Corregida");
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    expect(screen.getByText("Corregida")).toBeInTheDocument();
    expect(screen.queryByText("Original")).toBeNull();
    expect(summaryText()).toContain("2 horas");
  });

  it("navegar a la quincena siguiente muestra lo pendiente como arrastre", async () => {
    const user = userEvent.setup();
    seedEntries([{ worked_on: diaUno, hours: 1 }]);

    renderPanel(empleada);
    expect(screen.getByText("Esta quincena")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Quincena siguiente" }));

    expect(screen.getByText("Arrastre de quincenas anteriores")).toBeInTheDocument();
    expect(summaryText()).toContain("1 hora");

    await user.click(screen.getByRole("button", { name: "Quincena anterior" }));
    expect(screen.getByText("Esta quincena")).toBeInTheDocument();
  });

  it("el botón Hoy vuelve a la quincena actual", async () => {
    const user = userEvent.setup();
    seedEntries([{ worked_on: diaUno, hours: 1 }]);

    renderPanel(empleada);
    await user.click(screen.getByRole("button", { name: "Quincena siguiente" }));
    expect(screen.getByText("Arrastre de quincenas anteriores")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Hoy" }));

    expect(screen.getByText("Esta quincena")).toBeInTheDocument();
  });

  it("cancelar el formulario no registra nada", async () => {
    const user = userEvent.setup();
    renderPanel(empleada);

    await user.click(screen.getByRole("button", { name: /Agregar horas/ }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.getByText("Sin horas registradas en esta quincena.")).toBeInTheDocument();
  });

  it("no registra nada si el formulario se envía sin día", async () => {
    const user = userEvent.setup();
    renderPanel(empleada);

    await user.click(screen.getByRole("button", { name: /Agregar horas/ }));
    await user.clear(screen.getByLabelText("Día"));
    await user.click(screen.getByRole("button", { name: "Agregar" }));

    expect(screen.getByText("Sin horas registradas en esta quincena.")).toBeInTheDocument();
  });

  it("cancelar la liquidación deja las horas pendientes", async () => {
    const user = userEvent.setup();
    seedEntries([{ worked_on: diaUno, hours: 1 }]);

    renderPanel(admin);
    await user.click(screen.getByRole("button", { name: /Liquidar quincena/ }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(summaryText()).toContain("1 hora");
    expect(screen.getByRole("button", { name: /Liquidar quincena/ })).toBeInTheDocument();
  });

  it("las horas arrastradas también se pueden editar y desmarcar al liquidar", async () => {
    const user = userEvent.setup();
    seedEntries([{ worked_on: diaAnterior, hours: 2 }]);

    renderPanel(admin);

    await user.click(screen.getByRole("button", { name: /^Editar / }));
    expect(screen.getByLabelText("Día")).toHaveValue(diaAnterior);
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    await user.click(screen.getByRole("button", { name: /Liquidar quincena/ }));
    await user.click(screen.getAllByRole("checkbox")[0]); // se desmarca el arrastre

    expect(screen.getByText("Se liquidan").parentElement?.textContent).toContain("0 horas");
    expect(screen.getByRole("button", { name: "Liquidar" })).toBeDisabled();
  });

  it("el historial se puede desplegar y muestra los días de cada pago", async () => {
    const user = userEvent.setup();
    seedEntries([{ worked_on: diaUno, hours: 1, notes: "Turno extra" }]);

    renderPanel(admin);
    await user.click(screen.getByRole("button", { name: /Liquidar quincena/ }));
    await user.click(screen.getByRole("button", { name: "Liquidar" }));

    await user.click(screen.getByRole("button", { name: /Historial de pagos/ }));
    await user.click(screen.getByText("1 hora").closest("button")!);

    expect(screen.getByText("Turno extra")).toBeInTheDocument();
  });

  it("una persona sin permisos ve el historial pero no puede deshacerlo", async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      "overtime_settlements",
      JSON.stringify([
        {
          id: "s1",
          period_start: diaUno,
          period_end: diaDos,
          total_hours: 2,
          settled_by: "papa",
          settled_at: "",
        },
      ])
    );

    renderPanel(empleada);
    await user.click(screen.getByRole("button", { name: /Historial de pagos/ }));

    expect(screen.getByText("2 horas")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Deshacer liquidación/ })).toBeNull();
  });

  it("el historial vacío lo dice explícitamente", async () => {
    const user = userEvent.setup();
    renderPanel(empleada);

    await user.click(screen.getByRole("button", { name: /Historial de pagos/ }));

    expect(screen.getByText("Todavía no hay pagos liquidados.")).toBeInTheDocument();
  });

  it("el botón Listo cierra el panel", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderPanel(empleada, onClose);

    await user.click(screen.getByRole("button", { name: "Listo" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("funciona sin perfil activo, pero sin poder liquidar", () => {
    seedEntries([{ worked_on: diaUno, hours: 1 }]);

    render(<OvertimePanel open onClose={() => {}} currentPerson={null} />);

    expect(summaryText()).toContain("1 hora");
    expect(screen.queryByRole("button", { name: /Liquidar quincena/ })).toBeNull();
  });
});
