// Text in this region is never offered for quoting, nor any part of
// a selection that reaches into it.
export function SupplierNotes({ notes }: { notes: string }) {
  return (
    <aside data-agent-no-quote>
      <h2>Supplier notes</h2>
      <p>{notes}</p>
    </aside>
  );
}
