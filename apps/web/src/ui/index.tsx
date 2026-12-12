// Small, reusable UI building blocks in the shadcn/ui style: Tailwind for styling, Radix UI for accessible
// behaviour (tabs, slider, toggle groups, checkbox, tooltip). Presentation only: no API calls or domain rules.
import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as SliderPrimitive from '@radix-ui/react-slider';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import * as ToggleGroup from '@radix-ui/react-toggle-group';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import { AlertTriangle, Check, CircleAlert, Info, Loader2, OctagonX, CircleCheck } from 'lucide-react';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/* ---------- Button ---------- */
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-all disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-zinc-900 text-white shadow-sm hover:bg-zinc-800 active:bg-zinc-950',
        accent: 'bg-brand-600 text-white shadow-sm shadow-brand-600/25 hover:bg-brand-700',
        secondary: 'border border-zinc-200 bg-white text-zinc-900 shadow-xs hover:bg-zinc-50',
        ghost: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
      },
      size: { sm: 'h-8 px-3 text-xs', md: 'h-9 px-4 text-sm', lg: 'h-10 px-5 text-sm' },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);
export function Button({ variant, size, block, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button type="button" className={cn(buttonVariants({ variant, size, block }), className)} {...rest} />;
}

/* ---------- Badge ---------- */
const BADGE: Record<Tone, string> = {
  neutral: 'bg-zinc-100 text-zinc-700 ring-zinc-200',
  info: 'bg-brand-50 text-brand-700 ring-brand-200',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  danger: 'bg-rose-50 text-rose-700 ring-rose-200',
};
export function Badge({ tone = 'neutral', children, dashed = false }: { tone?: Tone; children: ReactNode; dashed?: boolean }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset', BADGE[tone],
      dashed && 'bg-transparent ring-0 outline outline-1 outline-dashed outline-current')}>
      {children}
    </span>
  );
}

