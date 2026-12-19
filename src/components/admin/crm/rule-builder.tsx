"use client";

import { inputCls } from "@/components/admin/ui";
import { FIELDS, OP_LABELS, type Field, type RuleCondition, type RuleTree } from "@/modules/crm/rule-fields";
import { cn } from "@/lib/utils";

const isGroup = (r: RuleCondition | RuleTree): r is RuleTree => "combinator" in r;
const MAX_DEPTH = 3;

function defaultCondition(field: Field = "order_count"): RuleCondition {
  const def = FIELDS[field];
  const op = def.ops[0] as RuleCondition["op"];
  const value = def.kind === "number" ? 1 : def.kind === "boolean" ? true : def.kind === "enum" ? def.options[0]! : "";
  return { field, op, value };
}

/** Nested AND/OR rule editor. Categories come from the catalogue so the value is a valid slug. */
export function RuleBuilder({ value, onChange, categories, depth = 1, onRemove }: { value: RuleTree; onChange: (v: RuleTree) => void; categories: { slug: string; name: string }[]; depth?: number; onRemove?: () => void }) {
  const setRule = (i: number, r: RuleCondition | RuleTree) => onChange({ ...value, rules: value.rules.map((x, j) => (j === i ? r : x)) });
  const remove = (i: number) => onChange({ ...value, rules: value.rules.filter((_, j) => j !== i) });
  return (
    <div className={cn("space-y-3", depth > 1 && "border-l-2 border-line pl-4")} data-testid={`rule-group-${depth}`}>
      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        <span className="text-ink-60">{depth === 1 ? "Clients who match" : "Match"}</span>
        <select aria-label="Combine conditions with" className={`${inputCls} h-8 w-auto`} value={value.combinator} onChange={(e) => onChange({ ...value, combinator: e.target.value as "and" | "or" })} data-testid="rule-combinator">
          <option value="and">all of these</option>
          <option value="or">any of these</option>
        </select>
        {onRemove && <button type="button" className="link-hair text-ink-60" onClick={onRemove}>Remove group</button>}
      </div>
      {value.rules.map((r, i) =>
        isGroup(r)
          ? <RuleBuilder key={i} value={r} depth={depth + 1} categories={categories} onChange={(g) => setRule(i, g)} onRemove={() => remove(i)} />
          : <ConditionRow key={i} c={r} categories={categories} onChange={(c) => setRule(i, c)} onRemove={() => remove(i)} />,
      )}
      {!value.rules.length && depth === 1 && <p className="text-[13px] text-ink-60">No conditions: every client matches.</p>}
      <div className="flex gap-4 text-[13px]">
        <button type="button" className="link-hair" onClick={() => onChange({ ...value, rules: [...value.rules, defaultCondition()] })} data-testid="rule-add">Add condition</button>
        {depth < MAX_DEPTH && <button type="button" className="link-hair" onClick={() => onChange({ ...value, rules: [...value.rules, { combinator: value.combinator === "and" ? "or" : "and", rules: [defaultCondition()] }] })} data-testid="rule-add-group">Add group</button>}
      </div>
    </div>
  );
}

function ConditionRow({ c, onChange, onRemove, categories }: { c: RuleCondition; onChange: (c: RuleCondition) => void; onRemove: () => void; categories: { slug: string; name: string }[] }) {
  const def = FIELDS[c.field];
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="rule-condition">
      <select aria-label="Field" className={`${inputCls} h-9 w-52`} value={c.field} onChange={(e) => {
        const f = e.target.value as Field;
        const next = defaultCondition(f);
        if (f === "category" && categories[0]) next.value = categories[0].slug;
        onChange(next);
      }} data-testid="rule-field">
        {(Object.keys(FIELDS) as Field[]).map((f) => <option key={f} value={f}>{FIELDS[f].label}</option>)}
      </select>
      <select aria-label="Operator" className={`${inputCls} h-9 w-36`} value={c.op} onChange={(e) => onChange({ ...c, op: e.target.value as RuleCondition["op"] })} data-testid="rule-op">
        {def.ops.map((o) => <option key={o} value={o}>{OP_LABELS[o]}</option>)}
      </select>
      {def.kind === "number" && <input aria-label="Value" type="number" min={0} className={`${inputCls} h-9 w-32`} value={String(c.value)} onChange={(e) => onChange({ ...c, value: Number(e.target.value) })} data-testid="rule-value" />}
      {def.kind === "boolean" && (
        <select aria-label="Value" className={`${inputCls} h-9 w-24`} value={c.value ? "yes" : "no"} onChange={(e) => onChange({ ...c, value: e.target.value === "yes" })} data-testid="rule-value"><option value="yes">yes</option><option value="no">no</option></select>
      )}
      {def.kind === "enum" && (
        <select aria-label="Value" className={`${inputCls} h-9 w-40`} value={String(c.value)} onChange={(e) => onChange({ ...c, value: e.target.value })} data-testid="rule-value">{def.options.map((o) => <option key={o} value={o}>{o.replace("_", " ")}</option>)}</select>
      )}
      {def.kind === "category" && (
        <select aria-label="Value" className={`${inputCls} h-9 w-48`} value={String(c.value)} onChange={(e) => onChange({ ...c, value: e.target.value })} data-testid="rule-value">
          {!categories.some((x) => x.slug === c.value) && <option value={String(c.value)}>{String(c.value) || "Choose"}</option>}
          {categories.map((o) => <option key={o.slug} value={o.slug}>{o.name}</option>)}
        </select>
      )}
      {def.kind === "text" && <input aria-label="Value" className={`${inputCls} h-9 w-40`} value={String(c.value)} placeholder={c.field === "country" ? "FR" : c.field === "tag" ? "vip" : "instagram"} onChange={(e) => onChange({ ...c, value: e.target.value })} data-testid="rule-value" />}
      <button type="button" aria-label="Remove condition" className="px-2 text-ink-60 hover:text-ink" onClick={onRemove}>×</button>
    </div>
  );
}
