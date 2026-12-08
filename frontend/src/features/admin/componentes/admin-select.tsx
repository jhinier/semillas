import { Check, ChevronDown, Search, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import "./admin-select.css";

export type AdminSelectOption = {
  value: string;
  label: string;
  sublabel?: string;
  count?: number;
  dotColor?: string;
  icon?: ReactNode;
  disabled?: boolean;
};

export type AdminSelectProps = {
  value: string;
  options: AdminSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  size?: "sm" | "md" | "lg";
  variant?: "filter" | "field";
  leadingIcon?: ReactNode;
  align?: "left" | "right";
  className?: string;
};

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function AdminSelect({
  value,
  options,
  onChange,
  placeholder = "Seleccionar…",
  ariaLabel,
  id,
  disabled = false,
  searchable,
  searchPlaceholder = "Buscar opción…",
  size = "md",
  variant = "field",
  leadingIcon,
  align = "left",
  className = "",
}: AdminSelectProps) {
  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [popoverStyle, setPopoverStyle] = useState<CSSProperties>({});
  const [maxListHeight, setMaxListHeight] = useState(280);

  const enableSearch = searchable ?? options.length > 9;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel?.toLowerCase().includes(q) ?? false),
    );
  }, [options, query]);

  const isActiveFilter = variant === "filter" && value !== "" && value !== "todos" && value !== "todas";

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return;

    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const minWidth = Math.max(rect.width, 210);
    const maxWidth = Math.min(Math.max(rect.width + 80, 280), viewportW - 16);

    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;
    const availableSpace = Math.max(140, Math.min(320, openUpward ? spaceAbove : spaceBelow));
    const searchExtra = enableSearch ? 44 : 0;
    setMaxListHeight(Math.max(110, availableSpace - searchExtra - 10));

    let left = align === "right" ? rect.right - minWidth : rect.left;
    if (left + minWidth > viewportW - 8) {
      left = Math.max(8, viewportW - minWidth - 8);
    }
    if (left < 8) left = 8;

    setPopoverStyle({
      position: "fixed",
      left: `${Math.round(left)}px`,
      minWidth: `${Math.round(minWidth)}px`,
      maxWidth: `${Math.round(maxWidth)}px`,
      ...(openUpward
        ? { bottom: `${Math.round(viewportH - rect.top + 6)}px` }
        : { top: `${Math.round(rect.bottom + 6)}px` }),
    });
  }, [align, enableSearch]);

  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    updatePosition();

    const handleScrollOrResize = () => updatePosition();
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }

    const idx = filteredOptions.findIndex((opt) => opt.value === value && !opt.disabled);
    setHighlightedIndex(idx >= 0 ? idx : 0);

    if (enableSearch) {
      const timer = window.setTimeout(() => searchInputRef.current?.focus(), 10);
      return () => window.clearTimeout(timer);
    }
  }, [open, enableSearch]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    }

    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  function selectOption(option: AdminSelectOption) {
    if (option.disabled) return;
    onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (disabled) return;

    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target && !target.disabled) selectOption(target);
    }
  }

  const popoverNode =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={popoverRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel || placeholder}
            className="admin-select__popover"
            style={popoverStyle}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            {enableSearch ? (
              <div className="admin-select__search">
                <Search size={14} aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setHighlightedIndex(0);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      searchInputRef.current?.focus();
                    }}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
                    aria-label="Limpiar filtro"
                  >
                    <X size={12} />
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="admin-select__list" style={{ maxHeight: `${maxListHeight}px` }}>
              {filteredOptions.length === 0 ? (
                <div className="admin-select__empty">Sin coincidencias</div>
              ) : (
                filteredOptions.map((opt, index) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = index === highlightedIndex;
                  return (
                    <button
                      key={`${opt.value}-${index}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      className={[
                        "admin-select__option",
                        isSelected ? "is-selected" : "",
                        isHighlighted ? "is-highlighted" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onMouseEnter={() => setHighlightedIndex(index)}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        selectOption(opt);
                      }}
                    >
                      <span className="admin-select__option-main">
                        {opt.dotColor ? (
                          <span
                            className="admin-select__dot"
                            style={{ backgroundColor: opt.dotColor }}
                            aria-hidden="true"
                          />
                        ) : null}
                        {opt.icon ? (
                          <span className="admin-select__leading" aria-hidden="true">
                            {opt.icon}
                          </span>
                        ) : null}
                        <span className="admin-select__option-text">
                          <span className="admin-select__option-label">{opt.label}</span>
                          {opt.sublabel ? (
                            <span className="admin-select__option-sublabel">{opt.sublabel}</span>
                          ) : null}
                        </span>
                      </span>

                      <span className="admin-select__option-meta">
                        {typeof opt.count === "number" ? (
                          <span className="admin-select__count">{opt.count}</span>
                        ) : null}
                        {isSelected ? (
                          <Check size={14} className="admin-select__check" aria-hidden="true" />
                        ) : null}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div
      className={[
        "admin-select",
        `admin-select--${size}`,
        `admin-select--${variant}`,
        open ? "admin-select--open" : "",
        isActiveFilter ? "admin-select--active" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        className="admin-select__trigger"
        onClick={(event) => {
          event.preventDefault();
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="admin-select__value">
          {leadingIcon ? (
            <span className="admin-select__leading" aria-hidden="true">
              {leadingIcon}
            </span>
          ) : null}
          {selectedOption?.dotColor ? (
            <span
              className="admin-select__dot"
              style={{ backgroundColor: selectedOption.dotColor }}
              aria-hidden="true"
            />
          ) : null}
          {selectedOption?.icon && !leadingIcon ? (
            <span className="admin-select__leading" aria-hidden="true">
              {selectedOption.icon}
            </span>
          ) : null}
          <span
            className={[
              "admin-select__label",
              !selectedOption ? "admin-select__placeholder" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown size={15} className="admin-select__chevron" aria-hidden="true" />
      </button>
      {popoverNode}
    </div>
  );
}
