export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="relative mb-8 overflow-hidden border-b border-white/[0.07] pb-7 pt-2 sm:mb-10 sm:pb-8 sm:pt-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-28 -top-28 h-64 w-64 rounded-full bg-accent/10 blur-3xl"
      />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-3xl">
          <span className="eyebrow">Nontonin Aja Collection</span>
          <h1 className="mt-3 text-3xl font-black tracking-[-0.045em] text-white sm:text-4xl lg:text-5xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-textSecondary sm:text-[15px]">
              {subtitle}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  )
}

export default PageHeader