/* ---------- Card ---------- */
export function Card({ children, title, actions, className }: { children: ReactNode; title?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border border-zinc-200 bg-white p-4 shadow-xs', className)}>
      {(title || actions) && (
        <header className="mb-3 flex items-center justify-between gap-2">
          {title && <h3 className="text-sm font-semibold tracking-tight">{title}</h3>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

/* ---------- Stat ---------- */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-zinc-200 bg-white px-3 py-2.5">
      <div className="text-[11px] font-medium text-zinc-500">{label}</div>
      <div className="mt-0.5 truncate font-mono text-[15px] font-semibold tracking-tight tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 truncate text-[11px] text-zinc-400">{hint}</div>}
    </div>
  );
}

/* ---------- Alert ---------- */
const ALERT: Record<Tone, { box: string; icon: typeof Info }> = {
  neutral: { box: 'border-zinc-200 bg-white text-zinc-700', icon: Info },
  info: { box: 'border-brand-200 bg-brand-50 text-brand-700', icon: Info },
  success: { box: 'border-emerald-200 bg-emerald-50 text-emerald-800', icon: CircleCheck },
  warning: { box: 'border-amber-200 bg-amber-50/80 text-amber-900', icon: AlertTriangle },
  danger: { box: 'border-rose-200 bg-rose-50 text-rose-800', icon: OctagonX },
};
export function Alert({ tone = 'info', title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  const { box, icon: Icon } = ALERT[tone];
  return (
    <div className={cn('flex gap-2.5 rounded-lg border px-3 py-2.5 text-xs leading-relaxed', box)} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon className="mt-px size-4 shrink-0 opacity-80" />
      <div className="min-w-0">{title && <div className="font-semibold">{title}</div>}<div className="opacity-90">{children}</div></div>
    </div>
  );
}

/* ---------- Empty state ---------- */
export function EmptyState({ title, children, action, icon }: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-8 text-center">
      <div className="grid size-10 place-items-center rounded-full bg-zinc-100 text-zinc-500">{icon ?? <CircleAlert className="size-5" />}</div>
      <div className="text-sm font-semibold">{title}</div>
      {children && <p className="max-w-xs text-xs text-zinc-500">{children}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

/* ---------- Stepper ---------- */
export interface StepItem { id: number; label: string; state: 'done' | 'current' | 'open' | 'locked' }
export function Stepper({ steps, onSelect }: { steps: StepItem[]; onSelect: (id: number) => void }) {
  return (
    <ol className="flex items-center" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s.id} className={cn('flex items-center', i < steps.length - 1 && 'flex-1')}>
          <button type="button" disabled={s.state === 'locked'} aria-current={s.state === 'current' ? 'step' : undefined} onClick={() => onSelect(s.id)}
            className="group flex items-center gap-2 rounded-full py-1 pr-2 disabled:cursor-not-allowed">
            <span className={cn('grid size-6 place-items-center rounded-full text-[11px] font-semibold transition-all',
              s.state === 'current' && 'bg-zinc-900 text-white ring-4 ring-zinc-900/10',
              s.state === 'done' && 'bg-brand-600 text-white',
              s.state === 'open' && 'border border-zinc-300 bg-white text-zinc-700 group-hover:border-zinc-400',
              s.state === 'locked' && 'border border-zinc-200 bg-zinc-50 text-zinc-400')}>
              {s.state === 'done' ? <Check className="size-3.5" strokeWidth={3} /> : s.id}
            </span>
            <span className={cn('text-xs font-medium', s.state === 'current' ? 'text-zinc-900' : s.state === 'locked' ? 'text-zinc-400' : 'text-zinc-600')}>{s.label}</span>
          </button>
          {i < steps.length - 1 && <span className={cn('mx-1 h-px flex-1', s.state === 'done' ? 'bg-brand-600' : 'bg-zinc-200')} />}
        </li>
      ))}
    </ol>
  );
}

/* ---------- Segmented control (Radix toggle group) ---------- */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; icon?: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <ToggleGroup.Root type="single" value={value} onValueChange={(v) => v && onChange(v as T)} aria-label={label}
      className="grid auto-cols-fr grid-flow-col rounded-lg bg-zinc-100 p-1">
      {options.map((o) => (
        <ToggleGroup.Item key={o.value} value={o.value}
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium text-zinc-500 transition-all hover:text-zinc-900 data-[state=on]:bg-white data-[state=on]:text-zinc-900 data-[state=on]:shadow-sm [&_svg]:size-3.5">
          {o.icon}{o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

/* ---------- Filter chip ---------- */
export function Chip({ on, onClick, children, swatch }: { on: boolean; onClick: () => void; children: ReactNode; swatch?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-all',
        on ? 'border-zinc-900 bg-zinc-900 text-white shadow-sm' : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900')}>
      {swatch && <i className="size-2 rounded-full" style={{ background: swatch }} />}
      {children}
    </button>
  );
}
export const ChipCount = ({ children }: { children: ReactNode }) => <span className="font-mono text-[10px] opacity-60">{children}</span>;

/* ---------- Tabs (Radix) ---------- */
export function Tabs<T extends string>({ value, tabs, onChange }: { value: T; tabs: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <TabsPrimitive.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <TabsPrimitive.List className="flex gap-1 border-b border-zinc-200">
        {tabs.map((t) => (
          <TabsPrimitive.Trigger key={t.value} value={t.value}
            className="-mb-px border-b-2 border-transparent px-3 pb-2.5 pt-1 text-sm font-medium text-zinc-500 transition-colors hover:text-zinc-900 data-[state=active]:border-zinc-900 data-[state=active]:text-zinc-900">
            {t.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}

/* ---------- Slider (Radix) ---------- */
export function Slider({ label, value, display, min, max, step, disabled, hint, onChange }:
  { label: string; value: number; display: string; min: number; max: number; step: number; disabled?: boolean; hint?: ReactNode; onChange: (v: number) => void }) {
  return (
    <div className="grid gap-2.5">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-zinc-600">{label}</span>
        <span className="font-mono text-sm font-semibold tabular-nums">{display}</span>
      </div>
      <SliderPrimitive.Root className="relative flex h-5 w-full touch-none select-none items-center data-[disabled]:opacity-50"
        min={min} max={max} step={step} value={[value]} disabled={disabled} onValueChange={([v]) => onChange(v)} aria-label={label}>
        <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-zinc-200">
          <SliderPrimitive.Range className="absolute h-full bg-zinc-900" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb className="block size-4 rounded-full border-2 border-zinc-900 bg-white shadow-md transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-zinc-900/15" />
      </SliderPrimitive.Root>
      {hint && <p className="text-[11px] leading-relaxed text-zinc-500">{hint}</p>}
    </div>
  );
}

/* ---------- Checkbox (Radix) ---------- */
export function Checkbox({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="inline-flex items-center gap-2">
      <CheckboxPrimitive.Root id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)}
        className="grid size-4 shrink-0 place-items-center rounded-[5px] border border-zinc-300 bg-white shadow-xs transition-colors data-[state=checked]:border-zinc-900 data-[state=checked]:bg-zinc-900 disabled:opacity-50">
        <CheckboxPrimitive.Indicator><Check className="size-3 text-white" strokeWidth={3} /></CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <label htmlFor={id} className="cursor-pointer text-xs text-zinc-600 select-none">{children}</label>
    </div>
  );
}

/* ---------- Form field and inputs ---------- */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-xs font-medium text-zinc-700">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-zinc-500">{hint}</span>}
    </label>
  );
}
export const inputClass = 'h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm shadow-xs transition-colors placeholder:text-zinc-400 hover:border-zinc-300 focus:border-zinc-400 focus:outline-none focus:ring-4 focus:ring-zinc-900/5 disabled:opacity-50';

/* ---------- Tooltip (Radix) ---------- */
export function Tip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={200}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content sideOffset={6} className="z-50 max-w-xs rounded-md bg-zinc-900 px-2.5 py-1.5 text-xs text-white shadow-lg animate-in">
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

export function Spinner({ label }: { label: string }) {
  return <span className="inline-flex items-center gap-2 text-xs text-zinc-500" role="status"><Loader2 className="size-4 animate-spin" />{label}</span>;
}

/** A small uppercase label above a group. */
export const Eyebrow = ({ children }: { children: ReactNode }) => <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{children}</div>;
